/**
 * Voice call sessions (voice_sessions table): admission, budget reservation, usage accounting, settlement, expiry.
 *
 * - loadBudgetSnapshot(sql, settings, providers, now): spent/reserved micros per provider and globally (today and
 *   this month), active calls and paid calls today.
 * - buildCandidates(providers, snapshot, settings, capabilities): router candidates with config, client support and
 *   budget status (capabilities null = treated as supported).
 * - globalThresholdReached(snapshot, threshold): whether global daily or monthly spending hit the fallback threshold.
 * - startVoiceSession({ capabilities, exclude, clientKey, locale? }, now): admits a new call: expire stale sessions ->
 *   check limits (enabled, per-visitor rate, concurrency) -> select provider -> reserve the conservative estimate.
 *   The session remembers locale (the visitor's UI language, 'cs' default) and returns the greeting in it.
 * - requireActiveSession(sessionId, clientKey, now): loads a session for a follow-up request (with its locale); it
 *   must belong to the same visitor, be active and unexpired, and its server-measured spending must be below its
 *   reservation.
 * - recordTurnUsage(sessionId, usage, outcome?): adds server-measured usage of one turn; withinBudget=false once the
 *   call used up its reserved budget (the server then ends the call: a hard limit, not a client timer).
 * - recordOutcome(sessionId, outcome): stores the reservation outcome of the call.
 * - claimRealtimeSlot(sessionId) / releaseRealtimeSlot(sessionId) / setExternalCallId(sessionId, callId): atomic single
 *   realtime call slot per session; setExternalCallId returns false when the session ended meanwhile (caller must hang up).
 * - acquireTurnLease(sessionId, clientKey) / releaseTurnLease(sessionId): one paid turn per call at a time, so parallel
 *   requests cannot overspend the reservation.
 * - settleSession(sessionId, { status, reason?, clientUsage? }, now): computes the final cost, releases the reserved
 *   budget, records usage and hangs up the realtime call; idempotent (only an active session can be settled).
 * - failSessionInit(sessionId, clientKey, reason, now): initialization failure: settles the session and takes the
 *   provider out of rotation for a few minutes.
 * - expireOverdueSessions(now): recovery job settling sessions whose browser never reported the end of the call.
 * - expireSessionIfOverdue(sessionId, now): settles one session when it is past its expiry.
 * - voiceOverview(now): admin read model: budget usage, provider state and which provider a new call would get.
 *
 * Notes: admission runs in one transaction under pg_advisory_xact_lock(ADMISSION_LOCK_KEY, an arbitrary constant),
 * which serializes it across instances, so two calls cannot both take the last part of a budget. Sessions are
 * force-expired EXPIRY_GRACE_MS after their maximum duration. A visitor may open at most
 * MAX_SESSIONS_PER_VISITOR_PER_HOUR sessions per hour and have only one active call at a time. If the call was settled while a turn was running, the turn's
 * cost still counts (added to cost_micros). Concurrent requests cannot create several OpenAI realtime calls for one
 * session (each must be hang-up-able by the server). Only a call that never got going (no turns, within
 * INIT_WINDOW_MS of admission) counts as an initialization failure and marks the provider unavailable for
 * UNAVAILABLE_MINUTES; otherwise a client could take a provider out of rotation for everybody at will.
 * Budget threshold/exhausted events are emitted at most once per scope and period.
 */
import 'server-only';
import { defaultLocale, toLocale, type Locale } from '@/i18n/config';
import { tx } from '@/i18n/server-text';
import { db, type Tx } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { env } from '@/lib/env';
import { log } from '@/lib/log';
import { dayAndMonthStart } from '@/lib/time';
import { enqueueEvent } from '@/events/outbox';
import { publishAfterCommit } from '@/events/publisher';
import { callReservationMicros, evaluateBudget, providerBudgetStatus, settleCost, type GlobalBudget, type ProviderBudget } from '../budget';
import { realtimeCost, realtimeDurationEstimate } from '../pricing';
import { selectProvider, type ProviderCandidate, type Selection } from '../router';
import { isSupportedByClient, voiceProviderIds, type ClientCapabilities, type ClientReportedUsage, type StartedVoiceSession, type VoiceProviderId } from '../types';
import { providerConfig } from './config';
import { hangupRealtimeCall } from './openai-realtime';
import { getVoiceProviders, getVoiceSettings, type VoiceProviderSettings, type VoiceSettings } from './settings';

const EXPIRY_GRACE_MS = 15_000;
const UNAVAILABLE_MINUTES = 5;
const INIT_WINDOW_MS = 45_000;
const MAX_SESSIONS_PER_VISITOR_PER_HOUR = 8;
const ADMISSION_LOCK_KEY = 4_242_001;

export interface BudgetSnapshot {
  global: GlobalBudget;
  providers: Record<VoiceProviderId, ProviderBudget>;
  activeCalls: number;
  paidCallsToday: number;
}

export async function loadBudgetSnapshot(sql: Tx | ReturnType<typeof db>, settings: VoiceSettings, providers: VoiceProviderSettings[], now: Date): Promise<BudgetSnapshot> {
  const { dayStart, monthStart } = dayAndMonthStart(now, env().BAKERY_TIMEZONE);
  const rows = await sql<{ provider_id: VoiceProviderId; spent_day: string; spent_month: string; reserved: string; active: number; paid_today: number }[]>`
    select provider_id,
      coalesce(sum(cost_micros) filter (where status <> 'active' and started_at >= ${dayStart}), 0) as spent_day,
      coalesce(sum(cost_micros) filter (where status <> 'active' and started_at >= ${monthStart}), 0) as spent_month,
      coalesce(sum(reserved_micros) filter (where status = 'active'), 0) as reserved,
      (count(*) filter (where status = 'active'))::int as active,
      (count(*) filter (where is_paid and started_at >= ${dayStart}))::int as paid_today
    from voice_sessions
    where started_at >= ${monthStart} or status = 'active'
    group by provider_id`;
  const byProvider = new Map(rows.map((r) => [r.provider_id, r]));
  const total = (key: 'spent_day' | 'spent_month' | 'reserved') => rows.reduce((sum, r) => sum + Number(r[key]), 0);

  const providerBudgets = Object.fromEntries(
    voiceProviderIds.map((id) => {
      const row = byProvider.get(id);
      const config = providers.find((p) => p.id === id)!;
      const reserved = Number(row?.reserved ?? 0);
      return [
        id,
        {
          daily: { limitMicros: config.dailyBudgetMicros, spentMicros: Number(row?.spent_day ?? 0), reservedMicros: reserved },
          monthly: { limitMicros: config.monthlyBudgetMicros, spentMicros: Number(row?.spent_month ?? 0), reservedMicros: reserved },
          estimateMicros: callReservationMicros(config.estimatedPerMinuteMicros, settings.maxCallSeconds),
        },
      ];
    }),
  ) as Record<VoiceProviderId, ProviderBudget>;

  return {
    global: {
      daily: { limitMicros: settings.globalDailyBudgetMicros, spentMicros: total('spent_day'), reservedMicros: total('reserved') },
      monthly: { limitMicros: settings.globalMonthlyBudgetMicros, spentMicros: total('spent_month'), reservedMicros: total('reserved') },
    },
    providers: providerBudgets,
    activeCalls: rows.reduce((sum, r) => sum + r.active, 0),
    paidCallsToday: rows.reduce((sum, r) => sum + r.paid_today, 0),
  };
}

export function buildCandidates(
  providers: VoiceProviderSettings[],
  snapshot: BudgetSnapshot,
  settings: VoiceSettings,
  capabilities: ClientCapabilities | null,
): ProviderCandidate[] {
  return providers.map((p) => {
    const config = providerConfig(p.id);
    return {
      id: p.id,
      enabled: p.enabled,
      priority: p.priority,
      configured: config.configured,
      supportedByClient: capabilities ? isSupportedByClient(p.id, capabilities) : true,
      unavailableUntil: p.unavailableUntil,
      budget: providerBudgetStatus(snapshot.providers[p.id], snapshot.global, settings.fallbackThresholdPercent).status,
      isPaid: config.isPaid,
    };
  });
}

export function globalThresholdReached(snapshot: BudgetSnapshot, threshold: number): boolean {
  return [snapshot.global.daily, snapshot.global.monthly].some((line) => evaluateBudget(line, 0, threshold) !== 'ok');
}

export interface StartInput {
  capabilities: ClientCapabilities;
  exclude: VoiceProviderId[];
  clientKey: string;
  locale?: Locale;
}

export type StartResult = { ok: true; session: StartedVoiceSession } | { ok: false; code: 'VOICE_DISABLED' | 'NO_PROVIDER_AVAILABLE' | 'CALL_LIMIT_REACHED' | 'RATE_LIMITED'; skipped: Selection['skipped'] };

export async function startVoiceSession(input: StartInput, now = new Date()): Promise<StartResult> {
  const locale = input.locale ?? defaultLocale;
  const { result, eventIds, hangups } = await db().begin(async (sql) => {
    await sql`select pg_advisory_xact_lock(${ADMISSION_LOCK_KEY})`;
    const expired = await expireOverdueInTx(sql, now);

    const settings = await getVoiceSettings(sql);
    const providers = await getVoiceProviders(sql);
    const eventIds: string[] = [...expired.eventIds];
    const done = (result: StartResult) => ({ result, eventIds, hangups: expired.hangups });

    if (!settings.receptionistEnabled) return done({ ok: false, code: 'VOICE_DISABLED', skipped: [] });

    const [visitor] = await sql<{ active: number; recent: number }[]>`
      select (count(*) filter (where status = 'active'))::int as active,
             (count(*) filter (where started_at > ${new Date(now.getTime() - 3_600_000)}))::int as recent
      from voice_sessions where client_key = ${input.clientKey}`;
    if (visitor.active > 0 || visitor.recent >= MAX_SESSIONS_PER_VISITOR_PER_HOUR) return done({ ok: false, code: 'RATE_LIMITED', skipped: [] });

    const snapshot = await loadBudgetSnapshot(sql, settings, providers, now);
    if (snapshot.activeCalls >= settings.maxConcurrentCalls) return done({ ok: false, code: 'CALL_LIMIT_REACHED', skipped: [] });

    const selection = selectProvider({
      candidates: buildCandidates(providers, snapshot, settings, input.capabilities),
      preferred: settings.preferredProvider,
      autoFallback: settings.autoFallback,
      exclude: input.exclude,
      now,
      paidCallsLimitReached: snapshot.paidCallsToday >= settings.maxDailyPaidCalls,
      globalThresholdReached: globalThresholdReached(snapshot, settings.fallbackThresholdPercent),
    });

    eventIds.push(...(await recordBudgetEvents(sql, snapshot, settings, now)));

    if (!selection.providerId) {
      return done({ ok: false, code: 'NO_PROVIDER_AVAILABLE', skipped: selection.skipped });
    }

    const providerId = selection.providerId;
    const provider = providers.find((p) => p.id === providerId)!;
    const config = providerConfig(providerId);
    const expiresAt = new Date(now.getTime() + settings.maxCallSeconds * 1000);
    const [session] = await sql<{ id: string }[]>`
      insert into voice_sessions (provider_id, model, started_at, last_activity_at, expires_at, is_paid, reserved_micros, client_key, locale)
      values (${providerId}, ${config.model}, ${now}, ${now}, ${expiresAt}, ${config.isPaid}, ${callReservationMicros(provider.estimatedPerMinuteMicros, settings.maxCallSeconds)}, ${input.clientKey}, ${locale})
      returning id`;

    eventIds.push(await enqueueEvent(sql, 'voice.call.started', { sessionId: session.id, providerId, expiresAt: expiresAt.toISOString() }, session.id));
    const firstSkip = selection.skipped.find((s) => s.reason !== 'unsupported_client' && s.reason !== 'disabled');
    if (firstSkip) {
      eventIds.push(
        await enqueueEvent(sql, 'voice.provider.switched', { fromProviderId: firstSkip.providerId, toProviderId: providerId, reason: firstSkip.reason }, session.id),
      );
    }

    return done({
      ok: true,
      session: {
        sessionId: session.id,
        providerId,
        locale,
        greeting: locale === 'en' ? settings.greetingEn : settings.greeting,
        maxCallSeconds: settings.maxCallSeconds,
        inactivitySeconds: settings.inactivitySeconds,
        expiresAt: expiresAt.toISOString(),
      },
    });
  });

  await Promise.all(hangups.map((callId) => hangupRealtimeCall(callId)));
  await publishAfterCommit(eventIds);
  return result;
}

async function recordBudgetEvents(sql: Tx, snapshot: BudgetSnapshot, settings: VoiceSettings, now: Date): Promise<string[]> {
  const { dayStart, monthStart } = dayAndMonthStart(now, env().BAKERY_TIMEZONE);
  const lines: { scope: 'global' | VoiceProviderId; period: 'day' | 'month'; line: ProviderBudget['daily']; estimate: number }[] = [
    { scope: 'global', period: 'day', line: snapshot.global.daily, estimate: 0 },
    { scope: 'global', period: 'month', line: snapshot.global.monthly, estimate: 0 },
    ...voiceProviderIds.flatMap((id) => [
      { scope: id, period: 'day' as const, line: snapshot.providers[id].daily, estimate: 0 },
      { scope: id, period: 'month' as const, line: snapshot.providers[id].monthly, estimate: 0 },
    ]),
  ];
  const ids: string[] = [];
  for (const { scope, period, line } of lines) {
    if (line.limitMicros <= 0) continue;
    const exhausted = line.spentMicros + line.reservedMicros >= line.limitMicros;
    const status = exhausted ? 'exhausted' : evaluateBudget(line, 0, settings.fallbackThresholdPercent);
    if (status === 'ok') continue;
    const type = status === 'exhausted' ? 'voice.budget.exhausted' : 'voice.budget.threshold.reached';
    const since = period === 'day' ? dayStart : monthStart;
    const [already] = await sql`
      select 1 from outbox_events where type = ${type} and payload->>'scope' = ${scope} and payload->>'period' = ${period} and occurred_at >= ${since}`;
    if (already) continue;
    ids.push(
      status === 'exhausted'
        ? await enqueueEvent(sql, 'voice.budget.exhausted', { scope, period })
        : await enqueueEvent(sql, 'voice.budget.threshold.reached', {
            scope,
            period,
            percent: Math.floor(((line.spentMicros + line.reservedMicros) * 100) / line.limitMicros),
          }),
    );
  }
  return ids;
}

export interface ActiveSession {
  id: string;
  providerId: VoiceProviderId;
  locale: Locale;
  model: string;
  startedAt: Date;
  expiresAt: Date;
  reservedMicros: number;
  accruedMicros: number;
  externalCallId: string | null;
}

export async function requireActiveSession(sessionId: string, clientKey: string, now = new Date()): Promise<ActiveSession> {
  if (!/^[0-9a-f-]{36}$/i.test(sessionId)) throw new AppError('NOT_FOUND');
  const [row] = await db()<Record<string, unknown>[]>`
    select id, provider_id, locale, model, status, started_at, expires_at, reserved_micros, accrued_micros, external_call_id
    from voice_sessions where id = ${sessionId} and client_key = ${clientKey}`;
  if (!row) throw new AppError('NOT_FOUND');
  if (row.status !== 'active' || (row.expires_at as Date).getTime() <= now.getTime()) throw new AppError('SESSION_EXPIRED');
  if (Number(row.accrued_micros) >= Number(row.reserved_micros)) throw new AppError('SESSION_EXPIRED');
  return {
    id: row.id as string,
    providerId: row.provider_id as VoiceProviderId,
    locale: toLocale(row.locale),
    model: row.model as string,
    startedAt: row.started_at as Date,
    expiresAt: row.expires_at as Date,
    reservedMicros: Number(row.reserved_micros),
    accruedMicros: Number(row.accrued_micros),
    externalCallId: (row.external_call_id as string | null) ?? null,
  };
}

export interface TurnUsage {
  inputTextTokens?: number;
  outputTextTokens?: number;
  cachedTokens?: number;
  transcriptionSeconds?: number;
  speechCharacters?: number;
  costMicros: number;
}

export async function recordTurnUsage(sessionId: string, usage: TurnUsage, outcome?: { kind: 'reservation_created' | 'reservation_changed'; reservationId: string }): Promise<{ withinBudget: boolean }> {
  const [row] = await db()<{ accrued_micros: string; reserved_micros: string }[]>`
    update voice_sessions set
      input_text_tokens = coalesce(input_text_tokens, 0) + ${usage.inputTextTokens ?? 0},
      output_text_tokens = coalesce(output_text_tokens, 0) + ${usage.outputTextTokens ?? 0},
      cached_tokens = coalesce(cached_tokens, 0) + ${usage.cachedTokens ?? 0},
      transcription_seconds = case when ${usage.transcriptionSeconds ?? null}::int is null then transcription_seconds
                                   else coalesce(transcription_seconds, 0) + ${usage.transcriptionSeconds ?? 0} end,
      speech_characters = case when ${usage.speechCharacters ?? null}::int is null then speech_characters
                               else coalesce(speech_characters, 0) + ${usage.speechCharacters ?? 0} end,
      accrued_micros = accrued_micros + ${usage.costMicros},
      turns = turns + 1,
      last_activity_at = now(),
      outcome = coalesce(${outcome?.kind ?? null}, outcome),
      reservation_id = coalesce(${outcome?.reservationId ?? null}::uuid, reservation_id)
    where id = ${sessionId} and status = 'active'
    returning accrued_micros, reserved_micros`;
  if (!row) {
    await db()`update voice_sessions set cost_micros = coalesce(cost_micros, 0) + ${usage.costMicros} where id = ${sessionId}`;
    return { withinBudget: false };
  }
  return { withinBudget: Number(row.accrued_micros) < Number(row.reserved_micros) };
}

export async function recordOutcome(sessionId: string, outcome: { kind: 'reservation_created' | 'reservation_changed'; reservationId: string }): Promise<void> {
  await db()`
    update voice_sessions set outcome = ${outcome.kind}, reservation_id = ${outcome.reservationId}, last_activity_at = now()
    where id = ${sessionId} and status = 'active'`;
}

const PENDING_CALL = 'pending';

export async function claimRealtimeSlot(sessionId: string): Promise<boolean> {
  const rows = await db()`
    update voice_sessions set external_call_id = ${PENDING_CALL}
    where id = ${sessionId} and status = 'active' and external_call_id is null
    returning id`;
  return rows.length === 1;
}

export async function releaseRealtimeSlot(sessionId: string): Promise<void> {
  await db()`update voice_sessions set external_call_id = null where id = ${sessionId} and external_call_id = ${PENDING_CALL}`;
}

export async function setExternalCallId(sessionId: string, callId: string): Promise<boolean> {
  const rows = await db()`
    update voice_sessions set external_call_id = ${callId}
    where id = ${sessionId} and status = 'active' and external_call_id = ${PENDING_CALL}
    returning id`;
  return rows.length === 1;
}

const TURN_LEASE_SECONDS = 60;

export async function acquireTurnLease(sessionId: string, clientKey: string): Promise<void> {
  const rows = await db()`
    update voice_sessions set turn_locked_until = now() + ${TURN_LEASE_SECONDS} * interval '1 second'
    where id = ${sessionId} and client_key = ${clientKey} and status = 'active' and (turn_locked_until is null or turn_locked_until < now())
    returning id`;
  if (rows.length === 0) throw new AppError('RATE_LIMITED', tx('voice.waitForReply'));
}

export async function releaseTurnLease(sessionId: string): Promise<void> {
  await db()`update voice_sessions set turn_locked_until = null where id = ${sessionId}`;
}

export async function settleSession(
  sessionId: string,
  input: { status: 'completed' | 'failed' | 'expired'; reason?: string; clientUsage?: ClientReportedUsage },
  now = new Date(),
): Promise<boolean> {
  const { settled, eventIds, callId } = await db().begin(async (sql) => {
    const settled = await settleInTx(sql, sessionId, input, now);
    return settled ? { settled: true, eventIds: settled.eventIds, callId: settled.callId } : { settled: false, eventIds: [], callId: null };
  });
  if (callId) await hangupRealtimeCall(callId);
  await publishAfterCommit(eventIds);
  return settled;
}

async function settleInTx(
  sql: Tx,
  sessionId: string,
  input: { status: 'completed' | 'failed' | 'expired'; reason?: string; clientUsage?: ClientReportedUsage },
  now: Date,
): Promise<{ eventIds: string[]; callId: string | null } | null> {
  const [s] = await sql<Record<string, unknown>[]>`
    select id, provider_id, model, started_at, expires_at, reserved_micros, accrued_micros, external_call_id, outcome
    from voice_sessions where id = ${sessionId} and status = 'active' for update`;
  if (!s) return null;

  const providerId = s.provider_id as VoiceProviderId;
  const reserved = Number(s.reserved_micros);
  const endedAt = new Date(Math.min(now.getTime(), (s.expires_at as Date).getTime() + EXPIRY_GRACE_MS));
  const seconds = Math.max(1, Math.ceil((endedAt.getTime() - (s.started_at as Date).getTime()) / 1000));

  const isRealtime = providerId === 'openai-realtime';
  const cost = isRealtime
    ? settleCost({
        measuredMicros: null,
        clientReportedMicros: input.clientUsage ? realtimeCost(s.model as string, input.clientUsage) : null,
        durationEstimateMicros: realtimeDurationEstimate(s.model as string, seconds),
        reservedMicros: reserved,
      })
    : settleCost({ measuredMicros: Number(s.accrued_micros), clientReportedMicros: null, durationEstimateMicros: null, reservedMicros: reserved });

  const usage = isRealtime && input.clientUsage ? input.clientUsage : null;
  const outcome = (s.outcome as string | null) ?? (input.status === 'completed' ? 'no_reservation' : 'failed');
  await sql`
    update voice_sessions set
      status = ${input.status}, ended_at = ${endedAt}, reserved_micros = 0, cost_micros = ${cost.costMicros},
      usage_source = ${cost.source}, outcome = ${outcome}, failure_reason = ${input.reason?.slice(0, 300) ?? null},
      input_text_tokens = coalesce(${usage?.inputTextTokens ?? null}, input_text_tokens),
      output_text_tokens = coalesce(${usage?.outputTextTokens ?? null}, output_text_tokens),
      input_audio_tokens = coalesce(${usage?.inputAudioTokens ?? null}, input_audio_tokens),
      output_audio_tokens = coalesce(${usage?.outputAudioTokens ?? null}, output_audio_tokens),
      cached_tokens = coalesce(${usage?.cachedTokens ?? null}, cached_tokens)
    where id = ${sessionId}`;

  const eventIds =
    input.status === 'failed'
      ? [await enqueueEvent(sql, 'voice.call.failed', { sessionId, providerId, stage: 'call', reason: input.reason ?? 'unknown' }, sessionId)]
      : [await enqueueEvent(sql, 'voice.call.completed', { sessionId, providerId, costMicros: cost.costMicros, usageSource: cost.source, outcome }, sessionId)];
  const callId = (s.external_call_id as string | null) ?? null;
  return { eventIds, callId: callId === PENDING_CALL ? null : callId };
}

export async function failSessionInit(sessionId: string, clientKey: string, reason: string, now = new Date()): Promise<void> {
  const eventIds = await db().begin(async (sql) => {
    const [s] = await sql<{ provider_id: VoiceProviderId }[]>`
      select provider_id from voice_sessions
      where id = ${sessionId} and client_key = ${clientKey} and status = 'active'
        and turns = 0 and started_at > ${new Date(now.getTime() - INIT_WINDOW_MS)}`;
    if (!s) {
      const settled = await settleInTx(sql, sessionId, { status: 'failed', reason: `client: ${reason}` }, now);
      return settled?.eventIds ?? [];
    }
    const settled = await settleInTx(sql, sessionId, { status: 'failed', reason: `init: ${reason}` }, now);
    const until = new Date(now.getTime() + UNAVAILABLE_MINUTES * 60_000);
    await sql`update voice_providers set unavailable_until = ${until}, unavailable_reason = ${reason.slice(0, 200)} where id = ${s.provider_id}`;
    return [
      ...(settled?.eventIds ?? []),
      await enqueueEvent(sql, 'voice.provider.unavailable', { providerId: s.provider_id, reason: reason.slice(0, 200), until: until.toISOString() }, sessionId),
    ];
  });
  await publishAfterCommit(eventIds);
}

async function expireOverdueInTx(sql: Tx, now: Date): Promise<{ eventIds: string[]; hangups: string[] }> {
  const overdue = await sql<{ id: string }[]>`
    select id from voice_sessions where status = 'active' and expires_at < ${new Date(now.getTime() - EXPIRY_GRACE_MS)}
    order by expires_at limit 50`;
  const eventIds: string[] = [];
  const hangups: string[] = [];
  for (const { id } of overdue) {
    const settled = await settleInTx(sql, id, { status: 'expired', reason: 'max_duration_exceeded' }, now);
    if (settled) {
      eventIds.push(...settled.eventIds);
      if (settled.callId) hangups.push(settled.callId);
    }
  }
  return { eventIds, hangups };
}

export async function expireOverdueSessions(now = new Date()): Promise<{ expired: number }> {
  const { eventIds, hangups } = await db().begin((sql) => expireOverdueInTx(sql, now));
  await Promise.all(hangups.map((callId) => hangupRealtimeCall(callId)));
  await publishAfterCommit(eventIds);
  if (hangups.length || eventIds.length) log('info', 'voice_sessions_expired', { count: eventIds.length });
  return { expired: eventIds.length };
}

export async function expireSessionIfOverdue(sessionId: string, now = new Date()): Promise<{ expired: boolean }> {
  const [row] = await db()<{ expires_at: Date }[]>`select expires_at from voice_sessions where id = ${sessionId} and status = 'active'`;
  if (!row || row.expires_at.getTime() > now.getTime()) return { expired: false };
  return { expired: await settleSession(sessionId, { status: 'expired', reason: 'max_duration_exceeded' }, now) };
}

export async function voiceOverview(now = new Date()) {
  const sql = db();
  const [settings, providers] = await Promise.all([getVoiceSettings(sql), getVoiceProviders(sql)]);
  const snapshot = await loadBudgetSnapshot(sql, settings, providers, now);
  const candidates = buildCandidates(providers, snapshot, settings, null);
  const selection = selectProvider({
    candidates,
    preferred: settings.preferredProvider,
    autoFallback: settings.autoFallback,
    exclude: [],
    now,
    paidCallsLimitReached: snapshot.paidCallsToday >= settings.maxDailyPaidCalls,
    globalThresholdReached: globalThresholdReached(snapshot, settings.fallbackThresholdPercent),
  });
  return {
    settings,
    providers: providers.map((p) => ({
      ...p,
      configured: providerConfig(p.id).configured,
      model: providerConfig(p.id).model,
      budget: snapshot.providers[p.id],
      budgetStatus: candidates.find((c) => c.id === p.id)!.budget,
    })),
    global: snapshot.global,
    activeCalls: snapshot.activeCalls,
    paidCallsToday: snapshot.paidCallsToday,
    effectiveProvider: settings.receptionistEnabled ? selection.providerId : null,
    skipped: selection.skipped,
  };
}

export type VoiceOverview = Awaited<ReturnType<typeof voiceOverview>>;

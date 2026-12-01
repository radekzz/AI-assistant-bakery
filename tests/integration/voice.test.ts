/**
 * Integration tests of the voice receptionist.
 * Session admission and budget: the preferred provider reserves its estimated cost (17 000
 * micro-USD/min x 5 min default max call length), concurrent calls cannot overspend, concurrency
 * (max 2) and per-visitor (one active call) limits, automatic budget fallback
 * (Premium -> Standard -> Economy), no provider when the global budget is exhausted, init failures,
 * conservative settlement of expired sessions (never zero), server-measured usage, one realtime
 * call per session, one paid turn at a time bound to the owner, and session ownership per visitor.
 * Tools and agent turn (mocked LLM): unknown tools / invalid input rejected, reservation requires
 * explicit confirmation and repeated calls are idempotent, no disclosure without code and matching
 * phone with rate-limited guessing (after the limit even the correct pair is refused), and a full
 * turn model -> server-side tools -> reply.
 * Language: an English session remembers its locale and gets greeting_en; tools answer an English call with
 * English product texts, allergens, messages and spelled codes, and the turn offers English tool descriptions.
 * start(clientKey, exclude?, locale?) starts a session with all client capabilities.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { executeTool } from '@/agents/receptionist/tools';
import { runAgentTurn } from '@/voice/server/agent-turn';
import type { ChatLlm, LlmResponse } from '@/voice/server/llm';
import { acquireTurnLease, claimRealtimeSlot, expireOverdueSessions, failSessionInit, recordTurnUsage, releaseTurnLease, requireActiveSession, setExternalCallId, settleSession, startVoiceSession } from '@/voice/server/sessions';
import { createReservation } from '@/modules/reservations/service';
import { openDate, outbox, PRODUCT, reservationInput, resetDatabase } from './helpers';

const allCapabilities = { microphone: true, speechRecognition: true, speechSynthesis: true, mediaRecorder: true, webrtc: true };
const start = (clientKey: string, exclude: ('browser-gemini' | 'openai-pipeline' | 'openai-realtime')[] = [], locale?: 'cs' | 'en') =>
  startVoiceSession({ capabilities: allCapabilities, exclude, clientKey, locale });

describe('voice session admission and budget', () => {
  beforeEach(resetDatabase);

  it('uses the preferred provider and reserves its estimated cost', async () => {
    const result = await start('visitor-1');
    expect(result.ok && result.session.providerId).toBe('browser-gemini');
    const [session] = await db()<{ reserved_micros: string; status: string }[]>`select reserved_micros, status from voice_sessions`;
    expect(Number(session.reserved_micros)).toBe(85_000);
    expect(await outbox('voice.call.started')).toHaveLength(1);
  });

  it('does not let concurrent calls overspend the budget', async () => {
    await db()`update voice_settings set global_daily_budget_micros = 100000, max_concurrent_calls = 10`;
    const results = await Promise.all(Array.from({ length: 5 }, (_, i) => start(`visitor-${i}`)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });

  it('enforces concurrency and per-visitor limits', async () => {
    expect((await start('a')).ok).toBe(true);
    expect(await start('a')).toMatchObject({ ok: false, code: 'RATE_LIMITED' });
    expect((await start('b')).ok).toBe(true);
    expect(await start('c')).toMatchObject({ ok: false, code: 'CALL_LIMIT_REACHED' });
  });

  it('falls back automatically when the budget of a provider is exhausted', async () => {
    await db()`update voice_settings set preferred_provider = 'openai-realtime'`;
    await db()`update voice_providers set priority = case id when 'openai-realtime' then 1 when 'openai-pipeline' then 2 else 3 end`;
    await db()`update voice_providers set daily_budget_micros = 1000 where id = 'openai-realtime'`;
    const result = await start('visitor');
    expect(result.ok && result.session.providerId).toBe('openai-pipeline');
    const [switched] = await outbox('voice.provider.switched');
    expect(switched.payload).toMatchObject({ fromProviderId: 'openai-realtime', toProviderId: 'openai-pipeline', reason: 'budget_exhausted' });
  });

  it('offers no provider (online reservation) when the global budget is exhausted', async () => {
    await db()`update voice_settings set global_daily_budget_micros = 0`;
    const result = await start('visitor');
    expect(result).toMatchObject({ ok: false, code: 'NO_PROVIDER_AVAILABLE' });
  });

  it('marks a provider unavailable after an initialization failure and picks the next one', async () => {
    const first = await start('visitor');
    if (!first.ok) throw new Error('expected a session');
    await failSessionInit(first.session.sessionId, 'visitor', 'mic failed');
    const second = await start('visitor', [first.session.providerId]);
    expect(second.ok && second.session.providerId).toBe('openai-pipeline');
    const [provider] = await db()<{ unavailable_until: Date | null }[]>`select unavailable_until from voice_providers where id = 'browser-gemini'`;
    expect(provider.unavailable_until).not.toBeNull();
    const [failed] = await db()<{ status: string; reserved_micros: string }[]>`select status, reserved_micros from voice_sessions where id = ${first.session.sessionId}`;
    expect(failed).toMatchObject({ status: 'failed', reserved_micros: '0' });
  });

  it('settles expired sessions with a conservative cost, never zero', async () => {
    await db()`update voice_settings set preferred_provider = 'openai-realtime'`;
    const result = await start('visitor');
    if (!result.ok) throw new Error('expected a session');
    const later = new Date(Date.now() + 10 * 60_000);
    expect((await expireOverdueSessions(later)).expired).toBe(1);
    const [session] = await db()<{ status: string; cost_micros: string; usage_source: string; reserved_micros: string }[]>`
      select status, cost_micros, usage_source, reserved_micros from voice_sessions`;
    expect(session.status).toBe('expired');
    expect(Number(session.cost_micros)).toBeGreaterThan(0);
    expect(session.usage_source).toBe('estimated');
    expect(Number(session.reserved_micros)).toBe(0);
    await expect(requireActiveSession(result.session.sessionId, 'visitor')).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
  });

  it('records server-measured usage and stops when the call budget is used up', async () => {
    const result = await start('visitor');
    if (!result.ok) throw new Error('expected a session');
    const id = result.session.sessionId;
    expect((await recordTurnUsage(id, { inputTextTokens: 1000, outputTextTokens: 100, cachedTokens: 0, costMicros: 10_000 })).withinBudget).toBe(true);
    expect((await recordTurnUsage(id, { inputTextTokens: 1000, outputTextTokens: 100, cachedTokens: 0, costMicros: 80_000 })).withinBudget).toBe(false);
    await expect(requireActiveSession(id, 'visitor')).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
    await settleSession(id, { status: 'completed' });
    const [s] = await db()<{ cost_micros: string; usage_source: string; input_text_tokens: number; input_audio_tokens: number | null }[]>`
      select cost_micros, usage_source, input_text_tokens, input_audio_tokens from voice_sessions`;
    expect(s).toMatchObject({ cost_micros: '90000', usage_source: 'server', input_text_tokens: 2000, input_audio_tokens: null });
  });

  it('allows exactly one realtime call per session and refuses to attach a call to an ended session', async () => {
    await db()`update voice_settings set preferred_provider = 'openai-realtime'`;
    const result = await start('visitor');
    if (!result.ok) throw new Error('expected a session');
    const id = result.session.sessionId;
    const claims = await Promise.all([claimRealtimeSlot(id), claimRealtimeSlot(id), claimRealtimeSlot(id)]);
    expect(claims.filter(Boolean)).toHaveLength(1);
    await settleSession(id, { status: 'completed' });
    expect(await setExternalCallId(id, 'rtc_late')).toBe(false);
  });

  it('runs only one paid turn per call at a time, bound to the owner', async () => {
    const result = await start('visitor');
    if (!result.ok) throw new Error('expected a session');
    const id = result.session.sessionId;
    await acquireTurnLease(id, 'visitor');
    await expect(acquireTurnLease(id, 'visitor')).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    await expect(acquireTurnLease(id, 'intruder')).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    await releaseTurnLease(id);
    await expect(acquireTurnLease(id, 'visitor')).resolves.toBeUndefined();
  });

  it('a late init failure does not take the provider out of rotation', async () => {
    const result = await start('visitor');
    if (!result.ok) throw new Error('expected a session');
    await recordTurnUsage(result.session.sessionId, { costMicros: 10 });
    await failSessionInit(result.session.sessionId, 'visitor', 'fake');
    const [provider] = await db()<{ unavailable_until: Date | null }[]>`select unavailable_until from voice_providers where id = 'browser-gemini'`;
    expect(provider.unavailable_until).toBeNull();
  });

  it('a session belongs to the visitor that created it', async () => {
    const result = await start('owner');
    if (!result.ok) throw new Error('expected a session');
    await expect(requireActiveSession(result.session.sessionId, 'someone-else')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('receptionist tools and agent turn (mocked LLM)', () => {
  beforeEach(resetDatabase);

  it('rejects unknown tools and invalid input with error codes', async () => {
    const ctx = { sessionId: '00000000-0000-4000-8000-0000000000aa', now: new Date() };
    expect((await executeTool('dropDatabase', {}, ctx)).result).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
    expect((await executeTool('createReservation', { items: [] }, ctx)).result).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
  });

  it('requires explicit confirmation to create a reservation', async () => {
    const date = await openDate(1);
    const ctx = { sessionId: '00000000-0000-4000-8000-0000000000ab', now: new Date() };
    const args = { pickupDate: date, pickupTime: '08:00', items: [{ productId: PRODUCT.roll, quantity: 5 }], customerName: 'Petr', customerPhone: '777111222' };
    expect((await executeTool('createReservation', { ...args, customerConfirmed: false }, ctx)).result.ok).toBe(false);
    const created = await executeTool('createReservation', { ...args, customerConfirmed: true }, ctx);
    expect(created.result.ok).toBe(true);
    await executeTool('createReservation', { ...args, customerConfirmed: true }, ctx);
    const rows = await db()<{ source: string }[]>`select source from reservations`;
    expect(rows).toEqual([{ source: 'voice' }]);
    expect(created.notice?.manageUrl).toContain('/rezervace/');
    expect(JSON.stringify(created.result)).not.toContain('777111222');
  });

  it('does not disclose reservations without code and matching phone, and limits guessing', async () => {
    const date = await openDate(1);
    const { reservation } = await createReservation('online', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 2 }]));
    const ctx = { sessionId: '00000000-0000-4000-8000-0000000000ac', now: new Date() };
    expect((await executeTool('findReservation', { code: reservation.code, phone: '777999999' }, ctx)).result).toMatchObject({ ok: false, error: { code: 'RESERVATION_NOT_FOUND' } });
    expect((await executeTool('findReservation', { code: reservation.code, phone: '777000111' }, ctx)).result).toMatchObject({ ok: true });
    for (let i = 0; i < 5; i++) await executeTool('findReservation', { code: 'AAAAAA', phone: '777999999' }, ctx);
    expect((await executeTool('findReservation', { code: 'AAAAAA', phone: '777999999' }, ctx)).result).toMatchObject({ ok: false, error: { code: 'RATE_LIMITED' } });
    expect((await executeTool('findReservation', { code: reservation.code, phone: '777000111' }, ctx)).result).toMatchObject({ ok: false, error: { code: 'RATE_LIMITED' } });
  });

  it('runs a full turn: model -> tools on the server -> reply', async () => {
    const date = await openDate(1);
    const script: LlmResponse[] = [
      { text: null, calls: [{ id: 'c1', name: 'getProducts', args: {} }], usage: { inputTokens: 100, cachedTokens: 0, outputTokens: 10 } },
      {
        text: null,
        calls: [{ id: 'c2', name: 'createReservation', args: { pickupDate: date, pickupTime: '09:00', items: [{ productId: PRODUCT.croissant, quantity: 2 }], customerName: 'Eva', customerPhone: '602123456', customerConfirmed: true } }],
        usage: { inputTokens: 200, cachedTokens: 50, outputTokens: 20 },
      },
      { text: 'Hotovo, rezervace je vytvořená.', calls: [], usage: { inputTokens: 300, cachedTokens: 0, outputTokens: 15 } },
    ];
    const seen: string[] = [];
    const llm: ChatLlm = {
      model: 'mock-llm',
      async complete(_system, messages) {
        seen.push(messages.at(-1)!.role);
        return script.shift()!;
      },
    };
    const result = await runAgentTurn({ llm, instructions: 'test', history: [], userText: 'Dva croissanty na zítra v devět, Eva, 602123456. Ano, potvrzuji.', ctx: { sessionId: '00000000-0000-4000-8000-0000000000ad', now: new Date() } });
    expect(result.reply).toBe('Hotovo, rezervace je vytvořená.');
    expect(result.usage).toEqual({ inputTokens: 600, cachedTokens: 50, outputTokens: 45 });
    expect(result.outcome?.kind).toBe('reservation_created');
    expect(seen).toEqual(['user', 'tool', 'tool']);
    expect(await outbox('reservation.created')).toHaveLength(1);
  });
});

describe('voice call language', () => {
  beforeEach(resetDatabase);

  it('a Czech session is the default and greets with the Czech greeting', async () => {
    const result = await start('visitor');
    if (!result.ok) throw new Error('expected a session');
    const [settings] = await db()<{ greeting: string }[]>`select greeting from voice_settings`;
    expect(result.session).toMatchObject({ locale: 'cs', greeting: settings.greeting });
    expect((await requireActiveSession(result.session.sessionId, 'visitor')).locale).toBe('cs');
  });

  it('an English session remembers its locale and returns greeting_en', async () => {
    await db()`update voice_settings set greeting_en = 'Hello from the bakery.'`;
    const result = await start('visitor', [], 'en');
    if (!result.ok) throw new Error('expected a session');
    expect(result.session).toMatchObject({ locale: 'en', greeting: 'Hello from the bakery.' });
    const [row] = await db()<{ locale: string }[]>`select locale from voice_sessions where id = ${result.session.sessionId}`;
    expect(row.locale).toBe('en');
    expect((await requireActiveSession(result.session.sessionId, 'visitor')).locale).toBe('en');
  });

  it('tools answer an English call in English', async () => {
    const date = await openDate(1);
    const ctx = { sessionId: '00000000-0000-4000-8000-0000000000ba', now: new Date(), locale: 'en' as const };
    const products = (await executeTool('getProducts', {}, ctx)).result;
    expect(JSON.stringify(products)).toContain('Butter croissant');
    const details = (await executeTool('getProductDetails', { productId: PRODUCT.croissant }, ctx)).result as { ok: true; data: { allergens: string[] } };
    expect(details.data.allergens).toContain('Milk');
    const created = await executeTool(
      'createReservation',
      { pickupDate: date, pickupTime: '09:00', items: [{ productId: PRODUCT.croissant, quantity: 1 }], customerName: 'Anna', customerPhone: '602123456', customerConfirmed: true },
      ctx,
    );
    const data = (created.result as { ok: true; data: { code: string; codeSpoken: string; message: string } }).data;
    expect(data.message).toBe('The reservation has been created.');
    expect(data.codeSpoken.split(', ')).toHaveLength(6);
    expect(data.codeSpoken).not.toMatch(/[áéíóú]|ká|kvé|iks/);
    const missing = await executeTool('findReservation', { code: 'AAAAAA', phone: '777999999' }, ctx);
    expect(missing.result).toMatchObject({ ok: false, error: { code: 'RESERVATION_NOT_FOUND', message: 'The reservation was not found.' } });
  });

  it('an English agent turn offers English tool descriptions and an English fallback', async () => {
    let tools: { name: string; description: string }[] = [];
    const llm: ChatLlm = {
      model: 'mock-llm',
      async complete(_system, _messages, offered) {
        if (offered.length) tools = offered;
        return { text: null, calls: [{ id: 'x', name: 'endCall', args: {} }], usage: { inputTokens: 1, cachedTokens: 0, outputTokens: 1 } };
      },
    };
    const result = await runAgentTurn({ llm, instructions: 'test', history: [], userText: 'Bye', ctx: { sessionId: '00000000-0000-4000-8000-0000000000bb', now: new Date(), locale: 'en' } });
    expect(tools.find((t) => t.name === 'endCall')?.description).toBe('Ends the call after saying goodbye.');
    expect(result.reply).toBe('I am sorry, that did not work just now. You can also make a reservation online on our website.');
    expect(result.endCall).toBe(true);
  });
});

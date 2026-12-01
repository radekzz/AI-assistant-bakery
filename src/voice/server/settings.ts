/**
 * Voice settings (voice_settings, single row id = 1) and per-provider settings (voice_providers).
 *
 * - getVoiceSettings(sql?): global voice settings (enabled, preferred provider, fallback, greeting (Czech) and greetingEn
 *   (English), limits, budgets).
 * - getVoiceProviders(sql?): provider settings ordered by priority; estimatedPerMinuteMicros is a conservative price
 *   estimate per minute, a call reserves it x max call minutes.
 * - voiceSettingsInputSchema / VoiceSettingsInput: validated admin form input.
 * - updateVoiceSettings(input): saves the settings; providers are saved in the submitted order, which becomes their
 *   priority. Applies to new calls only.
 * - resetProviderAvailability(id): clears a temporary "unavailable" mark (manual recovery from the admin).
 */
import 'server-only';
import { z } from 'zod';
import { db, type Sql } from '@/lib/db';
import { voiceProviderIds, type VoiceProviderId } from '../types';
import { tx } from '@/i18n/server-text';

export interface VoiceSettings {
  receptionistEnabled: boolean;
  preferredProvider: VoiceProviderId;
  autoFallback: boolean;
  greeting: string;
  greetingEn: string;
  maxCallSeconds: number;
  inactivitySeconds: number;
  globalDailyBudgetMicros: number;
  globalMonthlyBudgetMicros: number;
  fallbackThresholdPercent: number;
  maxConcurrentCalls: number;
  maxDailyPaidCalls: number;
}

export interface VoiceProviderSettings {
  id: VoiceProviderId;
  enabled: boolean;
  priority: number;
  dailyBudgetMicros: number;
  monthlyBudgetMicros: number;
  estimatedPerMinuteMicros: number;
  unavailableUntil: Date | null;
  unavailableReason: string | null;
}

export async function getVoiceSettings(sql: Sql = db()): Promise<VoiceSettings> {
  const [r] = await sql<Record<string, unknown>[]>`select * from voice_settings where id = 1`;
  if (!r) throw new Error('voice_settings row is missing; run the seed');
  return {
    receptionistEnabled: r.receptionist_enabled as boolean,
    preferredProvider: r.preferred_provider as VoiceProviderId,
    autoFallback: r.auto_fallback as boolean,
    greeting: r.greeting as string,
    greetingEn: r.greeting_en as string,
    maxCallSeconds: r.max_call_seconds as number,
    inactivitySeconds: r.inactivity_seconds as number,
    globalDailyBudgetMicros: Number(r.global_daily_budget_micros),
    globalMonthlyBudgetMicros: Number(r.global_monthly_budget_micros),
    fallbackThresholdPercent: r.fallback_threshold_percent as number,
    maxConcurrentCalls: r.max_concurrent_calls as number,
    maxDailyPaidCalls: r.max_daily_paid_calls as number,
  };
}

export async function getVoiceProviders(sql: Sql = db()): Promise<VoiceProviderSettings[]> {
  const rows = await sql<Record<string, unknown>[]>`select * from voice_providers order by priority`;
  return rows.map((r) => ({
    id: r.id as VoiceProviderId,
    enabled: r.enabled as boolean,
    priority: r.priority as number,
    dailyBudgetMicros: Number(r.daily_budget_micros),
    monthlyBudgetMicros: Number(r.monthly_budget_micros),
    estimatedPerMinuteMicros: Number(r.estimated_per_minute_micros),
    unavailableUntil: (r.unavailable_until as Date | null) ?? null,
    unavailableReason: (r.unavailable_reason as string | null) ?? null,
  }));
}

const micros = z.coerce.number().int().min(0).max(1_000_000_000);

export const voiceSettingsInputSchema = z.object({
  receptionistEnabled: z.boolean(),
  preferredProvider: z.enum(voiceProviderIds),
  autoFallback: z.boolean(),
  greeting: z.string().trim().min(1).max(300),
  greetingEn: z.string().trim().min(1).max(300),
  maxCallSeconds: z.coerce.number().int().min(30).max(900),
  inactivitySeconds: z.coerce.number().int().min(10).max(300),
  globalDailyBudgetMicros: micros,
  globalMonthlyBudgetMicros: micros,
  fallbackThresholdPercent: z.coerce.number().int().min(1).max(100),
  maxConcurrentCalls: z.coerce.number().int().min(1).max(50),
  maxDailyPaidCalls: z.coerce.number().int().min(0).max(10_000),
  providers: z
    .array(
      z.object({
        id: z.enum(voiceProviderIds),
        enabled: z.boolean(),
        dailyBudgetMicros: micros,
        monthlyBudgetMicros: micros,
        estimatedPerMinuteMicros: micros,
      }),
    )
    .length(voiceProviderIds.length)
    .refine((list) => new Set(list.map((p) => p.id)).size === list.length, tx('voice.duplicateProvider')),
});

export type VoiceSettingsInput = z.infer<typeof voiceSettingsInputSchema>;

export async function updateVoiceSettings(input: VoiceSettingsInput): Promise<void> {
  await db().begin(async (sql) => {
    for (const [index, p] of input.providers.entries()) {
      await sql`
        update voice_providers set enabled = ${p.enabled}, priority = ${index + 1},
          daily_budget_micros = ${p.dailyBudgetMicros}, monthly_budget_micros = ${p.monthlyBudgetMicros},
          estimated_per_minute_micros = ${p.estimatedPerMinuteMicros}, updated_at = now()
        where id = ${p.id}`;
    }
    await sql`
      update voice_settings set
        receptionist_enabled = ${input.receptionistEnabled}, preferred_provider = ${input.preferredProvider},
        auto_fallback = ${input.autoFallback}, greeting = ${input.greeting}, greeting_en = ${input.greetingEn}, max_call_seconds = ${input.maxCallSeconds},
        inactivity_seconds = ${input.inactivitySeconds}, global_daily_budget_micros = ${input.globalDailyBudgetMicros},
        global_monthly_budget_micros = ${input.globalMonthlyBudgetMicros}, fallback_threshold_percent = ${input.fallbackThresholdPercent},
        max_concurrent_calls = ${input.maxConcurrentCalls}, max_daily_paid_calls = ${input.maxDailyPaidCalls}, updated_at = now()
      where id = 1`;
  });
}

export async function resetProviderAvailability(id: VoiceProviderId): Promise<void> {
  await db()`update voice_providers set unavailable_until = null, unavailable_reason = null, updated_at = now() where id = ${id}`;
}

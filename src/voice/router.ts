/**
 * Voice Provider Router: deterministic choice of the provider for a new call.
 *
 * - skipReasonLabels: Czech admin labels for each SkipReason.
 * - orderCandidates(candidates, preferred): preferred provider first, then by configured priority.
 * - skipReason(candidate, input): why a candidate cannot take the call (excluded, disabled, not configured,
 *   unsupported by the browser, temporarily unavailable, budget, paid-call limit), or null.
 * - selectProvider(input): first usable candidate plus the skipped ones; without autoFallback only the preferred
 *   provider is considered.
 *
 * Notes: paid providers (isPaid) are subject to the daily paid-call limit, and once global spending reached the
 * fallback threshold (globalThresholdReached) only free providers remain.
 */

import type { BudgetStatus } from './budget';
import type { VoiceProviderId } from './types';

export type SkipReason =
  | 'excluded'
  | 'disabled'
  | 'not_configured'
  | 'unsupported_client'
  | 'temporarily_unavailable'
  | 'budget_exhausted'
  | 'budget_threshold'
  | 'operational_limit';

export const skipReasonLabels: Record<SkipReason, string> = {
  excluded: 'Selhalo spojení v tomto hovoru',
  disabled: 'Vypnuto',
  not_configured: 'Chybí konfigurace (API klíč)',
  unsupported_client: 'Nepodporováno prohlížečem',
  temporarily_unavailable: 'Dočasně nedostupné po chybě',
  budget_exhausted: 'Vyčerpaný rozpočet',
  budget_threshold: 'Rozpočet nad prahem pro fallback',
  operational_limit: 'Dosažen denní limit placených hovorů',
};

export interface ProviderCandidate {
  id: VoiceProviderId;
  enabled: boolean;
  priority: number;
  configured: boolean;
  supportedByClient: boolean;
  unavailableUntil: Date | null;
  budget: BudgetStatus;
  isPaid: boolean;
}

export interface SelectionInput {
  candidates: ProviderCandidate[];
  preferred: VoiceProviderId;
  autoFallback: boolean;
  exclude: VoiceProviderId[];
  now: Date;
  paidCallsLimitReached: boolean;
  globalThresholdReached: boolean;
}

export interface Selection {
  providerId: VoiceProviderId | null;
  skipped: { providerId: VoiceProviderId; reason: SkipReason }[];
}

export function orderCandidates(candidates: ProviderCandidate[], preferred: VoiceProviderId): ProviderCandidate[] {
  return [...candidates].sort((a, b) => {
    if (a.id === preferred) return -1;
    if (b.id === preferred) return 1;
    return a.priority - b.priority;
  });
}

export function skipReason(c: ProviderCandidate, input: SelectionInput): SkipReason | null {
  if (input.exclude.includes(c.id)) return 'excluded';
  if (!c.enabled) return 'disabled';
  if (!c.configured) return 'not_configured';
  if (!c.supportedByClient) return 'unsupported_client';
  if (c.unavailableUntil && c.unavailableUntil.getTime() > input.now.getTime()) return 'temporarily_unavailable';
  if (c.budget === 'exhausted') return 'budget_exhausted';
  if (c.budget === 'threshold') return 'budget_threshold';
  if (c.isPaid && input.globalThresholdReached) return 'budget_threshold';
  if (c.isPaid && input.paidCallsLimitReached) return 'operational_limit';
  return null;
}

export function selectProvider(input: SelectionInput): Selection {
  const ordered = orderCandidates(input.candidates, input.preferred);
  const pool = input.autoFallback ? ordered : ordered.filter((c) => c.id === input.preferred);
  const skipped: Selection['skipped'] = [];
  for (const candidate of pool) {
    const reason = skipReason(candidate, input);
    if (!reason) return { providerId: candidate.id, skipped };
    skipped.push({ providerId: candidate.id, reason });
  }
  return { providerId: null, skipped };
}

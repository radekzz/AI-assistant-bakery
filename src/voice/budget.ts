/**
 * Voice Budget Controller: deterministic budget rules for voice calls, no LLM. All amounts are integer micro-USD.
 *
 * - committed(line): spent + reserved micros of a BudgetLine.
 * - evaluateBudget(line, estimateMicros, thresholdPercent): 'exhausted' when the estimated call would not fit
 *   (or the limit is 0), 'threshold' when committed spending reached thresholdPercent (a setting, 80 % by default), else 'ok'.
 * - usagePercent(line): committed spending as % of the limit (100 when the limit is 0).
 * - providerBudgetStatus(provider, global, thresholdPercent): worst status of the provider's own and the global
 *   daily/monthly budgets, plus the reason key.
 * - settleCost({ measuredMicros, clientReportedMicros, durationEstimateMicros, reservedMicros }): final cost of a call and its source.
 * - callReservationMicros(estimatedPerMinuteMicros, maxCallSeconds): budget reserved for one call (per-minute estimate x max call length).
 *
 * Notes: "committed" = settled cost of finished calls + budget still reserved by active calls; a new call is admitted
 * only if its conservative estimate still fits into every budget. Unknown usage is never treated as zero: without
 * measured usage the conservative estimate is charged, and client-reported numbers (untrusted alone) are never
 * charged below the duration-based estimate.
 */

export type BudgetStatus = 'ok' | 'threshold' | 'exhausted';

export interface BudgetLine {
  limitMicros: number;
  spentMicros: number;
  reservedMicros: number;
}

export function committed(line: BudgetLine): number {
  return line.spentMicros + line.reservedMicros;
}

export function evaluateBudget(line: BudgetLine, estimateMicros: number, thresholdPercent: number): BudgetStatus {
  const used = committed(line);
  if (line.limitMicros <= 0 || used + estimateMicros > line.limitMicros) return 'exhausted';
  if (used * 100 >= line.limitMicros * thresholdPercent) return 'threshold';
  return 'ok';
}

export function usagePercent(line: BudgetLine): number {
  if (line.limitMicros <= 0) return 100;
  return Math.min(100, Math.floor((committed(line) * 100) / line.limitMicros));
}

export interface ProviderBudget {
  daily: BudgetLine;
  monthly: BudgetLine;
  estimateMicros: number;
}

export interface GlobalBudget {
  daily: BudgetLine;
  monthly: BudgetLine;
}

export function providerBudgetStatus(provider: ProviderBudget, global: GlobalBudget, thresholdPercent: number): { status: BudgetStatus; reason: string | null } {
  const checks: [string, BudgetStatus][] = [
    ['global_daily', evaluateBudget(global.daily, provider.estimateMicros, thresholdPercent)],
    ['global_monthly', evaluateBudget(global.monthly, provider.estimateMicros, thresholdPercent)],
    ['provider_daily', evaluateBudget(provider.daily, provider.estimateMicros, thresholdPercent)],
    ['provider_monthly', evaluateBudget(provider.monthly, provider.estimateMicros, thresholdPercent)],
  ];
  const exhausted = checks.find(([, s]) => s === 'exhausted');
  if (exhausted) return { status: 'exhausted', reason: exhausted[0] };
  const threshold = checks.find(([, s]) => s === 'threshold');
  if (threshold) return { status: 'threshold', reason: threshold[0] };
  return { status: 'ok', reason: null };
}

export function settleCost(input: { measuredMicros: number | null; clientReportedMicros: number | null; durationEstimateMicros: number | null; reservedMicros: number }): {
  costMicros: number;
  source: 'server' | 'client_reported' | 'estimated';
} {
  if (input.measuredMicros !== null) return { costMicros: input.measuredMicros, source: 'server' };
  if (input.clientReportedMicros !== null && input.durationEstimateMicros !== null) {
    return input.clientReportedMicros >= input.durationEstimateMicros
      ? { costMicros: input.clientReportedMicros, source: 'client_reported' }
      : { costMicros: input.durationEstimateMicros, source: 'estimated' };
  }
  if (input.durationEstimateMicros !== null) return { costMicros: input.durationEstimateMicros, source: 'estimated' };
  return { costMicros: input.reservedMicros, source: 'estimated' };
}

export function callReservationMicros(estimatedPerMinuteMicros: number, maxCallSeconds: number): number {
  return Math.ceil((estimatedPerMinuteMicros * maxCallSeconds) / 60);
}

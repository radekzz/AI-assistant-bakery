/**
 * Unit tests of voice budget and pricing (amounts in integer micro-USD): call reservation for the
 * whole maximum call length, rounded up so a call never reserves less than its estimate; budget
 * evaluation (fallback threshold at 80 % incl. reserved budget, exhausted when the call would not
 * fit, worst of global and provider budgets, usage percent); usage settlement (server-measured cost
 * preferred, never below the duration estimate for client-reported usage, unknown usage charged as
 * the reservation, not zero); pricing that rounds up, prices unknown models conservatively and
 * parses USD without floating point.
 */
import { describe, expect, it } from 'vitest';
import { callReservationMicros, evaluateBudget, providerBudgetStatus, settleCost, usagePercent } from '@/voice/budget';
import { realtimeCost, speechCost, textCost, tokensCost, transcriptionCost } from '@/voice/pricing';
import { parseUsdToMicros, microsToUsdString } from '@/lib/money';

const line = (limit: number, spent: number, reserved = 0) => ({ limitMicros: limit, spentMicros: spent, reservedMicros: reserved });

describe('call reservation', () => {
  it('reserves the per-minute estimate for the whole maximum call length', () => {
    expect(callReservationMicros(17_000, 300)).toBe(85_000);
    expect(callReservationMicros(84_000, 180)).toBe(252_000);
    expect(callReservationMicros(10_001, 30)).toBe(5_001);
  });
});

describe('budget evaluation', () => {
  it('is ok below the threshold', () => {
    expect(evaluateBudget(line(1_000_000, 100_000), 50_000, 80)).toBe('ok');
  });

  it('reaches the fallback threshold at 80 % including reserved budget', () => {
    expect(evaluateBudget(line(1_000_000, 600_000, 200_000), 50_000, 80)).toBe('threshold');
  });

  it('is exhausted when the estimated call would not fit', () => {
    expect(evaluateBudget(line(1_000_000, 900_000), 150_000, 80)).toBe('exhausted');
    expect(evaluateBudget(line(0, 0), 1, 80)).toBe('exhausted');
  });

  it('takes the worst of global and provider budgets', () => {
    const provider = { daily: line(500_000, 0), monthly: line(2_000_000, 0), estimateMicros: 80_000 };
    expect(providerBudgetStatus(provider, { daily: line(1_000_000, 950_000), monthly: line(5_000_000, 0) }, 80)).toEqual({
      status: 'exhausted',
      reason: 'global_daily',
    });
    expect(providerBudgetStatus({ ...provider, monthly: line(2_000_000, 1_700_000) }, { daily: line(1_000_000, 0), monthly: line(5_000_000, 0) }, 80)).toEqual({
      status: 'threshold',
      reason: 'provider_monthly',
    });
  });

  it('reports usage percent', () => {
    expect(usagePercent(line(1_000_000, 250_000, 250_000))).toBe(50);
  });
});

describe('usage accounting', () => {
  it('prefers server-measured cost', () => {
    expect(settleCost({ measuredMicros: 1234, clientReportedMicros: null, durationEstimateMicros: null, reservedMicros: 50_000 })).toEqual({ costMicros: 1234, source: 'server' });
  });

  it('never charges less than the duration estimate for client-reported usage', () => {
    expect(settleCost({ measuredMicros: null, clientReportedMicros: 10, durationEstimateMicros: 5000, reservedMicros: 250_000 })).toEqual({
      costMicros: 5000,
      source: 'estimated',
    });
    expect(settleCost({ measuredMicros: null, clientReportedMicros: 9000, durationEstimateMicros: 5000, reservedMicros: 250_000 })).toEqual({
      costMicros: 9000,
      source: 'client_reported',
    });
  });

  it('charges the reservation when nothing is known (unknown usage is not zero)', () => {
    expect(settleCost({ measuredMicros: null, clientReportedMicros: null, durationEstimateMicros: null, reservedMicros: 250_000 })).toEqual({
      costMicros: 250_000,
      source: 'estimated',
    });
  });
});

describe('pricing', () => {
  it('computes integer micro-USD costs', () => {
    expect(tokensCost(1_000_000, 300_000)).toBe(300_000);
    expect(tokensCost(1, 300_000)).toBe(1);
    expect(textCost('gemini-3.5-flash-lite', { inputTokens: 10_000, cachedTokens: 0, outputTokens: 1000 })).toBe(3000 + 2500);
    expect(transcriptionCost('gpt-transcribe', 60)).toBe(4500);
    expect(speechCost('gpt-4o-mini-tts', 800)).toBe(15_000);
    expect(Number.isInteger(realtimeCost('gpt-realtime-2.1-mini', { inputTextTokens: 333, outputTextTokens: 77, inputAudioTokens: 1234, outputAudioTokens: 999, cachedTokens: 100 }))).toBe(true);
  });

  it('prices unknown models conservatively instead of as free', () => {
    expect(textCost('unknown-model', { inputTokens: 1000, cachedTokens: 0, outputTokens: 0 })).toBeGreaterThan(0);
  });

  it('parses USD amounts without floating point', () => {
    expect(parseUsdToMicros('1')).toBe(1_000_000);
    expect(parseUsdToMicros('0.25')).toBe(250_000);
    expect(parseUsdToMicros('0,000001')).toBe(1);
    expect(parseUsdToMicros('abc')).toBeNull();
    expect(microsToUsdString(1_250_000)).toBe('1.25');
  });
});

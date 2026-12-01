/**
 * Unit tests of the voice provider router: preferred provider first, fallback by priority with
 * reasons, skipping providers excluded after init failure or temporarily unavailable (and recovery
 * after expiry), only free providers above the global budget threshold, only the preferred provider
 * without automatic fallback, null (online reservation) when nothing is available, and client
 * capability detection per provider.
 */
import { describe, expect, it } from 'vitest';
import { selectProvider, type ProviderCandidate, type SelectionInput } from '@/voice/router';
import { isSupportedByClient } from '@/voice/types';

const candidate = (id: ProviderCandidate['id'], priority: number, patch: Partial<ProviderCandidate> = {}): ProviderCandidate => ({
  id,
  priority,
  enabled: true,
  configured: true,
  supportedByClient: true,
  unavailableUntil: null,
  budget: 'ok',
  isPaid: id !== 'browser-gemini',
  ...patch,
});

const base = (patch: Partial<SelectionInput> = {}): SelectionInput => ({
  candidates: [candidate('openai-realtime', 1), candidate('openai-pipeline', 2), candidate('browser-gemini', 3)],
  preferred: 'openai-realtime',
  autoFallback: true,
  exclude: [],
  now: new Date('2026-12-01T10:00:00Z'),
  paidCallsLimitReached: false,
  globalThresholdReached: false,
  ...patch,
});

describe('voice provider router', () => {
  it('picks the preferred provider first', () => {
    expect(selectProvider(base({ preferred: 'browser-gemini' })).providerId).toBe('browser-gemini');
  });

  it('falls back by priority with reasons', () => {
    const result = selectProvider(
      base({ candidates: [candidate('openai-realtime', 1, { configured: false }), candidate('openai-pipeline', 2, { budget: 'exhausted' }), candidate('browser-gemini', 3)] }),
    );
    expect(result.providerId).toBe('browser-gemini');
    expect(result.skipped).toEqual([
      { providerId: 'openai-realtime', reason: 'not_configured' },
      { providerId: 'openai-pipeline', reason: 'budget_exhausted' },
    ]);
  });

  it('skips providers excluded after an initialization failure and temporarily unavailable ones', () => {
    const result = selectProvider(
      base({ exclude: ['openai-realtime'], candidates: [candidate('openai-realtime', 1), candidate('openai-pipeline', 2, { unavailableUntil: new Date('2026-12-01T10:05:00Z') }), candidate('browser-gemini', 3)] }),
    );
    expect(result.providerId).toBe('browser-gemini');
  });

  it('recovers a provider once its unavailability expired', () => {
    const result = selectProvider(base({ candidates: [candidate('openai-realtime', 1, { unavailableUntil: new Date('2026-12-01T09:59:00Z') })] }));
    expect(result.providerId).toBe('openai-realtime');
  });

  it('automatic budget fallback: above the global threshold only free providers remain', () => {
    expect(selectProvider(base({ globalThresholdReached: true })).providerId).toBe('browser-gemini');
    expect(selectProvider(base({ paidCallsLimitReached: true })).providerId).toBe('browser-gemini');
  });

  it('without automatic fallback only the preferred provider is tried', () => {
    const result = selectProvider(base({ autoFallback: false, candidates: [candidate('openai-realtime', 1, { budget: 'threshold' }), candidate('browser-gemini', 2)] }));
    expect(result.providerId).toBeNull();
  });

  it('returns null (online reservation) when nothing is available', () => {
    expect(selectProvider(base({ candidates: [candidate('browser-gemini', 1, { supportedByClient: false })], preferred: 'browser-gemini' })).providerId).toBeNull();
  });

  it('detects client support per provider', () => {
    const caps = { microphone: true, speechRecognition: false, speechSynthesis: true, mediaRecorder: true, webrtc: true };
    expect(isSupportedByClient('browser-gemini', caps)).toBe(false);
    expect(isSupportedByClient('openai-pipeline', caps)).toBe(true);
    expect(isSupportedByClient('openai-realtime', { ...caps, webrtc: false })).toBe(false);
  });
});

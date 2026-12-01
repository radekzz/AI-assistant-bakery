/**
 * Server-side voice provider configuration.
 *
 * - providerConfig(id): { configured, model, isPaid } from env; a missing API key only disables that provider.
 *
 * Notes: browser-gemini is not paid: speech runs in the browser and only the text model is billed (often within the free tier).
 */
import 'server-only';
import { env } from '@/lib/env';
import type { VoiceProviderId } from '../types';

export function providerConfig(id: VoiceProviderId): { configured: boolean; model: string; isPaid: boolean } {
  const e = env();
  switch (id) {
    case 'browser-gemini':
      return { configured: Boolean(e.GEMINI_API_KEY), model: e.GEMINI_MODEL, isPaid: false };
    case 'openai-pipeline':
      return { configured: Boolean(e.OPENAI_API_KEY), model: e.OPENAI_TEXT_MODEL, isPaid: true };
    case 'openai-realtime':
      return { configured: Boolean(e.OPENAI_API_KEY), model: e.OPENAI_REALTIME_MODEL, isPaid: true };
  }
}

/**
 * Premium provider (openai-realtime) using the WebRTC "unified interface".
 *
 * - createRealtimeCall(offerSdp, instructions, locale = 'cs'): forwards the browser's SDP offer together with the
 *   session config (instructions, tools described in the locale, voice, semantic VAD) and returns the answer SDP and
 *   the call id.
 * - hangupRealtimeCall(callId): ends a call server-side; never throws (best effort, the session is settled anyway).
 *
 * Notes: no API key or ephemeral credential ever reaches the browser, and the server learns the call id, so it can
 * hang the call up itself when the maximum duration or budget is reached (the client timer is only a convenience).
 * Without a call id the server could not enforce the duration limit, so the call is refused.
 */
import 'server-only';
import { defaultLocale, type Locale } from '@/i18n/config';
import { env } from '@/lib/env';
import { AppError } from '@/lib/errors';
import { log } from '@/lib/log';
import { MAX_OUTPUT_TOKENS } from '@/agents/receptionist/guardrails';
import { toolDefinitions } from '@/agents/receptionist/tools';

export async function createRealtimeCall(offerSdp: string, instructions: string, locale: Locale = defaultLocale): Promise<{ answerSdp: string; callId: string }> {
  const { OPENAI_API_KEY, OPENAI_REALTIME_MODEL, OPENAI_REALTIME_VOICE } = env();
  if (!OPENAI_API_KEY) throw new AppError('NO_PROVIDER_AVAILABLE');

  const session = {
    type: 'realtime',
    model: OPENAI_REALTIME_MODEL,
    instructions,
    tools: toolDefinitions(locale).map((t) => ({ type: 'function', name: t.name, description: t.description, parameters: t.parameters })),
    tool_choice: 'auto',
    max_output_tokens: MAX_OUTPUT_TOKENS,
    audio: {
      input: { turn_detection: { type: 'semantic_vad' } },
      output: { voice: OPENAI_REALTIME_VOICE },
    },
  };

  const form = new FormData();
  form.set('sdp', offerSdp);
  form.set('session', JSON.stringify(session));

  const response = await fetch('https://api.openai.com/v1/realtime/calls', {
    method: 'POST',
    headers: { authorization: `Bearer ${OPENAI_API_KEY}` },
    body: form,
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new AppError('PROVIDER_ERROR', undefined, { status: response.status, detail: (await response.text()).slice(0, 300) });

  const location = response.headers.get('location') ?? '';
  const callId = location.split('/').filter(Boolean).pop() ?? '';
  if (!callId) {
    throw new AppError('PROVIDER_ERROR', 'Realtime call id missing');
  }
  return { answerSdp: await response.text(), callId };
}

export async function hangupRealtimeCall(callId: string): Promise<void> {
  const key = env().OPENAI_API_KEY;
  if (!key) return;
  try {
    const response = await fetch(`https://api.openai.com/v1/realtime/calls/${encodeURIComponent(callId)}/hangup`, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok && response.status !== 404) log('warn', 'realtime_hangup_failed', { status: response.status });
  } catch (error) {
    log('warn', 'realtime_hangup_failed', { error: String(error) });
  }
}

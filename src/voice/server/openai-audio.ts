/**
 * OpenAI Speech-to-Text and Text-to-Speech for the Standard (openai-pipeline) provider.
 *
 * - MAX_AUDIO_BYTES: maximum accepted size of one recorded utterance.
 * - transcribe(audio, locale = 'cs'): transcription with the call's language as hint; returns text and billed seconds
 *   (null when not reported). gpt-transcribe takes a list of expected languages, older models a single `language`.
 * - synthesize(text, locale = 'cs'): MP3 speech for the text (truncated to 1500 characters), style instructions in the
 *   locale.
 * - estimateAudioSeconds(bytes): conservative duration estimate when the API does not report it; assumes 16 kbit/s
 *   Opus, which over-estimates typical browser recordings (24-48 kbit/s are fewer seconds per byte).
 */
import 'server-only';
import { env } from '@/lib/env';
import { defaultLocale, type Locale } from '@/i18n/config';
import { textFor } from '@/i18n/server-text';
import { AppError } from '@/lib/errors';

const TIMEOUT_MS = 20_000;
export const MAX_AUDIO_BYTES = 2_000_000;

export async function transcribe(audio: Blob, locale: Locale = defaultLocale): Promise<{ text: string; seconds: number | null }> {
  const { OPENAI_API_KEY, OPENAI_STT_MODEL } = env();
  if (!OPENAI_API_KEY) throw new AppError('NO_PROVIDER_AVAILABLE');
  const form = new FormData();
  form.append('file', audio, audio instanceof File && /^[\w.-]+$/.test(audio.name) ? audio.name : 'utterance.webm');
  form.append('model', OPENAI_STT_MODEL);
  if (OPENAI_STT_MODEL === 'gpt-transcribe') form.append('languages[]', locale);
  else form.append('language', locale);
  form.append('response_format', 'json');

  const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { authorization: `Bearer ${OPENAI_API_KEY}` },
    body: form,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new AppError('PROVIDER_ERROR', undefined, { status: response.status, detail: (await response.text()).slice(0, 300) });
  const data = (await response.json()) as { text?: string; usage?: { type?: string; seconds?: number } };
  return { text: data.text?.trim() ?? '', seconds: data.usage?.type === 'duration' && typeof data.usage.seconds === 'number' ? Math.ceil(data.usage.seconds) : null };
}

export async function synthesize(text: string, locale: Locale = defaultLocale): Promise<ArrayBuffer> {
  const { OPENAI_API_KEY, OPENAI_TTS_MODEL, OPENAI_TTS_VOICE } = env();
  if (!OPENAI_API_KEY) throw new AppError('NO_PROVIDER_AVAILABLE');
  const response = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: { authorization: `Bearer ${OPENAI_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: OPENAI_TTS_MODEL,
      voice: OPENAI_TTS_VOICE,
      input: text.slice(0, 1500),
      instructions: textFor('voice.ttsStyle', locale),
      response_format: 'mp3',
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new AppError('PROVIDER_ERROR', undefined, { status: response.status, detail: (await response.text()).slice(0, 300) });
  return response.arrayBuffer();
}

export function estimateAudioSeconds(bytes: number): number {
  return Math.max(1, Math.ceil(bytes / 2000));
}

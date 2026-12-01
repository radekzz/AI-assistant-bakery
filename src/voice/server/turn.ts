/**
 * Server-side conversation turns of the text-based voice providers.
 *
 * - buildInstructions(now, locale = 'cs'): receptionist instructions in the locale with the bakery name, timezone and
 *   the greeting of that language (greeting / greetingEn).
 * - textTurn(sessionId, clientKey, { text, history }): Economy (browser-gemini): the browser recognized the speech,
 *   the server runs the agent with Gemini.
 * - greetingTurn(sessionId, clientKey): Standard (openai-pipeline): the greeting is spoken with the same OpenAI voice
 *   as the rest of the call.
 * - audioTurn(sessionId, clientKey, audio, history): Standard: audio -> OpenAI STT -> agent (OpenAI text model) -> OpenAI TTS.
 *
 * Notes: each turn holds the session's turn lease (one turn per call at a time, bound to the owning visitor) and runs
 * in the session's locale (instructions, tools, STT language hint, TTS, spelled codes and phone numbers).
 * Phone numbers and codes are spelled for TTS so the caller can verify them. Every turn's cost is recorded; once the
 * call's reserved budget is used up the server appends a goodbye and ends the call (hard server-side stop).
 */
import 'server-only';
import { defaultLocale, type Locale } from '@/i18n/config';
import { textFor, tx } from '@/i18n/server-text';
import { AppError } from '@/lib/errors';
import { receptionistInstructions } from '@/agents/receptionist/instructions';
import { sanitizeHistory, sanitizeUserText } from '@/agents/receptionist/guardrails';
import { getBakerySettings } from '@/modules/settings/repository';
import { speechCost, textCost, transcriptionCost } from '../pricing';
import { toSpokenText } from '../speech-text';
import type { TurnResponse } from '../types';
import { runAgentTurn } from './agent-turn';
import { geminiLlm, openAiLlm } from './llm';
import { estimateAudioSeconds, MAX_AUDIO_BYTES, synthesize, transcribe } from './openai-audio';
import { acquireTurnLease, recordTurnUsage, releaseTurnLease, requireActiveSession, type ActiveSession } from './sessions';
import { getVoiceSettings } from './settings';
import { env } from '@/lib/env';

export async function buildInstructions(now: Date, locale: Locale = defaultLocale): Promise<string> {
  const [bakery, voice] = await Promise.all([getBakerySettings(), getVoiceSettings()]);
  return receptionistInstructions({ bakeryName: bakery.name, timezone: bakery.timezone, now, greeting: greetingFor(voice, locale), locale });
}

function greetingFor(voice: { greeting: string; greetingEn: string }, locale: Locale): string {
  return locale === 'en' ? voice.greetingEn : voice.greeting;
}

export async function textTurn(sessionId: string, clientKey: string, body: { text: unknown; history: unknown }): Promise<TurnResponse> {
  return withLease(sessionId, clientKey, () => textTurnInner(sessionId, clientKey, body));
}

async function textTurnInner(sessionId: string, clientKey: string, body: { text: unknown; history: unknown }): Promise<TurnResponse> {
  const now = new Date();
  const session = await requireActiveSession(sessionId, clientKey, now);
  if (session.providerId !== 'browser-gemini') throw new AppError('VALIDATION_ERROR');
  const userText = typeof body.text === 'string' ? sanitizeUserText(body.text) : '';
  if (!userText) throw new AppError('VALIDATION_ERROR');
  return agentReply(session, userText, sanitizeHistory(body.history), now, {});
}

export async function greetingTurn(sessionId: string, clientKey: string): Promise<TurnResponse> {
  return withLease(sessionId, clientKey, () => greetingTurnInner(sessionId, clientKey));
}

async function greetingTurnInner(sessionId: string, clientKey: string): Promise<TurnResponse> {
  const session = await requireActiveSession(sessionId, clientKey);
  if (session.providerId !== 'openai-pipeline') throw new AppError('VALIDATION_ERROR');
  const greeting = greetingFor(await getVoiceSettings(), session.locale);
  const spokenGreeting = toSpokenText(greeting, [], session.locale);
  const audio = Buffer.from(await synthesize(spokenGreeting, session.locale)).toString('base64');
  await recordTurnUsage(session.id, { speechCharacters: spokenGreeting.length, costMicros: speechCost(env().OPENAI_TTS_MODEL, spokenGreeting.length) });
  return { reply: greeting, audio, endCall: false };
}

export async function audioTurn(sessionId: string, clientKey: string, audio: Blob, history: unknown): Promise<TurnResponse> {
  return withLease(sessionId, clientKey, () => audioTurnInner(sessionId, clientKey, audio, history));
}

async function audioTurnInner(sessionId: string, clientKey: string, audio: Blob, history: unknown): Promise<TurnResponse> {
  const now = new Date();
  const session = await requireActiveSession(sessionId, clientKey, now);
  if (session.providerId !== 'openai-pipeline') throw new AppError('VALIDATION_ERROR');
  if (audio.size === 0 || audio.size > MAX_AUDIO_BYTES) throw new AppError('VALIDATION_ERROR', tx('voice.recordingInvalid'));

  const transcript = await transcribe(audio, session.locale);
  const seconds = transcript.seconds ?? estimateAudioSeconds(audio.size);
  const sttCost = transcriptionCost(env().OPENAI_STT_MODEL, seconds);
  const userText = sanitizeUserText(transcript.text);
  if (!userText) {
    await recordTurnUsage(session.id, { transcriptionSeconds: seconds, costMicros: sttCost });
    return { reply: '', transcript: '', endCall: false };
  }

  const response = await agentReply(session, userText, sanitizeHistory(history), now, { transcriptionSeconds: seconds, extraCostMicros: sttCost, speak: true });
  return { ...response, transcript: userText };
}

async function withLease(sessionId: string, clientKey: string, fn: () => Promise<TurnResponse>): Promise<TurnResponse> {
  await acquireTurnLease(sessionId, clientKey);
  try {
    return await fn();
  } finally {
    await releaseTurnLease(sessionId);
  }
}

async function agentReply(
  session: ActiveSession,
  userText: string,
  history: ReturnType<typeof sanitizeHistory>,
  now: Date,
  options: { transcriptionSeconds?: number; extraCostMicros?: number; speak?: boolean },
): Promise<TurnResponse> {
  const llm = session.providerId === 'browser-gemini' ? geminiLlm() : openAiLlm();
  const result = await runAgentTurn({
    llm,
    instructions: await buildInstructions(now, session.locale),
    history,
    userText,
    ctx: { sessionId: session.id, now, locale: session.locale },
  });

  let audio: string | undefined;
  let speechCharacters: number | undefined;
  if (options.speak && result.reply) {
    const spoken = toSpokenText(result.reply, result.notice ? [result.notice.code] : [], session.locale);
    audio = Buffer.from(await synthesize(spoken, session.locale)).toString('base64');
    speechCharacters = spoken.length;
  }

  const costMicros =
    textCost(llm.model, result.usage) + (options.extraCostMicros ?? 0) + (speechCharacters ? speechCost(env().OPENAI_TTS_MODEL, speechCharacters) : 0);
  const { withinBudget } = await recordTurnUsage(
    session.id,
    {
      inputTextTokens: result.usage.inputTokens,
      outputTextTokens: result.usage.outputTokens,
      cachedTokens: result.usage.cachedTokens,
      transcriptionSeconds: options.transcriptionSeconds,
      speechCharacters,
      costMicros,
    },
    result.outcome,
  );

  if (!withinBudget && !result.endCall) {
    return { reply: `${result.reply} ${textFor('voice.budgetEndReply', session.locale)}`.trim(), audio, endCall: true, notice: result.notice };
  }
  return { reply: result.reply, audio, endCall: result.endCall, notice: result.notice };
}

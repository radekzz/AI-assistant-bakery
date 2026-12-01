/**
 * Model price list for the voice providers, kept separate from budget logic.
 * Units: micro-USD per 1M tokens (e.g. $0.30 / 1M tokens = 300_000) or micro-USD per minute.
 * Source: official OpenAI and Google pricing pages, verified 2026-11-29. Update prices here only.
 *
 * - modelPrices: price per model id (text, realtime, transcription or speech).
 * - priceOf(model, kind): price entry of the given kind, or null.
 * - tokensCost(tokens, perMTok): ceil(tokens * rate / 1e6) in integers.
 * - textCost(model, usage): text LLM cost from input/cached/output tokens.
 * - transcriptionCost(model, seconds): STT cost by audio duration.
 * - speechCost(model, characters): TTS cost estimated from spoken length (the speech endpoint returns audio only).
 * - realtimeCost(model, usage): realtime cost from text/audio/cached token usage.
 * - realtimeDurationEstimate(model, seconds): conservative duration-based realtime estimate, used when token usage
 *   is missing or not trusted.
 *
 * Notes: unknown models are priced at deliberately high fallback rates, never as free. In realtimeCost cached
 * tokens are attributed to audio input first (cheaper cached audio rate) as an approximation.
 */

export interface TextModelPrice {
  kind: 'text';
  inputPerMTok: number;
  cachedInputPerMTok: number;
  outputPerMTok: number;
}

export interface RealtimeModelPrice {
  kind: 'realtime';
  textInputPerMTok: number;
  textCachedPerMTok: number;
  textOutputPerMTok: number;
  audioInputPerMTok: number;
  audioCachedPerMTok: number;
  audioOutputPerMTok: number;
  estimatedPerMinute: number;
}

export interface TranscriptionPrice {
  kind: 'transcription';
  perMinute: number;
}

export interface SpeechPrice {
  kind: 'speech';
  estimatedPerMinute: number;
  charactersPerMinute: number;
}

export type ModelPrice = TextModelPrice | RealtimeModelPrice | TranscriptionPrice | SpeechPrice;

export const modelPrices: Record<string, ModelPrice> = {
  'gemini-3.5-flash-lite': { kind: 'text', inputPerMTok: 300_000, cachedInputPerMTok: 30_000, outputPerMTok: 2_500_000 },
  'gemini-3.1-flash-lite': { kind: 'text', inputPerMTok: 250_000, cachedInputPerMTok: 25_000, outputPerMTok: 1_500_000 },
  'gpt-6-luna': { kind: 'text', inputPerMTok: 100_000, cachedInputPerMTok: 10_000, outputPerMTok: 500_000 },
  'gpt-5-mini': { kind: 'text', inputPerMTok: 250_000, cachedInputPerMTok: 25_000, outputPerMTok: 2_000_000 },
  'gpt-transcribe': { kind: 'transcription', perMinute: 4_500 },
  'gpt-4o-mini-tts': { kind: 'speech', estimatedPerMinute: 15_000, charactersPerMinute: 800 },
  'gpt-realtime-2.1-mini': {
    kind: 'realtime',
    textInputPerMTok: 600_000,
    textCachedPerMTok: 60_000,
    textOutputPerMTok: 2_400_000,
    audioInputPerMTok: 10_000_000,
    audioCachedPerMTok: 300_000,
    audioOutputPerMTok: 20_000_000,
    estimatedPerMinute: 80_000,
  },
};

const UNKNOWN_TEXT_PRICE: TextModelPrice = { kind: 'text', inputPerMTok: 5_000_000, cachedInputPerMTok: 5_000_000, outputPerMTok: 20_000_000 };

export function priceOf<K extends ModelPrice['kind']>(model: string, kind: K): Extract<ModelPrice, { kind: K }> | null {
  const price = modelPrices[model];
  return price && price.kind === kind ? (price as Extract<ModelPrice, { kind: K }>) : null;
}

export function tokensCost(tokens: number, perMTok: number): number {
  if (tokens <= 0) return 0;
  return Math.ceil((tokens * perMTok) / 1_000_000);
}

export function textCost(model: string, usage: { inputTokens: number; cachedTokens: number; outputTokens: number }): number {
  const price = priceOf(model, 'text') ?? UNKNOWN_TEXT_PRICE;
  const uncached = Math.max(usage.inputTokens - usage.cachedTokens, 0);
  return tokensCost(uncached, price.inputPerMTok) + tokensCost(usage.cachedTokens, price.cachedInputPerMTok) + tokensCost(usage.outputTokens, price.outputPerMTok);
}

export function transcriptionCost(model: string, seconds: number): number {
  const price = priceOf(model, 'transcription') ?? { perMinute: 10_000 };
  return Math.ceil((seconds * price.perMinute) / 60);
}

export function speechCost(model: string, characters: number): number {
  const price = priceOf(model, 'speech') ?? { estimatedPerMinute: 30_000, charactersPerMinute: 800 };
  return Math.ceil((characters * price.estimatedPerMinute) / price.charactersPerMinute);
}

export function realtimeCost(
  model: string,
  usage: { inputTextTokens: number; outputTextTokens: number; inputAudioTokens: number; outputAudioTokens: number; cachedTokens: number },
): number {
  const price = priceOf(model, 'realtime');
  if (!price) return realtimeDurationEstimate(model, 900);
  const cachedAudio = Math.min(usage.cachedTokens, usage.inputAudioTokens);
  const cachedText = Math.min(usage.cachedTokens - cachedAudio, usage.inputTextTokens);
  return (
    tokensCost(usage.inputAudioTokens - cachedAudio, price.audioInputPerMTok) +
    tokensCost(cachedAudio, price.audioCachedPerMTok) +
    tokensCost(usage.inputTextTokens - cachedText, price.textInputPerMTok) +
    tokensCost(cachedText, price.textCachedPerMTok) +
    tokensCost(usage.outputAudioTokens, price.audioOutputPerMTok) +
    tokensCost(usage.outputTextTokens, price.textOutputPerMTok)
  );
}

export function realtimeDurationEstimate(model: string, seconds: number): number {
  const perMinute = priceOf(model, 'realtime')?.estimatedPerMinute ?? 200_000;
  return Math.ceil((seconds * perMinute) / 60);
}

/**
 * Picks the best-sounding speech synthesis voice for the call language.
 *
 * - VoiceLike: subset of SpeechSynthesisVoice used for ranking (keeps the function testable outside a browser).
 * - pickVoice(voices, locale): best voice of the locale's language ('cs' -> Czech, 'en' -> English) by score
 *   (premium, enhanced, natural/neural, online/Google preferred; for English en-US before en-GB before other
 *   English variants), or undefined to use the browser default.
 * - pickCzechVoice(voices): pickVoice(voices, 'cs').
 *
 * Notes: macOS ships joke voices (Eddy, Grandpa, ...) for every language; they are never picked. "natural"/"neural"
 * match Edge neural voices (e.g. "Microsoft Vlasta Online (Natural)") and "online"/"google" Google network voices.
 */
import type { Locale } from '@/i18n/config';

export interface VoiceLike {
  name: string;
  lang: string;
  voiceURI: string;
}

const NOVELTY = /\b(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley|albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|junior|ralph|fred|kathy)\b/i;

const PREFERRED_NAMES: Record<Locale, string[]> = {
  cs: ['zuzana', 'vlasta', 'antonin', 'antonín'],
  en: ['samantha', 'ava', 'aria', 'jenny', 'serena', 'daniel', 'google us english'],
};

const LANGUAGE_RANK: Record<Locale, Record<string, number>> = {
  cs: { 'cs-cz': 1 },
  en: { 'en-us': 3, 'en-gb': 2 },
};

function score(voice: VoiceLike, locale: Locale): number {
  const id = `${voice.name} ${voice.voiceURI}`.toLowerCase();
  if (NOVELTY.test(id)) return -100;
  let s = 0;
  if (id.includes('premium')) s += 40;
  if (id.includes('enhanced') || id.includes('vylepšen')) s += 30;
  if (id.includes('natural') || id.includes('neural')) s += 35;
  if (id.includes('online') || id.includes('google')) s += 10;
  if (PREFERRED_NAMES[locale].some((name) => id.includes(name))) s += 5;
  s += LANGUAGE_RANK[locale][voice.lang.toLowerCase().replace('_', '-')] ?? 0;
  return s;
}

export function pickVoice<V extends VoiceLike>(voices: readonly V[], locale: Locale): V | undefined {
  const matching = voices.filter((v) => v.lang.toLowerCase().startsWith(locale) && score(v, locale) > -100);
  return [...matching].sort((a, b) => score(b, locale) - score(a, locale))[0];
}

export function pickCzechVoice<V extends VoiceLike>(voices: readonly V[]): V | undefined {
  return pickVoice(voices, 'cs');
}

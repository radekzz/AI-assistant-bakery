/**
 * Picks the best-sounding Czech speech synthesis voice.
 *
 * - VoiceLike: subset of SpeechSynthesisVoice used for ranking (keeps the function testable outside a browser).
 * - pickCzechVoice(voices): best Czech voice by score (premium, enhanced, natural/neural, online/Google preferred),
 *   or undefined to use the browser default.
 *
 * Notes: macOS ships joke voices (Eddy, Grandpa, ...) for Czech too; they are never picked. "natural"/"neural"
 * match Edge neural voices (e.g. "Microsoft Vlasta Online (Natural)") and "online"/"google" Google network voices.
 */

export interface VoiceLike {
  name: string;
  lang: string;
  voiceURI: string;
}

const NOVELTY = /\b(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley|albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|junior|ralph|fred|kathy)\b/i;

function score(voice: VoiceLike): number {
  const id = `${voice.name} ${voice.voiceURI}`.toLowerCase();
  if (NOVELTY.test(id)) return -100;
  let s = 0;
  if (id.includes('premium')) s += 40;
  if (id.includes('enhanced') || id.includes('vylepšen')) s += 30;
  if (id.includes('natural') || id.includes('neural')) s += 35;
  if (id.includes('online') || id.includes('google')) s += 10;
  if (id.includes('zuzana') || id.includes('vlasta') || id.includes('antonin') || id.includes('antonín')) s += 5;
  if (voice.lang.toLowerCase().replace('_', '-') === 'cs-cz') s += 1;
  return s;
}

export function pickCzechVoice<V extends VoiceLike>(voices: readonly V[]): V | undefined {
  const czech = voices.filter((v) => v.lang.toLowerCase().startsWith('cs') && score(v) > -100);
  return [...czech].sort((a, b) => score(b) - score(a))[0];
}

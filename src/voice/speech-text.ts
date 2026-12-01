/**
 * Turns a written reply into the form that is read aloud, so callers can verify phone numbers and reservation
 * codes character by character. Pure; shared by the server (OpenAI TTS) and the browser (speechSynthesis).
 * The displayed/history text stays unchanged.
 *
 * - spellCode(code): "K7M2QX" -> "ká, sedm, em, dva, kvé, iks" (Czech letter names as spelled on the phone).
 * - spellPhone(phone): "+420 732 123 456" -> "plus čtyři, dva, nula. sedm, tři, dva. jedna, dva, tři. čtyři, pět, šest";
 *   country code only when written with + or 00 (or 12 digits starting with 420), then the 9-digit number as 3-3-3.
 * - toSpokenText(text, knownCodes): text for TTS with phone numbers and codes spelled; knownCodes = reservation codes
 *   returned by tools in this call, spelled exactly even when they consist of letters only.
 *
 * Notes: a comma between characters gives a very short pause in every TTS engine we use, a period between digit
 * groups a slightly longer one. PHONE matches only real phone shapes (optional +420 / 00420 or another +CCC, then
 * 9 digits as 732123456, 732 123 456, 732-123-456 or 732 12 34 56), not glued to letters, digits, dashes or a
 * following ":", so ISO dates, times and long IDs are left alone. CODE matches 6 characters from the code alphabet
 * (no 0, 1, I, O; see src/lib/crypto.ts) with at least one digit, so upper-case words like "BAGETA" are not spelled;
 * all-letter codes are covered by knownCodes and the codeSpoken field the tools return.
 */

const DIGITS = ['nula', 'jedna', 'dva', 'tři', 'čtyři', 'pět', 'šest', 'sedm', 'osm', 'devět'];

const LETTERS: Record<string, string> = {
  A: 'á', B: 'bé', C: 'cé', D: 'dé', E: 'é', F: 'ef', G: 'gé', H: 'há', I: 'í', J: 'jé',
  K: 'ká', L: 'el', M: 'em', N: 'en', O: 'ó', P: 'pé', Q: 'kvé', R: 'er', S: 'es', T: 'té',
  U: 'ú', V: 'vé', W: 'dvojité vé', X: 'iks', Y: 'ypsilon', Z: 'zet',
};

const spokenChar = (c: string) => (/\d/.test(c) ? DIGITS[Number(c)] : (LETTERS[c.toUpperCase()] ?? c));

export function spellCode(code: string): string {
  return [...code.trim()].map(spokenChar).join(', ');
}

export function spellPhone(phone: string): string {
  const trimmed = phone.trim();
  const prefixed = trimmed.startsWith('+') || trimmed.startsWith('00');
  let digits = trimmed.replace(/\D/g, '');
  if (trimmed.startsWith('00')) digits = digits.slice(2);
  const groups: string[] = [];
  if ((prefixed && digits.length > 9) || (digits.length === 12 && digits.startsWith('420'))) {
    groups.push(digits.slice(0, digits.length - 9));
    digits = digits.slice(-9);
  }
  for (let i = 0; i < digits.length; i += 3) groups.push(digits.slice(i, i + 3));
  const spoken = groups.map((group) => [...group].map(spokenChar).join(', ')).join('. ');
  return prefixed ? `plus ${spoken}` : spoken;
}

const PHONE =
  /(?<![\p{L}\p{N}\-+])(?<!\d[ -])(?:(?:\+|00)\d{1,3} ?|420 )?(?:\d{9}|\d{3}([ -])\d{3}\1\d{3}|\d{3} \d{2} \d{2} \d{2})(?![\p{L}\p{N}\-:])(?![ -]\d)/gu;
const CODE = /(?<![\p{L}\p{N}])(?=[A-HJ-NP-Z2-9]{6}(?![\p{L}\p{N}]))(?=[A-Z]*[2-9])[A-HJ-NP-Z2-9]{6}(?![\p{L}\p{N}])/gu;

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function toSpokenText(text: string, knownCodes: readonly string[] = []): string {
  let result = text;
  for (const code of new Set(knownCodes.filter((c) => /^[A-Z0-9]{4,10}$/.test(c)))) {
    result = result.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(code)}(?![\\p{L}\\p{N}])`, 'gu'), spellCode(code));
  }
  return result.replace(PHONE, (match) => spellPhone(match)).replace(CODE, (match) => spellCode(match));
}

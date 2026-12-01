/**
 * Translatable texts produced on the server (error messages, validation messages, e-mails), resolved per locale.
 *
 * - serverText: flat catalogue { cs: Record<key, string>, en: Record<key, string> } merged from the area files
 *   (errors.ts, validation.ts, voice.ts). The en catalogue must have exactly the keys of cs (checked by the type).
 * - ServerTextKey: every known key.
 * - tx(key, vars?): encodes a translatable message as a string ('i18n:<key>' + JSON vars), so it can travel through
 *   AppError messages and Zod issue messages, which only accept strings.
 * - localize(text, locale): resolves an encoded message to the locale (unknown keys and plain strings are returned
 *   as they are, only own catalogue keys are resolved and vars must be a plain object); {name} placeholders are filled
 *   from the vars.
 * - textFor(key, locale, vars?): the translation of a key directly.
 */
import type { Locale } from '../config';
import * as errors from './errors';
import * as validation from './validation';
import * as voice from './voice';

const cs = { ...errors.cs, ...validation.cs, ...voice.cs };
export type ServerTextKey = keyof typeof cs;
const en: Record<ServerTextKey, string> = { ...errors.en, ...validation.en, ...voice.en };

export const serverText: Record<Locale, Record<ServerTextKey, string>> = { cs, en };

const PREFIX = 'i18n:';

export function tx(key: ServerTextKey, vars?: Record<string, string | number>): string {
  return vars ? `${PREFIX}${key}|${JSON.stringify(vars)}` : `${PREFIX}${key}`;
}

function fill(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (Object.hasOwn(vars, name) ? String(vars[name]) : match));
}

export function textFor(key: ServerTextKey, locale: Locale, vars?: Record<string, string | number>): string {
  const template = Object.hasOwn(serverText[locale], key) ? serverText[locale][key] : Object.hasOwn(serverText.cs, key) ? serverText.cs[key] : key;
  return fill(template, vars);
}

export function localize(text: string, locale: Locale): string {
  if (!text.startsWith(PREFIX)) return text;
  const body = text.slice(PREFIX.length);
  const separator = body.indexOf('|');
  const key = (separator === -1 ? body : body.slice(0, separator)) as ServerTextKey;
  let vars: Record<string, string | number> | undefined;
  if (separator !== -1) {
    try {
      const parsed: unknown = JSON.parse(body.slice(separator + 1));
      vars = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, string | number>) : undefined;
    } catch {
      vars = undefined;
    }
  }
  return Object.hasOwn(serverText.cs, key) ? textFor(key, locale, vars) : text;
}

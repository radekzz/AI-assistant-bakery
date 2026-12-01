/**
 * UI dictionaries for every page and component, per locale.
 *
 * - messages: { cs: Messages, en: Messages } merged from the area files common.ts, customer.ts, admin.ts and
 *   voice.ts. Each area file exports cs and an en of the same shape (Shape<typeof cs> enforces equal keys and
 *   function signatures). Values are strings or functions for texts with variables, e.g. items: (n) => `${n} ks`.
 * - Messages: the dictionary type (use as m.customer.home.title).
 * - Shape<T>: the type an en dictionary must satisfy.
 */
import type { Locale } from '../config';
import * as admin from './admin';
import * as common from './common';
import * as customer from './customer';
import * as voice from './voice';

export type Shape<T> = {
  [K in keyof T]: T[K] extends (...args: infer A) => string ? (...args: A) => string : T[K] extends string ? string : Shape<T[K]>;
};

const cs = { common: common.cs, customer: customer.cs, admin: admin.cs, voice: voice.cs };
export type Messages = typeof cs;
const en: Messages = { common: common.en, customer: customer.en, admin: admin.en, voice: voice.en };

export const messages: Record<Locale, Messages> = { cs, en };

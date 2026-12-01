/**
 * SMTP settings managed in the admin (mail_settings row), or overridden by the SMTP_URL environment variable.
 * - MailSettingsView: settings as the admin sees them, never containing the password (source 'env' = SMTP_URL, read-only;
 *   active = e-mails are actually sent; passwordUnreadable = the stored password cannot be decrypted after an APP_SECRET change).
 * - mailSettingsInputSchema / MailSettingsInput: admin form input (empty password = keep the stored one).
 * - encryptSecret(plain) / decryptSecret(value): AES-256-GCM with a key derived from APP_SECRET (separate purpose label).
 * - mailEnabled(): whether e-mails are sent; never decrypts, so it cannot fail on a bad stored secret.
 * - getMailSettingsView(): view for the admin page (an invalid SMTP_URL is shown as unreadable instead of crashing).
 * - updateMailSettings(input): saves the admin settings.
 * - effectiveMailConfig(): transport config and from address for the mailer, or null when e-mail is off; throws MailError when
 *   the stored password cannot be decrypted. Server only.
 * - MailError(key, vars?): e-mail failure; text is the translatable text (tx key, resolve with localize(error.text, locale)),
 *   message is 'E-mail: ' + the Czech text with a lower-case first letter (for logs and callers matching the prefix).
 * - Messages are translatable texts (tx keys); an invalid SMTP_URL is shown as host tx('validation.smtpUrlInvalid').
 */
import 'server-only';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { textFor, tx, type ServerTextKey } from '@/i18n/server-text';

export class MailError extends Error {
  readonly text: string;

  constructor(key: ServerTextKey, vars?: Record<string, string | number>) {
    const czech = textFor(key, 'cs', vars);
    super(`E-mail: ${czech.charAt(0).toLowerCase()}${czech.slice(1)}`);
    this.name = 'MailError';
    this.text = tx(key, vars);
  }
}

export interface MailSettingsView {
  source: 'env' | 'admin';
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  username: string;
  hasPassword: boolean;
  fromAddress: string;
  active: boolean;
  passwordUnreadable: boolean;
}

export const mailSettingsInputSchema = z.object({
  enabled: z.boolean(),
  host: z.string().trim().max(255),
  port: z.coerce.number().int().min(1).max(65535),
  secure: z.boolean(),
  username: z.string().trim().max(255),
  password: z.string().max(500).default(''),
  clearPassword: z.boolean().default(false),
  fromAddress: z.string().trim().max(320),
}).refine((v) => !v.enabled || v.host.length > 0, { message: tx('validation.smtpHostRequired'), path: ['host'] })
  .refine((v) => !v.enabled || v.fromAddress.includes('@'), { message: tx('validation.mailFromRequired'), path: ['fromAddress'] });

export type MailSettingsInput = z.infer<typeof mailSettingsInputSchema>;

const key = () => createHash('sha256').update(`${env().APP_SECRET}:smtp-password`).digest();

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join(':');
}

export function decryptSecret(value: string): string {
  const [version, iv, tag, data] = value.split(':');
  if (version !== 'v1') throw new Error('Unknown secret format');
  const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
}

interface Row {
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  username: string;
  password_encrypted: string | null;
  from_address: string;
}

async function loadRow(): Promise<Row | null> {
  const [row] = await db()<Row[]>`select enabled, host, port, secure, username, password_encrypted, from_address from mail_settings where id = 1`;
  return row ?? null;
}

const isActive = (row: Row | null) => Boolean(row?.enabled && row.host && row.from_address);

function canDecrypt(value: string | null): boolean {
  if (!value) return true;
  try {
    decryptSecret(value);
    return true;
  } catch {
    return false;
  }
}

export async function mailEnabled(): Promise<boolean> {
  return Boolean(env().SMTP_URL) || isActive(await loadRow());
}

export async function getMailSettingsView(): Promise<MailSettingsView> {
  if (env().SMTP_URL) {
    let url: URL | null = null;
    try {
      url = new URL(env().SMTP_URL!);
    } catch {}
    return {
      source: 'env',
      enabled: true,
      host: url?.hostname ?? tx('validation.smtpUrlInvalid'),
      port: Number(url?.port || (url?.protocol === 'smtps:' ? 465 : 587)),
      secure: url?.protocol === 'smtps:',
      username: url ? decodeURIComponent(url.username) : '',
      hasPassword: Boolean(url?.password),
      fromAddress: env().MAIL_FROM,
      active: true,
      passwordUnreadable: false,
    };
  }
  const row = await loadRow();
  return {
    active: isActive(row),
    passwordUnreadable: !canDecrypt(row?.password_encrypted ?? null),
    source: 'admin',
    enabled: row?.enabled ?? false,
    host: row?.host ?? '',
    port: row?.port ?? 587,
    secure: row?.secure ?? false,
    username: row?.username ?? '',
    hasPassword: Boolean(row?.password_encrypted),
    fromAddress: row?.from_address ?? '',
  };
}

export async function updateMailSettings(input: MailSettingsInput): Promise<void> {
  const password = input.clearPassword ? null : input.password ? encryptSecret(input.password) : undefined;
  await db()`
    update mail_settings set
      enabled = ${input.enabled}, host = ${input.host}, port = ${input.port}, secure = ${input.secure},
      username = ${input.username}, from_address = ${input.fromAddress},
      password_encrypted = ${password === undefined ? db()`password_encrypted` : password},
      updated_at = now()
    where id = 1`;
}

export async function effectiveMailConfig(): Promise<{ transport: string | Record<string, unknown>; from: string } | null> {
  if (env().SMTP_URL) return { transport: env().SMTP_URL!, from: env().MAIL_FROM };
  const row = await loadRow();
  if (!row || !isActive(row)) return null;
  let pass = '';
  if (row.password_encrypted) {
    try {
      pass = decryptSecret(row.password_encrypted);
    } catch {
      throw new MailError('validation.smtpPasswordUnreadable');
    }
  }
  return {
    transport: {
      host: row.host,
      port: row.port,
      secure: row.secure,
      auth: row.username ? { user: row.username, pass } : undefined,
    },
    from: row.from_address,
  };
}

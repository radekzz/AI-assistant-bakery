/**
 * Outgoing e-mail over SMTP (nodemailer); works with any SMTP provider (locally Mailpit from the Supabase CLI).
 * - isMailConfigured(): true when e-mail is set up (SMTP_URL env, or enabled in the admin); otherwise e-mails are skipped.
 * - sendMail(message): sends one e-mail (to, subject, text, html). Throws MailError (re-exported from the mail settings; its
 *   text is a translatable tx key, its message keeps the 'E-mail: ' prefix) on delivery errors so the calling Inngest step retries.
 * Notes: the transport is recreated when the admin changes the settings; the recipient address is masked in error messages
 * because SMTP errors often echo it into logs and Inngest run output.
 */
import 'server-only';
import { createHash } from 'node:crypto';
import nodemailer, { type Transporter } from 'nodemailer';
import { effectiveMailConfig, MailError, mailEnabled } from '@/modules/mail/settings';

export { MailError };

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

let cached: { fingerprint: string; transporter: Transporter } | null = null;

export async function isMailConfigured(): Promise<boolean> {
  return mailEnabled();
}

export async function sendMail(message: MailMessage): Promise<void> {
  const config = await effectiveMailConfig();
  if (!config) throw new MailError('validation.mailNotConfigured');
  const fingerprint = createHash('sha256').update(JSON.stringify(config.transport)).digest('hex');
  if (cached?.fingerprint !== fingerprint) cached = { fingerprint, transporter: nodemailer.createTransport(config.transport) };
  try {
    await cached.transporter.sendMail({ from: config.from, ...message });
  } catch (error) {
    const recipient = new RegExp(message.to.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    const detail = error instanceof Error ? error.message.replace(recipient, '<recipient>') : 'unknown error';
    throw new MailError('validation.mailSendFailed', { detail });
  }
}

/**
 * Integration tests of admin SMTP mail settings: off by default (no e-mail sent), the password is
 * stored encrypted and never exposed in the admin view, an empty field keeps the stored password
 * and it can be cleared, host and sender are required when enabled, encryption is authenticated
 * (tampering detected), and a password encrypted with another key (APP_SECRET rotation) does not
 * break anything; the customer-facing check does not decrypt, so it cannot fail, and the admin gets a translatable
 * MailError. Validation messages are translatable texts.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { localize } from '@/i18n/server-text';
import { decryptSecret, effectiveMailConfig, MailError, encryptSecret, getMailSettingsView, mailSettingsInputSchema, updateMailSettings } from '@/modules/mail/settings';

const input = (overrides: Record<string, unknown> = {}) =>
  mailSettingsInputSchema.parse({ enabled: true, host: 'smtp.example.cz', port: 587, secure: false, username: 'pekarna', password: 's3cret-pass', fromAddress: 'Pekárna <rezervace@example.cz>', ...overrides });

describe('mail settings (admin SMTP)', () => {
  beforeEach(async () => {
    await db()`update mail_settings set enabled = false, host = '', port = 587, secure = false, username = '', password_encrypted = null, from_address = '' where id = 1`;
  });

  it('is off by default: no e-mail is sent', async () => {
    expect(await effectiveMailConfig()).toBeNull();
    expect((await getMailSettingsView()).enabled).toBe(false);
  });

  it('stores the password encrypted and never exposes it in the admin view', async () => {
    await updateMailSettings(input());
    const [row] = await db()<{ password_encrypted: string }[]>`select password_encrypted from mail_settings`;
    expect(row.password_encrypted).not.toContain('s3cret-pass');
    expect(decryptSecret(row.password_encrypted)).toBe('s3cret-pass');

    const view = await getMailSettingsView();
    expect(view).toMatchObject({ source: 'admin', enabled: true, host: 'smtp.example.cz', hasPassword: true });
    expect(JSON.stringify(view)).not.toContain('s3cret');

    const config = await effectiveMailConfig();
    expect(config?.from).toBe('Pekárna <rezervace@example.cz>');
    expect(config?.transport).toMatchObject({ host: 'smtp.example.cz', port: 587, auth: { user: 'pekarna', pass: 's3cret-pass' } });
  });

  it('keeps the stored password when the field is left empty, and can clear it', async () => {
    await updateMailSettings(input());
    await updateMailSettings(input({ password: '', port: 465, secure: true }));
    expect((await effectiveMailConfig())?.transport).toMatchObject({ port: 465, secure: true, auth: { pass: 's3cret-pass' } });
    await updateMailSettings(input({ password: '', clearPassword: true }));
    expect((await getMailSettingsView()).hasPassword).toBe(false);
  });

  it('requires a host and a sender when enabled, and turns off cleanly', async () => {
    expect(mailSettingsInputSchema.safeParse({ enabled: true, host: '', port: 587, secure: false, username: '', fromAddress: 'a@b.cz' }).success).toBe(false);
    const missingSender = mailSettingsInputSchema.safeParse({ enabled: true, host: 'smtp.x', port: 587, secure: false, username: '', fromAddress: '' });
    expect(missingSender.success).toBe(false);
    expect(localize(missingSender.error!.issues[0].message, 'en')).toBe('Enter the sender address, e.g. Bakery <reservations@your-domain.com>.');
    await updateMailSettings(input());
    await updateMailSettings(input({ enabled: false }));
    expect(await effectiveMailConfig()).toBeNull();
  });

  it('uses authenticated encryption (tampering is detected)', () => {
    const value = encryptSecret('heslo');
    const parts = value.split(':');
    parts[3] = Buffer.from('xxxxx').toString('base64');
    expect(() => decryptSecret(parts.join(':'))).toThrow();
  });

  it('survives a password encrypted with another key (APP_SECRET rotation)', async () => {
    const { mailEnabled } = await import('@/modules/mail/settings');
    await updateMailSettings(input());
    const parts = encryptSecret('x').split(':');
    parts[2] = Buffer.alloc(16).toString('base64');
    await db()`update mail_settings set password_encrypted = ${parts.join(':')}`;
    expect(await mailEnabled()).toBe(true);
    const view = await getMailSettingsView();
    expect(view).toMatchObject({ active: true, passwordUnreadable: true });
    await expect(effectiveMailConfig()).rejects.toThrow(/nejde dešifrovat/);
    const error = await effectiveMailConfig().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(MailError);
    expect(localize((error as MailError).text, 'en')).toBe('The stored SMTP password cannot be decrypted (APP_SECRET has changed). Enter it again in Settings.');
  });
});

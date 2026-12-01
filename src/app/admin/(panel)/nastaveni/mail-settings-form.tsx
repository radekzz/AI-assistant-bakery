/**
 * Client form for SMTP settings (reservation confirmation e-mails) on `/admin/nastaveni`.
 * MailSettingsForm({ settings }) - edits enabled flag, host, port, security, user, password and sender; saves via saveMailSettingsAction and sends a test via sendTestEmailAction. Read-only when configured from env (SMTP_URL).
 * Texts follow the UI language (useI18n).
 * Notes: the password is write-only, it is never sent back to the browser.
 */
'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Alert, Badge, Button, Card, Field, Input, Select } from '@/components/ui';
import { useI18n } from '@/i18n/client';
import type { MailSettingsView } from '@/modules/mail/settings';
import { saveMailSettingsAction, sendTestEmailAction } from '../../actions';

type Message = { tone: 'success' | 'danger'; text: string } | null;

export function MailSettingsForm({ settings }: { settings: MailSettingsView }) {
  const router = useRouter();
  const { m } = useI18n();
  const t = m.admin.mail;
  const [enabled, setEnabled] = useState(settings.enabled);
  const [clearPassword, setClearPassword] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const [pending, start] = useTransition();
  const readOnly = settings.source === 'env';
  const active = settings.active;

  function onSubmit(form: FormData) {
    const value = (name: string) => String(form.get(name) ?? '');
    const payload = {
      enabled,
      host: value('smtpHost'),
      port: value('smtpPort'),
      secure: value('smtpSecurity') === 'tls',
      username: value('smtpUser'),
      password: value('smtpPassword'),
      clearPassword,
      fromAddress: value('smtpFrom'),
    };
    start(async () => {
      const result = await saveMailSettingsAction(payload);
      setMessage(result.ok ? { tone: 'success', text: t.saved } : { tone: 'danger', text: result.error.message });
      if (result.ok) setClearPassword(false);
      router.refresh();
    });
  }

  function sendTest() {
    setMessage(null);
    start(async () => {
      const result = await sendTestEmailAction();
      setMessage(result.ok ? { tone: 'success', text: t.testSent(result.data.to) } : { tone: 'danger', text: result.error.message });
    });
  }

  return (
    <form action={onSubmit}>
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {active && settings.passwordUnreadable ? (
            <Badge tone="danger">{t.failing}</Badge>
          ) : active ? (
            <Badge tone="success">{t.active}</Badge>
          ) : (
            <Badge tone="warning">{t.inactive}</Badge>
          )}
          {readOnly && <span className="text-sm text-muted">{t.fromEnv}</span>}
        </div>
        {settings.passwordUnreadable && (
          <Alert tone="warning">{t.unreadable}</Alert>
        )}
        {!active && (
          <p className="text-sm text-muted">{t.withoutEmail}</p>
        )}

        <fieldset disabled={readOnly || pending} className="grid gap-4 sm:grid-cols-2">
          <label className="flex items-center gap-2 text-sm font-medium sm:col-span-2">
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="size-4 accent-accent" />
            {t.enabled}
          </label>
          <Field label={t.host} htmlFor="smtpHost">
            <Input id="smtpHost" name="smtpHost" defaultValue={settings.host} placeholder="smtp.resend.com" autoComplete="off" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t.port} htmlFor="smtpPort">
              <Input id="smtpPort" name="smtpPort" inputMode="numeric" defaultValue={settings.port} />
            </Field>
            <Field label={t.security} htmlFor="smtpSecurity">
              <Select id="smtpSecurity" name="smtpSecurity" defaultValue={settings.secure ? 'tls' : 'starttls'}>
                <option value="starttls">STARTTLS (587)</option>
                <option value="tls">TLS (465)</option>
              </Select>
            </Field>
          </div>
          <Field label={t.user} htmlFor="smtpUser">
            <Input id="smtpUser" name="smtpUser" defaultValue={settings.username} autoComplete="off" />
          </Field>
          <Field
            label={t.password}
            htmlFor="smtpPassword"
            hint={settings.hasPassword ? t.passwordStored : t.passwordNew}
          >
            <Input
              id="smtpPassword"
              name="smtpPassword"
              type="password"
              autoComplete="new-password"
              placeholder={settings.hasPassword ? '••••••••' : ''}
              disabled={clearPassword}
            />
          </Field>
          {settings.hasPassword && !readOnly && (
            <label className="flex items-center gap-2 text-sm sm:col-start-2 sm:-mt-2">
              <input type="checkbox" checked={clearPassword} onChange={(e) => setClearPassword(e.target.checked)} className="size-4 accent-accent" />
              {t.clearPassword}
            </label>
          )}
          <div className="sm:col-span-2">
            <Field label={t.from} htmlFor="smtpFrom" hint={t.fromHint}>
              <Input id="smtpFrom" name="smtpFrom" defaultValue={settings.fromAddress} placeholder={t.fromPlaceholder} />
            </Field>
          </div>
        </fieldset>

        {message && <Alert tone={message.tone}>{message.text}</Alert>}
        <div className="flex flex-wrap gap-3">
          {!readOnly && (
            <Button type="submit" disabled={pending}>
              {pending ? t.saving : t.save}
            </Button>
          )}
          <Button type="button" variant="secondary" disabled={pending || !active} onClick={sendTest}>
            {t.sendTest}
          </Button>
        </div>
      </Card>
    </form>
  );
}

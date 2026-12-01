/**
 * Client form for SMTP settings (reservation confirmation e-mails) on `/admin/nastaveni`.
 * MailSettingsForm({ settings }) - edits enabled flag, host, port, security, user, password and sender; saves via saveMailSettingsAction and sends a test via sendTestEmailAction. Read-only when configured from env (SMTP_URL).
 * Notes: the password is write-only, it is never sent back to the browser.
 */
'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Alert, Badge, Button, Card, Field, Input, Select } from '@/components/ui';
import type { MailSettingsView } from '@/modules/mail/settings';
import { saveMailSettingsAction, sendTestEmailAction } from '../../actions';

type Message = { tone: 'success' | 'danger'; text: string } | null;

export function MailSettingsForm({ settings }: { settings: MailSettingsView }) {
  const router = useRouter();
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
      setMessage(result.ok ? { tone: 'success', text: 'Uloženo.' } : { tone: 'danger', text: result.error.message });
      if (result.ok) setClearPassword(false);
      router.refresh();
    });
  }

  function sendTest() {
    setMessage(null);
    start(async () => {
      const result = await sendTestEmailAction();
      setMessage(result.ok ? { tone: 'success', text: `Testovací e-mail odešel na ${result.data.to}.` } : { tone: 'danger', text: result.error.message });
    });
  }

  return (
    <form action={onSubmit}>
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {active && settings.passwordUnreadable ? (
            <Badge tone="danger">Odesílání selhává – zadejte heslo znovu</Badge>
          ) : active ? (
            <Badge tone="success">Potvrzení se odesílají</Badge>
          ) : (
            <Badge tone="warning">E-maily se neodesílají</Badge>
          )}
          {readOnly && <span className="text-sm text-muted">Nastaveno v konfiguraci nasazení (SMTP_URL). Změna jen v proměnných prostředí.</span>}
        </div>
        {settings.passwordUnreadable && (
          <Alert tone="warning">Uložené heslo nejde dešifrovat (změnil se tajný klíč aplikace). Zadejte heslo znovu a uložte.</Alert>
        )}
        {!active && (
          <p className="text-sm text-muted">Bez e-mailu zákazník po rezervaci uvidí jen rezervační kód a odkaz pro správu, potvrzení mu nepřijde.</p>
        )}

        <fieldset disabled={readOnly || pending} className="grid gap-4 sm:grid-cols-2">
          <label className="flex items-center gap-2 text-sm font-medium sm:col-span-2">
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="size-4 accent-accent" />
            Odesílat zákazníkům potvrzení rezervace e-mailem
          </label>
          <Field label="SMTP server" htmlFor="smtpHost">
            <Input id="smtpHost" name="smtpHost" defaultValue={settings.host} placeholder="smtp.resend.com" autoComplete="off" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Port" htmlFor="smtpPort">
              <Input id="smtpPort" name="smtpPort" inputMode="numeric" defaultValue={settings.port} />
            </Field>
            <Field label="Zabezpečení" htmlFor="smtpSecurity">
              <Select id="smtpSecurity" name="smtpSecurity" defaultValue={settings.secure ? 'tls' : 'starttls'}>
                <option value="starttls">STARTTLS (587)</option>
                <option value="tls">TLS (465)</option>
              </Select>
            </Field>
          </div>
          <Field label="Uživatel" htmlFor="smtpUser">
            <Input id="smtpUser" name="smtpUser" defaultValue={settings.username} autoComplete="off" />
          </Field>
          <Field
            label="Heslo"
            htmlFor="smtpPassword"
            hint={settings.hasPassword ? 'Heslo je uložené (šifrovaně). Vyplňte jen pro změnu.' : 'Uloží se šifrovaně a už se nezobrazí.'}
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
              Smazat uložené heslo
            </label>
          )}
          <div className="sm:col-span-2">
            <Field label="Odesílatel" htmlFor="smtpFrom" hint="Adresa z ověřené domény u poskytovatele, jinak e-maily skončí ve spamu nebo se neodešlou.">
              <Input id="smtpFrom" name="smtpFrom" defaultValue={settings.fromAddress} placeholder="Pekárna U Kvásku <rezervace@vase-domena.cz>" />
            </Field>
          </div>
        </fieldset>

        {message && <Alert tone={message.tone}>{message.text}</Alert>}
        <div className="flex flex-wrap gap-3">
          {!readOnly && (
            <Button type="submit" disabled={pending}>
              {pending ? 'Ukládám…' : 'Uložit nastavení e-mailu'}
            </Button>
          )}
          <Button type="button" variant="secondary" disabled={pending || !active} onClick={sendTest}>
            Odeslat testovací e-mail
          </Button>
        </div>
      </Card>
    </form>
  );
}

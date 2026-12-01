/**
 * Admin settings page at `/admin/nastaveni`.
 * generateMetadata() - localized page title.
 * SettingsPage() - authorizes the admin, loads bakery, mail and voice settings, renders their forms and the AI receptionist budget overview, in the UI language.
 * BudgetRow({ label, line, locale }) - table row with spent, reserved, remaining and limit of one budget line (USD in the locale's format).
 * Notes: defense in depth, every admin page authorizes itself, not only the layout.
 */
import { requireAdminPage } from '@/modules/auth/admin';
import type { Metadata } from 'next';
import { Badge, Card, PageHeader } from '@/components/ui';
import type { Locale } from '@/i18n/config';
import { getMessages } from '@/i18n/server';
import { formatUsdMicros } from '@/lib/money';
import { committed, usagePercent, type BudgetLine } from '@/voice/budget';
import { voiceOverview } from '@/voice/server/sessions';
import { getBakerySettings } from '@/modules/settings/repository';
import { getMailSettingsView } from '@/modules/mail/settings';
import { localize } from '@/i18n/server-text';
import { BakerySettingsForm } from './bakery-settings-form';
import { MailSettingsForm } from './mail-settings-form';
import { VoiceSettingsForm } from './voice-settings-form';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).m.admin.meta.settings };
}

function BudgetRow({ label, line, locale }: { label: string; line: BudgetLine; locale: Locale }) {
  const remaining = Math.max(line.limitMicros - committed(line), 0);
  return (
    <tr>
      <td className="py-2 pr-4">{label}</td>
      <td className="py-2 pr-4 text-right tabular-nums">{formatUsdMicros(line.spentMicros, locale)}</td>
      <td className="py-2 pr-4 text-right tabular-nums">{formatUsdMicros(line.reservedMicros, locale)}</td>
      <td className="py-2 pr-4 text-right tabular-nums">{formatUsdMicros(remaining, locale)}</td>
      <td className="py-2 text-right tabular-nums">
        {formatUsdMicros(line.limitMicros, locale)} <span className="text-muted">({usagePercent(line)} %)</span>
      </td>
    </tr>
  );
}

export default async function SettingsPage() {
  await requireAdminPage();
  const { locale, m } = await getMessages();
  const t = m.admin.settings;
  const providerLabels = m.admin.labels.provider;
  const [bakery, voice, mail] = await Promise.all([getBakerySettings(), voiceOverview(), getMailSettingsView()]);

  return (
    <div className="space-y-10">
      <PageHeader title={t.title} />

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">{t.bakery}</h2>
        <BakerySettingsForm settings={bakery} />
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">{t.mail}</h2>
        <MailSettingsForm settings={{ ...mail, host: localize(mail.host, locale) }} />
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">{t.budget}</h2>
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="text-muted">{t.nextCall}</span>
            {voice.effectiveProvider ? (
              <Badge tone="success">
                {providerLabels[voice.effectiveProvider].tier} · {providerLabels[voice.effectiveProvider].name}
              </Badge>
            ) : (
              <Badge tone="warning">{voice.settings.receptionistEnabled ? t.noProvider : t.receptionistOff}</Badge>
            )}
          </div>
          {voice.skipped.length > 0 && (
            <ul className="space-y-1 text-sm text-muted">
              {voice.skipped.map((s) => (
                <li key={s.providerId}>
                  {t.skipped(providerLabels[s.providerId].tier, m.admin.labels.skipReason[s.reason])}
                </li>
              ))}
            </ul>
          )}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-left text-muted">
                <tr>
                  <th className="py-2 pr-4 font-normal">{t.budgetColumn}</th>
                  <th className="py-2 pr-4 text-right font-normal">{t.spent}</th>
                  <th className="py-2 pr-4 text-right font-normal">{t.reserved}</th>
                  <th className="py-2 pr-4 text-right font-normal">{t.remaining}</th>
                  <th className="py-2 text-right font-normal">{t.limit}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                <BudgetRow label={t.totalToday} line={voice.global.daily} locale={locale} />
                <BudgetRow label={t.totalMonth} line={voice.global.monthly} locale={locale} />
                {voice.providers.map((p) => (
                  <BudgetRow key={`${p.id}-d`} label={t.providerToday(providerLabels[p.id].tier)} line={p.budget.daily} locale={locale} />
                ))}
                {voice.providers.map((p) => (
                  <BudgetRow key={`${p.id}-m`} label={t.providerMonth(providerLabels[p.id].tier)} line={p.budget.monthly} locale={locale} />
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted">{t.budgetNote(voice.activeCalls, voice.paidCallsToday)}</p>
        </Card>
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">{t.receptionist}</h2>
        <VoiceSettingsForm
          settings={voice.settings}
          providers={voice.providers.map((p) => ({
            id: p.id,
            enabled: p.enabled,
            configured: p.configured,
            model: p.model,
            dailyBudgetMicros: p.dailyBudgetMicros,
            monthlyBudgetMicros: p.monthlyBudgetMicros,
            estimatedPerMinuteMicros: p.estimatedPerMinuteMicros,
            unavailableUntil: p.unavailableUntil && p.unavailableUntil > new Date() ? p.unavailableUntil.toISOString() : null,
            unavailableReason: p.unavailableReason,
          }))}
        />
      </section>
    </div>
  );
}

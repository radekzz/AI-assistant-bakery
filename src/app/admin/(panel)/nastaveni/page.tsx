/**
 * Admin settings page at `/admin/nastaveni`.
 * SettingsPage() - authorizes the admin, loads bakery, mail and voice settings, renders their forms and the AI receptionist budget overview.
 * BudgetRow({ label, line }) - table row with spent, reserved, remaining and limit of one budget line.
 * Notes: defense in depth, every admin page authorizes itself, not only the layout.
 */
import { requireAdminPage } from '@/modules/auth/admin';
import type { Metadata } from 'next';
import { Badge, Card, PageHeader } from '@/components/ui';
import { formatUsdMicros } from '@/lib/money';
import { committed, usagePercent, type BudgetLine } from '@/voice/budget';
import { skipReasonLabels } from '@/voice/router';
import { voiceOverview } from '@/voice/server/sessions';
import { voiceProviderLabels } from '@/voice/types';
import { getBakerySettings } from '@/modules/settings/repository';
import { getMailSettingsView } from '@/modules/mail/settings';
import { BakerySettingsForm } from './bakery-settings-form';
import { MailSettingsForm } from './mail-settings-form';
import { VoiceSettingsForm } from './voice-settings-form';

export const metadata: Metadata = { title: 'Nastavení' };

function BudgetRow({ label, line }: { label: string; line: BudgetLine }) {
  const remaining = Math.max(line.limitMicros - committed(line), 0);
  return (
    <tr>
      <td className="py-2 pr-4">{label}</td>
      <td className="py-2 pr-4 text-right tabular-nums">{formatUsdMicros(line.spentMicros)}</td>
      <td className="py-2 pr-4 text-right tabular-nums">{formatUsdMicros(line.reservedMicros)}</td>
      <td className="py-2 pr-4 text-right tabular-nums">{formatUsdMicros(remaining)}</td>
      <td className="py-2 text-right tabular-nums">
        {formatUsdMicros(line.limitMicros)} <span className="text-muted">({usagePercent(line)} %)</span>
      </td>
    </tr>
  );
}

export default async function SettingsPage() {
  await requireAdminPage();
  const [bakery, voice, mail] = await Promise.all([getBakerySettings(), voiceOverview(), getMailSettingsView()]);

  return (
    <div className="space-y-10">
      <PageHeader title="Nastavení" />

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Pekárna</h2>
        <BakerySettingsForm settings={bakery} />
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">E-mail (SMTP)</h2>
        <MailSettingsForm settings={mail} />
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Rozpočet AI recepční</h2>
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="text-muted">Nový hovor by nyní obsloužil:</span>
            {voice.effectiveProvider ? (
              <Badge tone="success">
                {voiceProviderLabels[voice.effectiveProvider].tier} · {voiceProviderLabels[voice.effectiveProvider].name}
              </Badge>
            ) : (
              <Badge tone="warning">{voice.settings.receptionistEnabled ? 'Žádný provider – nabídne se online rezervace' : 'Recepční je vypnutá'}</Badge>
            )}
          </div>
          {voice.skipped.length > 0 && (
            <ul className="space-y-1 text-sm text-muted">
              {voice.skipped.map((s) => (
                <li key={s.providerId}>
                  Přeskočen {voiceProviderLabels[s.providerId].tier}: {skipReasonLabels[s.reason]}
                </li>
              ))}
            </ul>
          )}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-left text-muted">
                <tr>
                  <th className="py-2 pr-4 font-normal">Rozpočet</th>
                  <th className="py-2 pr-4 text-right font-normal">Odhad čerpání</th>
                  <th className="py-2 pr-4 text-right font-normal">Rezervováno</th>
                  <th className="py-2 pr-4 text-right font-normal">Zbývá</th>
                  <th className="py-2 text-right font-normal">Limit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                <BudgetRow label="Celkem dnes" line={voice.global.daily} />
                <BudgetRow label="Celkem tento měsíc" line={voice.global.monthly} />
                {voice.providers.map((p) => (
                  <BudgetRow key={`${p.id}-d`} label={`${voiceProviderLabels[p.id].tier} dnes`} line={p.budget.daily} />
                ))}
                {voice.providers.map((p) => (
                  <BudgetRow key={`${p.id}-m`} label={`${voiceProviderLabels[p.id].tier} měsíc`} line={p.budget.monthly} />
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted">
            Aktivní hovory: {voice.activeCalls} · placené hovory dnes: {voice.paidCallsToday}. Částky jsou odhady z dostupných usage dat a konzervativních
            rezervací; nejsou garancí fakturace poskytovatele. Nastavte proto také limity přímo u OpenAI a Google.
          </p>
        </Card>
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">AI recepční</h2>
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

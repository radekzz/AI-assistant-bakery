/**
 * Admin dashboard at `/admin`.
 * DashboardPage() - authorizes the admin and shows today's reservation count, the current production plan, AI receptionist status and budget, and upcoming pickups (today and tomorrow).
 * Notes: defense in depth, every admin page authorizes itself, not only the layout.
 */
import { requireAdminPage } from '@/modules/auth/admin';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui';
import { formatUsdMicros } from '@/lib/money';
import { addDays, formatLocalDate, localDateOf, localTimeOf } from '@/lib/time';
import { committed } from '@/voice/budget';
import { skipReasonLabels } from '@/voice/router';
import { voiceOverview } from '@/voice/server/sessions';
import { voiceProviderLabels } from '@/voice/types';
import { getPlan } from '@/modules/production/planner';
import { productionDate } from '@/modules/reservations/rules';
import { listReservations } from '@/modules/reservations/service';
import { reservationSourceLabels } from '@/modules/reservations/types';
import { getBakerySettings } from '@/modules/settings/repository';

export const metadata: Metadata = { title: 'Dashboard' };

export default async function DashboardPage() {
  await requireAdminPage();
  const settings = await getBakerySettings();
  const now = new Date();
  const today = localDateOf(now, settings.timezone);
  const tomorrow = addDays(today, 1);
  const [todayReservations, tomorrowReservations, plan, voice] = await Promise.all([
    listReservations({ date: today }),
    listReservations({ date: tomorrow, status: 'confirmed' }),
    getPlan(productionDate(settings, now)),
    voiceOverview(now),
  ]);

  const activeToday = todayReservations.filter((r) => r.status !== 'cancelled');
  const nowTime = localTimeOf(now, settings.timezone);
  const upcoming = [...todayReservations.filter((r) => r.status === 'confirmed' && r.pickupTime >= nowTime), ...tomorrowReservations].slice(0, 6);
  const plannedTotal = plan.lines.reduce((sum, l) => sum + l.finalQuantity, 0);
  const dayLine = voice.global.daily;
  const monthLine = voice.global.monthly;

  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" description={`Dnes je ${formatLocalDate(today)}`} />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <p className="text-sm text-muted">Rezervace na dnes</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums">{activeToday.length}</p>
        </Card>
        <Card>
          <p className="text-sm text-muted">Upéct pro {formatLocalDate(plan.date)}</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums">{plannedTotal} ks</p>
        </Card>
        <Card>
          <p className="text-sm text-muted">AI recepční</p>
          <p className="mt-1 font-medium">
            {!voice.settings.receptionistEnabled ? 'Vypnutá' : voice.effectiveProvider ? `Aktivní · ${voiceProviderLabels[voice.effectiveProvider].tier}` : 'Nedostupná'}
          </p>
          {voice.settings.receptionistEnabled && !voice.effectiveProvider && voice.skipped[0] && (
            <p className="text-xs text-muted">{skipReasonLabels[voice.skipped[0].reason]}</p>
          )}
          <p className="mt-2 text-xs text-muted">
            Rozpočet dnes {formatUsdMicros(committed(dayLine))} / {formatUsdMicros(dayLine.limitMicros)} · měsíc {formatUsdMicros(committed(monthLine))} /{' '}
            {formatUsdMicros(monthLine.limitMicros)}
          </p>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Nejbližší vyzvednutí</h2>
            <Link href="/admin/rezervace" className="text-sm text-accent hover:underline">
              Všechny rezervace
            </Link>
          </div>
          {upcoming.length === 0 ? (
            <EmptyState>Žádné nadcházející rezervace.</EmptyState>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {upcoming.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                  <Link href={`/admin/rezervace/${r.id}`} className="min-w-0 hover:underline">
                    <span className="font-medium tabular-nums">{r.pickupDate === today ? r.pickupTime : `zítra ${r.pickupTime}`}</span> · {r.customerName}
                    <span className="block truncate text-muted">{r.items.map((i) => `${i.quantity}× ${i.productName}`).join(', ')}</span>
                  </Link>
                  <Badge tone={r.source === 'voice' ? 'accent' : 'neutral'}>{reservationSourceLabels[r.source]}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Výroba pro {formatLocalDate(plan.date)}</h2>
            <Link href={`/admin/vyroba?date=${plan.date}`} className="text-sm text-accent hover:underline">
              Výrobní plán
            </Link>
          </div>
          {plan.lines.length === 0 ? (
            <EmptyState>Plán pro tento den zatím není spočítaný.</EmptyState>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-muted">
                <tr>
                  <th className="py-1 font-normal">Produkt</th>
                  <th className="py-1 text-right font-normal">Rezervováno</th>
                  <th className="py-1 text-right font-normal">Upéct</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {plan.lines.map((l) => (
                  <tr key={l.productId}>
                    <td className="py-1.5">{l.productName}</td>
                    <td className="py-1.5 text-right tabular-nums">{l.reserved}</td>
                    <td className="py-1.5 text-right font-medium tabular-nums">{l.finalQuantity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </div>
  );
}

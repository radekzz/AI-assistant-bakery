/**
 * Admin dashboard at `/admin`.
 * generateMetadata() - localized page title.
 * DashboardPage() - authorizes the admin and shows today's reservation count, the current production plan, AI receptionist status and budget, and upcoming pickups (today and tomorrow), in the UI language.
 * Notes: defense in depth, every admin page authorizes itself, not only the layout.
 */
import { requireAdminPage } from '@/modules/auth/admin';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui';
import { getMessages } from '@/i18n/server';
import { formatUsdMicros } from '@/lib/money';
import { addDays, formatLocalDate, localDateOf, localTimeOf } from '@/lib/time';
import { committed } from '@/voice/budget';
import { voiceOverview } from '@/voice/server/sessions';
import { getPlan } from '@/modules/production/planner';
import { productionDate } from '@/modules/reservations/rules';
import { listReservations } from '@/modules/reservations/service';
import { getBakerySettings } from '@/modules/settings/repository';
import { productNames } from '@/modules/products/repository';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).m.admin.meta.dashboard };
}

export default async function DashboardPage() {
  await requireAdminPage();
  const { locale, m } = await getMessages();
  const names = await productNames(locale);
  const t = m.admin.dashboard;
  const labels = m.admin.labels;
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
      <PageHeader title={t.title} description={t.today(formatLocalDate(today, locale))} />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <p className="text-sm text-muted">{t.reservationsToday}</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums">{activeToday.length}</p>
        </Card>
        <Card>
          <p className="text-sm text-muted">{t.bakeFor(formatLocalDate(plan.date, locale))}</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums">{m.common.units.pieces(plannedTotal)}</p>
        </Card>
        <Card>
          <p className="text-sm text-muted">{t.receptionist}</p>
          <p className="mt-1 font-medium">
            {!voice.settings.receptionistEnabled
              ? t.receptionistOff
              : voice.effectiveProvider
                ? t.receptionistActive(labels.provider[voice.effectiveProvider].tier)
                : t.receptionistUnavailable}
          </p>
          {voice.settings.receptionistEnabled && !voice.effectiveProvider && voice.skipped[0] && (
            <p className="text-xs text-muted">{labels.skipReason[voice.skipped[0].reason]}</p>
          )}
          <p className="mt-2 text-xs text-muted">
            {t.budget(
              formatUsdMicros(committed(dayLine), locale),
              formatUsdMicros(dayLine.limitMicros, locale),
              formatUsdMicros(committed(monthLine), locale),
              formatUsdMicros(monthLine.limitMicros, locale),
            )}
          </p>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">{t.upcoming}</h2>
            <Link href="/admin/rezervace" className="text-sm text-accent hover:underline">
              {t.allReservations}
            </Link>
          </div>
          {upcoming.length === 0 ? (
            <EmptyState>{t.noUpcoming}</EmptyState>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {upcoming.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                  <Link href={`/admin/rezervace/${r.id}`} className="min-w-0 hover:underline">
                    <span className="font-medium tabular-nums">{r.pickupDate === today ? r.pickupTime : t.tomorrowAt(r.pickupTime)}</span> · {r.customerName}
                    <span className="block truncate text-muted">{r.items.map((i) => `${i.quantity}× ${names.get(i.productId) ?? i.productName}`).join(', ')}</span>
                  </Link>
                  <Badge tone={r.source === 'voice' ? 'accent' : 'neutral'}>{labels.source[r.source]}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">{t.productionFor(formatLocalDate(plan.date, locale))}</h2>
            <Link href={`/admin/vyroba?date=${plan.date}`} className="text-sm text-accent hover:underline">
              {t.planLink}
            </Link>
          </div>
          {plan.lines.length === 0 ? (
            <EmptyState>{t.planMissing}</EmptyState>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-muted">
                <tr>
                  <th className="py-1 font-normal">{t.product}</th>
                  <th className="py-1 text-right font-normal">{t.reserved}</th>
                  <th className="py-1 text-right font-normal">{t.bake}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {plan.lines.map((l) => (
                  <tr key={l.productId}>
                    <td className="py-1.5">{names.get(l.productId) ?? l.productName}</td>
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

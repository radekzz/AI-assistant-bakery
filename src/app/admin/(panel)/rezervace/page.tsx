/**
 * Admin reservation list at `/admin/rezervace`.
 * generateMetadata() - localized page title.
 * ReservationsPage({ searchParams }) - authorizes the admin and lists reservations filtered by `searchParams.date` (YYYY-MM-DD; default all days, newest pickup date first), `status` and `source`, with labels in the UI language.
 * Notes: defense in depth, every admin page authorizes itself, not only the layout. `?date=all` from old links still means all days.
 */
import { requireAdminPage } from '@/modules/auth/admin';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { Badge, Button, buttonClass, Card, EmptyState, Input, PageHeader, Select } from '@/components/ui';
import { getMessages } from '@/i18n/server';
import { formatCzk } from '@/lib/money';
import { formatLocalDate, isLocalDate, localDateOf } from '@/lib/time';
import { listReservations } from '@/modules/reservations/service';
import type { ReservationSource, ReservationStatus } from '@/modules/reservations/types';
import { getBakerySettings } from '@/modules/settings/repository';
import { productNames } from '@/modules/products/repository';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).m.admin.meta.reservations };
}

const statusTone = { confirmed: 'success', cancelled: 'danger', collected: 'neutral', no_show: 'warning' } as const;

export default async function ReservationsPage({ searchParams }: PageProps<'/admin/rezervace'>) {
  await requireAdminPage();
  const { locale, m } = await getMessages();
  const names = await productNames(locale);
  const t = m.admin.reservations;
  const { status: statusLabels, source: sourceLabels } = m.admin.labels;
  const params = await searchParams;
  const settings = await getBakerySettings();
  const date = typeof params.date === 'string' && isLocalDate(params.date) ? params.date : undefined;
  const today = localDateOf(new Date(), settings.timezone);
  const status = typeof params.status === 'string' && params.status in statusLabels ? (params.status as ReservationStatus) : undefined;
  const source = typeof params.source === 'string' && params.source in sourceLabels ? (params.source as ReservationSource) : undefined;
  const reservations = await listReservations({ date, status, source });

  return (
    <div>
      <PageHeader
        title={t.title}
        description={date ? formatLocalDate(date, locale) : t.allDays}
        actions={
          <Link href="/admin/rezervace/nova" className={buttonClass('primary')}>
            <Plus className="size-4" aria-hidden /> {t.new}
          </Link>
        }
      />

      <form className="mb-4 flex flex-wrap items-end gap-3" method="get">
        <label className="text-sm">
          <span className="mb-1 block text-muted">{t.date}</span>
          <Input type="date" name="date" defaultValue={date ?? ''} className="w-44" />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-muted">{t.status}</span>
          <Select name="status" defaultValue={status ?? ''} className="w-40">
            <option value="">{t.all}</option>
            {Object.entries(statusLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-muted">{t.source}</span>
          <Select name="source" defaultValue={source ?? ''} className="w-40">
            <option value="">{t.all}</option>
            {Object.entries(sourceLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </label>
        <Button type="submit" variant="secondary">
          {t.filter}
        </Button>
        {date ? (
          <Link href="/admin/rezervace" className={buttonClass('ghost')}>
            {t.allDays}
          </Link>
        ) : (
          <Link href={`/admin/rezervace?date=${today}`} className={buttonClass('ghost')}>
            {t.today}
          </Link>
        )}
      </form>

      {reservations.length === 0 ? (
        <EmptyState>{t.empty}</EmptyState>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b border-line text-left text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">{t.pickup}</th>
                <th className="px-4 py-3 font-medium">{t.customer}</th>
                <th className="px-4 py-3 font-medium">{t.items}</th>
                <th className="px-4 py-3 text-right font-medium">{t.price}</th>
                <th className="px-4 py-3 font-medium">{t.source}</th>
                <th className="px-4 py-3 font-medium">{t.status}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {reservations.map((r) => (
                <tr key={r.id} className="hover:bg-canvas">
                  <td className="px-4 py-3 tabular-nums">
                    <Link href={`/admin/rezervace/${r.id}`} className="font-medium hover:underline">
                      {date
                        ? r.pickupTime
                        : `${r.pickupDate.slice(8, 10)}.${r.pickupDate.slice(5, 7)}.${r.pickupDate.slice(0, 4) === today.slice(0, 4) ? '' : r.pickupDate.slice(0, 4)} ${r.pickupTime}`}
                    </Link>
                    <span className="block font-mono text-xs text-muted">{r.code}</span>
                  </td>
                  <td className="px-4 py-3">
                    {r.customerName}
                    <span className="block text-xs text-muted">{r.customerPhone ?? r.customerEmail}</span>
                  </td>
                  <td className="px-4 py-3 text-muted">{r.items.map((i) => `${i.quantity}× ${names.get(i.productId) ?? i.productName}`).join(', ')}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatCzk(r.totalMinor, locale)}</td>
                  <td className="px-4 py-3">
                    <Badge tone={r.source === 'voice' ? 'accent' : 'neutral'}>{sourceLabels[r.source]}</Badge>
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={statusTone[r.status]}>{statusLabels[r.status]}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

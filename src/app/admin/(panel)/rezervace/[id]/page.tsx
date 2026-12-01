/**
 * Admin reservation detail page at `/admin/rezervace/[id]`.
 * ReservationDetailPage({ params, searchParams }) - authorizes the admin, loads the reservation by UUID `params.id` (404 otherwise), shows status, source, customer, items and total, and renders ReservationActions; `searchParams.created=1` shows a "created" alert.
 * Notes: defense in depth, every admin page authorizes itself, not only the layout.
 */
import { requireAdminPage } from '@/modules/auth/admin';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Alert, Badge, Card, PageHeader } from '@/components/ui';
import { formatCzk } from '@/lib/money';
import { formatDateTime, formatLocalDate } from '@/lib/time';
import { getBookableDates } from '@/modules/reservations/availability';
import { canCustomerModify } from '@/modules/reservations/rules';
import { getReservationById } from '@/modules/reservations/service';
import { reservationSourceLabels, reservationStatusLabels } from '@/modules/reservations/types';
import { getBakerySettings } from '@/modules/settings/repository';
import { ReservationActions } from './reservation-actions';

export const metadata: Metadata = { title: 'Detail rezervace' };

export default async function ReservationDetailPage({ params, searchParams }: PageProps<'/admin/rezervace/[id]'>) {
  await requireAdminPage();
  const { id } = await params;
  const query = await searchParams;
  const reservation = /^[0-9a-f-]{36}$/i.test(id) ? await getReservationById(id) : null;
  if (!reservation) notFound();
  const [settings, dates] = await Promise.all([getBakerySettings(), getBookableDates()]);
  const editable = canCustomerModify(reservation, settings, new Date());

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title={`Rezervace ${reservation.code}`} description={`Vytvořeno ${formatDateTime(reservation.createdAt, settings.timezone)}`} />
      {query.created === '1' && <Alert tone="success">Rezervace byla vytvořena.</Alert>}
      <Card className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Badge tone={reservation.status === 'confirmed' ? 'success' : reservation.status === 'cancelled' ? 'danger' : 'neutral'}>
            {reservationStatusLabels[reservation.status]}
          </Badge>
          <Badge tone={reservation.source === 'voice' ? 'accent' : 'neutral'}>{reservationSourceLabels[reservation.source]}</Badge>
        </div>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted">Vyzvednutí</dt>
            <dd className="capitalize">
              {formatLocalDate(reservation.pickupDate)} v {reservation.pickupTime}
            </dd>
          </div>
          <div>
            <dt className="text-muted">Zákazník</dt>
            <dd>
              {reservation.customerName}
              {reservation.customerPhone && ` · ${reservation.customerPhone}`}
              {reservation.customerEmail && (
                <span className="block text-muted">
                  {reservation.customerEmail} · {reservation.confirmationEmailSentAt ? 'potvrzení odesláno' : 'potvrzení zatím neodesláno'}
                </span>
              )}
            </dd>
          </div>
        </dl>
        <ul className="space-y-1 border-t border-line pt-3 text-sm">
          {reservation.items.map((item) => (
            <li key={item.productId} className="flex justify-between gap-4">
              <span>
                {item.quantity}× {item.productName} <span className="text-muted">à {formatCzk(item.unitPriceMinor)}</span>
              </span>
              <span>{formatCzk(item.unitPriceMinor * item.quantity)}</span>
            </li>
          ))}
        </ul>
        <p className="flex justify-between border-t border-line pt-3 font-semibold">
          <span>Celkem</span>
          <span>{formatCzk(reservation.totalMinor)}</span>
        </p>
      </Card>
      <ReservationActions
        id={reservation.id}
        status={reservation.status}
        editable={editable}
        dates={dates}
        initial={{
          pickupDate: reservation.pickupDate,
          pickupTime: reservation.pickupTime,
          items: Object.fromEntries(reservation.items.map((i) => [i.productId, i.quantity])),
          customerName: reservation.customerName,
          customerPhone: reservation.customerPhone,
        }}
      />
      <Link href="/admin/rezervace" className="text-sm text-accent hover:underline">
        ← Zpět na rezervace
      </Link>
    </div>
  );
}

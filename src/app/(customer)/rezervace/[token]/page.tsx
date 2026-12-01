/**
 * Customer reservation detail page at `/rezervace/[token]`.
 * ReservationDetailPage({ params }) - loads the reservation by access token `params.token` (404 if unknown), shows items and total, and renders ManageReservation while it can still be modified.
 * Notes: the "cancelled" alert is rendered by the page, not the client component, so it survives the refresh after cancelling.
 */
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Alert, Badge, buttonClass, Card } from '@/components/ui';
import { formatCzk } from '@/lib/money';
import { formatLocalDate } from '@/lib/time';
import { getBookableDates } from '@/modules/reservations/availability';
import { canCustomerModify } from '@/modules/reservations/rules';
import { getReservationByAccessToken } from '@/modules/reservations/service';
import { reservationStatusLabels } from '@/modules/reservations/types';
import { getBakerySettings } from '@/modules/settings/repository';
import { ManageReservation } from './manage';

export const metadata: Metadata = { title: 'Moje rezervace' };

export default async function ReservationDetailPage({ params }: PageProps<'/rezervace/[token]'>) {
  const { token } = await params;
  const reservation = await getReservationByAccessToken(token);
  if (!reservation) notFound();
  const [settings, dates] = await Promise.all([getBakerySettings(), getBookableDates()]);
  const modifiable = canCustomerModify(reservation, settings, new Date());

  return (
    <div className="max-w-2xl space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Rezervace {reservation.code}</h1>
        <Badge tone={reservation.status === 'cancelled' ? 'danger' : reservation.status === 'confirmed' ? 'success' : 'neutral'}>
          {reservationStatusLabels[reservation.status]}
        </Badge>
      </div>
      <Card className="space-y-3">
        <p className="text-sm capitalize">
          {formatLocalDate(reservation.pickupDate)} v {reservation.pickupTime} · <span className="normal-case">{reservation.customerName}</span>
        </p>
        <ul className="space-y-1 text-sm">
          {reservation.items.map((item) => (
            <li key={item.productId} className="flex justify-between gap-4">
              <span>
                {item.quantity}× {item.productName}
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
      {modifiable ? (
        <ManageReservation
          token={token}
          dates={dates}
          initial={{
            pickupDate: reservation.pickupDate,
            pickupTime: reservation.pickupTime,
            items: Object.fromEntries(reservation.items.map((i) => [i.productId, i.quantity])),
            customerName: reservation.customerName,
            customerPhone: reservation.customerPhone,
          }}
        />
      ) : reservation.status === 'cancelled' ? (
        <Alert tone="neutral">Rezervace je zrušená.</Alert>
      ) : (
        reservation.status === 'confirmed' && <p className="text-sm text-muted">Rezervace je po uzávěrce, změny už nejsou možné. V případě potřeby nám zavolejte.</p>
      )}
      <Link href="/" className={buttonClass('ghost')}>
        Zpět na úvod
      </Link>
    </div>
  );
}

/**
 * Customer reservation detail page at `/rezervace/[token]`.
 * generateMetadata() - page title in the visitor's language.
 * ReservationDetailPage({ params }) - loads the reservation by access token `params.token` (404 if unknown), shows items and total, and renders ManageReservation while it can still be modified.
 *   Texts, dates, prices and status follow the visitor's language; items show the product names from productNames(locale) (in Czech the name stored with the reservation).
 * Notes: the "cancelled" alert is rendered by the page, not the client component, so it survives the refresh after cancelling.
 */
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Alert, Badge, buttonClass, Card } from '@/components/ui';
import { getMessages } from '@/i18n/server';
import { formatCzk } from '@/lib/money';
import { formatLocalDate } from '@/lib/time';
import { getBookableDates } from '@/modules/reservations/availability';
import { canCustomerModify } from '@/modules/reservations/rules';
import { getReservationByAccessToken } from '@/modules/reservations/service';
import { productNames } from '@/modules/products/repository';
import { reservationStatusLabel } from '@/modules/reservations/types';
import { getBakerySettings } from '@/modules/settings/repository';
import { ManageReservation } from './manage';

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getMessages();
  return { title: m.customer.detail.metaTitle };
}

export default async function ReservationDetailPage({ params }: PageProps<'/rezervace/[token]'>) {
  const { token } = await params;
  const reservation = await getReservationByAccessToken(token);
  if (!reservation) notFound();
  const [settings, dates, { locale, m }] = await Promise.all([getBakerySettings(), getBookableDates(), getMessages()]);
  const t = m.customer.detail;
  const names = await productNames(locale);
  const itemName = (index: number) => names.get(reservation.items[index].productId) ?? reservation.items[index].productName;
  const modifiable = canCustomerModify(reservation, settings, new Date());

  return (
    <div className="max-w-2xl space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{t.title(reservation.code)}</h1>
        <Badge tone={reservation.status === 'cancelled' ? 'danger' : reservation.status === 'confirmed' ? 'success' : 'neutral'}>
          {reservationStatusLabel(reservation.status, locale)}
        </Badge>
      </div>
      <Card className="space-y-3">
        <p className="text-sm capitalize">
          {t.pickupAt(formatLocalDate(reservation.pickupDate, locale), reservation.pickupTime)} · <span className="normal-case">{reservation.customerName}</span>
        </p>
        <ul className="space-y-1 text-sm">
          {reservation.items.map((item, index) => (
            <li key={item.productId} className="flex justify-between gap-4">
              <span>
                {item.quantity}× {itemName(index)}
              </span>
              <span>{formatCzk(item.unitPriceMinor * item.quantity, locale)}</span>
            </li>
          ))}
        </ul>
        <p className="flex justify-between border-t border-line pt-3 font-semibold">
          <span>{t.total}</span>
          <span>{formatCzk(reservation.totalMinor, locale)}</span>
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
        <Alert tone="neutral">{t.cancelled}</Alert>
      ) : (
        reservation.status === 'confirmed' && <p className="text-sm text-muted">{t.locked}</p>
      )}
      <Link href="/" className={buttonClass('ghost')}>
        {t.backHome}
      </Link>
    </div>
  );
}

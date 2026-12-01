/**
 * Customer reservation page at `/rezervace`.
 * ReservationPage() - loads bookable dates and whether e-mail is configured, renders OnlineReservation.
 */
import type { Metadata } from 'next';
import { isMailConfigured } from '@/lib/mailer';
import { getBookableDates } from '@/modules/reservations/availability';
import { OnlineReservation } from './online-reservation';

export const metadata: Metadata = { title: 'Rezervace pečiva' };

export default async function ReservationPage() {
  const [dates, emailConfirmation] = await Promise.all([getBookableDates(), isMailConfigured().catch(() => false)]);
  return (
    <div className="max-w-2xl">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Rezervace pečiva</h1>
      <p className="mb-8 text-sm text-muted">Bez registrace. Zaplatíte až při vyzvednutí na prodejně.</p>
      <OnlineReservation dates={dates} emailConfirmation={emailConfirmation} />
    </div>
  );
}

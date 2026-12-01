/**
 * Customer reservation page at `/rezervace`.
 * generateMetadata() - page title in the visitor's language.
 * ReservationPage() - loads bookable dates and whether e-mail is configured, renders the localized heading and OnlineReservation.
 */
import type { Metadata } from 'next';
import { getMessages } from '@/i18n/server';
import { isMailConfigured } from '@/lib/mailer';
import { getBookableDates } from '@/modules/reservations/availability';
import { OnlineReservation } from './online-reservation';

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getMessages();
  return { title: m.customer.reservation.title };
}

export default async function ReservationPage() {
  const [dates, emailConfirmation, { m }] = await Promise.all([getBookableDates(), isMailConfigured().catch(() => false), getMessages()]);
  return (
    <div className="max-w-2xl">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">{m.customer.reservation.title}</h1>
      <p className="mb-8 text-sm text-muted">{m.customer.reservation.intro}</p>
      <OnlineReservation dates={dates} emailConfirmation={emailConfirmation} />
    </div>
  );
}

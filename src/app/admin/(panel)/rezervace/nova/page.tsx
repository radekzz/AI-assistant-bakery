/**
 * Admin new reservation page at `/admin/rezervace/nova`.
 * generateMetadata() - localized page title.
 * NewReservationPage() - authorizes the admin and renders ManualReservation with bookable dates.
 * Notes: defense in depth, every admin page authorizes itself, not only the layout.
 */
import { requireAdminPage } from '@/modules/auth/admin';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { getMessages } from '@/i18n/server';
import { getBookableDates } from '@/modules/reservations/availability';
import { ManualReservation } from './manual-reservation';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).m.admin.meta.newReservation };
}

export default async function NewReservationPage() {
  await requireAdminPage();
  const { m } = await getMessages();
  return (
    <div className="max-w-2xl">
      <PageHeader title={m.admin.newReservation.title} description={m.admin.newReservation.description} />
      <ManualReservation dates={await getBookableDates()} />
    </div>
  );
}

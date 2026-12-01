/**
 * Admin new reservation page at `/admin/rezervace/nova`.
 * NewReservationPage() - authorizes the admin and renders ManualReservation with bookable dates.
 * Notes: defense in depth, every admin page authorizes itself, not only the layout.
 */
import { requireAdminPage } from '@/modules/auth/admin';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { getBookableDates } from '@/modules/reservations/availability';
import { ManualReservation } from './manual-reservation';

export const metadata: Metadata = { title: 'Nová rezervace' };

export default async function NewReservationPage() {
  await requireAdminPage();
  return (
    <div className="max-w-2xl">
      <PageHeader title="Nová rezervace" description="Ruční zadání, například z telefonu nebo na prodejně." />
      <ManualReservation dates={await getBookableDates()} />
    </div>
  );
}

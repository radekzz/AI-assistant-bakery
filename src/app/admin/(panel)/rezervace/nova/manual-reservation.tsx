/**
 * Client component for creating a manual (staff) reservation.
 * ManualReservation({ dates }) - runs ReservationWizard with the admin actions and navigates to the new reservation detail with `?created=1`.
 */
'use client';
import { useRouter } from 'next/navigation';
import { ReservationWizard } from '@/components/reservation-wizard';
import { adminAvailabilityAction, adminQuoteAction, createManualReservationAction } from '../../../actions';

export function ManualReservation({ dates }: { dates: string[] }) {
  const router = useRouter();
  return (
    <ReservationWizard
      dates={dates}
      mode="create"
      availability={adminAvailabilityAction}
      quote={adminQuoteAction}
      submit={createManualReservationAction}
      submitLabel="Vytvořit rezervaci"
      onDone={(result) => router.push(`/admin/rezervace/${(result as { id: string }).id}?created=1`)}
    />
  );
}

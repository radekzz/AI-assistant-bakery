/**
 * Client component for creating a manual (staff) reservation.
 * ManualReservation({ dates }) - runs ReservationWizard with the admin actions and navigates to the new reservation detail with `?created=1`; submit label in the UI language.
 */
'use client';
import { useRouter } from 'next/navigation';
import { ReservationWizard } from '@/components/reservation-wizard';
import { useI18n } from '@/i18n/client';
import { adminAvailabilityAction, adminQuoteAction, createManualReservationAction } from '../../../actions';

export function ManualReservation({ dates }: { dates: string[] }) {
  const router = useRouter();
  const { m } = useI18n();
  return (
    <ReservationWizard
      dates={dates}
      mode="create"
      availability={adminAvailabilityAction}
      quote={adminQuoteAction}
      submit={createManualReservationAction}
      submitLabel={m.admin.newReservation.submit}
      onDone={(result) => router.push(`/admin/rezervace/${(result as { id: string }).id}?created=1`)}
    />
  );
}

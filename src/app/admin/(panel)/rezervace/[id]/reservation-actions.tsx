/**
 * Client component with staff actions on a reservation.
 * ReservationActions({ id, status, editable, dates, initial }) - for confirmed reservations: mark collected / no-show, cancel (with confirmation) and, while `editable` (before cutoff), edit via ReservationWizard; renders nothing for other statuses. Texts follow the UI language.
 */
'use client';
import { useCallback, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Alert, Button } from '@/components/ui';
import { useI18n } from '@/i18n/client';
import { ReservationWizard, type WizardSubmit } from '@/components/reservation-wizard';
import type { ReservationStatus } from '@/modules/reservations/types';
import { adminAvailabilityAction, adminQuoteAction, cancelReservationAdminAction, markReservationAction, updateReservationAdminAction } from '../../../actions';

interface Props {
  id: string;
  status: ReservationStatus;
  editable: boolean;
  dates: string[];
  initial: { pickupDate: string; pickupTime: string; items: Record<string, number>; customerName: string; customerPhone: string | null };
}

export function ReservationActions({ id, status, editable, dates, initial }: Props) {
  const router = useRouter();
  const { m } = useI18n();
  const t = m.admin.reservationActions;
  const [editing, setEditing] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const availability = useCallback((date: string) => adminAvailabilityAction(date, id), [id]);
  const quote = useCallback((items: { productId: string; quantity: number }[]) => adminQuoteAction(items, id), [id]);
  const submit = useCallback(
    (input: WizardSubmit) => updateReservationAdminAction(id, { pickupDate: input.pickupDate, pickupTime: input.pickupTime, items: input.items }),
    [id],
  );

  function run(action: () => Promise<{ ok: boolean; error?: { message: string } }>) {
    start(async () => {
      const result = await action();
      setError(result.ok ? null : (result.error?.message ?? m.admin.errors.generic));
      setConfirmCancel(false);
      router.refresh();
    });
  }

  if (status !== 'confirmed') return null;

  if (editing) {
    return (
      <div className="space-y-4">
        <h2 className="font-semibold">{t.editTitle}</h2>
        <ReservationWizard
          dates={dates}
          mode="edit"
          initial={initial}
          availability={availability}
          quote={quote}
          submit={submit}
          submitLabel={t.saveChanges}
          onDone={() => {
            setEditing(false);
            router.refresh();
          }}
        />
        <Button variant="ghost" onClick={() => setEditing(false)}>
          {t.cancelEdit}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="flex flex-wrap gap-3">
        <Button disabled={pending} onClick={() => run(() => markReservationAction(id, 'collected'))}>
          {t.collected}
        </Button>
        <Button variant="secondary" disabled={pending} onClick={() => run(() => markReservationAction(id, 'no_show'))}>
          {t.noShow}
        </Button>
        {editable && (
          <Button variant="secondary" disabled={pending} onClick={() => setEditing(true)}>
            {t.edit}
          </Button>
        )}
        {confirmCancel ? (
          <>
            <Button variant="danger" disabled={pending} onClick={() => run(() => cancelReservationAdminAction(id))}>
              {t.confirmCancel}
            </Button>
            <Button variant="ghost" onClick={() => setConfirmCancel(false)}>
              {t.no}
            </Button>
          </>
        ) : (
          <Button variant="danger" disabled={pending} onClick={() => setConfirmCancel(true)}>
            {t.cancel}
          </Button>
        )}
      </div>
      {!editable && <p className="text-xs text-muted">{t.locked}</p>}
    </div>
  );
}

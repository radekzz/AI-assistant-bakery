/**
 * Client component for managing an existing reservation via its access token (customer side).
 * ManageReservation({ token, dates, initial }) - edits the reservation through ReservationWizard or cancels it; `token` is the access token, `dates` the bookable dates, `initial` the current pickup date/time, items and contact.
 * Texts follow the current UI language (useI18n).
 * Notes: after a successful cancel the page itself (not this component) shows the cancelled state after router.refresh().
 */
'use client';
import { useCallback, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Alert, Button } from '@/components/ui';
import { ReservationWizard, type WizardSubmit } from '@/components/reservation-wizard';
import { useI18n } from '@/i18n/client';
import { availabilityAction, cancelReservationAction, quoteAction, updateReservationAction } from '../actions';

interface Props {
  token: string;
  dates: string[];
  initial: { pickupDate: string; pickupTime: string; items: Record<string, number>; customerName: string; customerPhone: string | null };
}

export function ManageReservation({ token, dates, initial }: Props) {
  const t = useI18n().m.customer.manage;
  const router = useRouter();
  const [mode, setMode] = useState<'view' | 'edit' | 'confirm-cancel'>('view');
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const availability = useCallback((date: string) => availabilityAction(date, token), [token]);
  const quote = useCallback((items: { productId: string; quantity: number }[]) => quoteAction(items, token), [token]);
  const submit = useCallback(
    (input: WizardSubmit) => updateReservationAction(token, { pickupDate: input.pickupDate, pickupTime: input.pickupTime, items: input.items }),
    [token],
  );

  if (mode === 'edit') {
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
            setMode('view');
            setMessage({ tone: 'success', text: t.saved });
            router.refresh();
          }}
        />
        <Button variant="ghost" onClick={() => setMode('view')}>
          {t.cancelEdit}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {message && <Alert tone={message.tone}>{message.text}</Alert>}
      {mode === 'confirm-cancel' ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm">{t.confirmCancel}</span>
          <Button
            variant="danger"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await cancelReservationAction(token);
                setMode('view');
                if (!result.ok) setMessage({ tone: 'danger', text: result.error.message });
                router.refresh();
              })
            }
          >
            {t.yesCancel}
          </Button>
          <Button variant="ghost" onClick={() => setMode('view')}>
            {t.no}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={() => setMode('edit')}>
            {t.edit}
          </Button>
          <Button variant="danger" onClick={() => setMode('confirm-cancel')}>
            {t.cancelReservation}
          </Button>
        </div>
      )}
    </div>
  );
}

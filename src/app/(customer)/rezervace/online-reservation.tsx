/**
 * Client component for the online reservation flow on `/rezervace`.
 * OnlineReservation({ dates, emailConfirmation }) - runs ReservationWizard with the customer server actions, then shows the confirmation with code and manage link; `dates` are bookable dates, `emailConfirmation` says whether a confirmation e-mail is sent. Texts, dates and prices follow the current UI language; the current locale is sent with the reservation.
 */
'use client';
import { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { buttonClass, Card } from '@/components/ui';
import { ReservationWizard, type WizardSubmit } from '@/components/reservation-wizard';
import { useI18n } from '@/i18n/client';
import { formatCzk } from '@/lib/money';
import { formatLocalDate } from '@/lib/time';
import { availabilityAction, createReservationAction, quoteAction, type CreatedSummary } from './actions';

export function OnlineReservation({ dates, emailConfirmation }: { dates: string[]; emailConfirmation: boolean }) {
  const { locale, m } = useI18n();
  const t = m.customer.confirmation;
  const [created, setCreated] = useState<CreatedSummary | null>(null);

  if (created) {
    const manageUrl = `/rezervace/${created.token}`;
    return (
      <Card className="space-y-4">
        <div className="flex items-center gap-3 text-success">
          <CheckCircle2 className="size-6" aria-hidden />
          <h2 className="text-lg font-semibold">{t.title}</h2>
        </div>
        <div>
          <p className="text-sm text-muted">{t.code}</p>
          <p className="font-mono text-3xl font-semibold tracking-[0.2em]" data-testid="reservation-code">
            {created.code}
          </p>
        </div>
        <p className="text-sm capitalize">
          {t.pickupAt(formatLocalDate(created.pickupDate, locale), created.pickupTime)} · <span className="normal-case">{formatCzk(created.totalMinor, locale)}</span>
        </p>
        <p className="text-sm text-muted">
          {created.email ? (
            <>
              {t.emailSentBefore} <strong className="text-ink">{created.email}</strong>
              {t.emailSentAfter}
            </>
          ) : (
            t.noEmail
          )}{' '}
          {t.lookupHint}
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href={manageUrl} className={buttonClass('secondary')}>
            {t.manage}
          </Link>
          <Link href="/" className={buttonClass('ghost')}>
            {t.backHome}
          </Link>
        </div>
      </Card>
    );
  }

  return (
    <ReservationWizard
      dates={dates}
      mode="create"
      requireEmail
      emailHint={emailConfirmation ? undefined : m.customer.reservation.emailHintNoConfirmation}
      availability={availabilityAction}
      quote={quoteAction}
      submit={(input: WizardSubmit) => createReservationAction({ ...input, locale })}
      onDone={(result) => setCreated(result as CreatedSummary)}
    />
  );
}

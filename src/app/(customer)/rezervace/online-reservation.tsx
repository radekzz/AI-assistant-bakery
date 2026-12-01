/**
 * Client component for the online reservation flow on `/rezervace`.
 * OnlineReservation({ dates, emailConfirmation }) - runs ReservationWizard with the customer server actions, then shows the confirmation with code and manage link; `dates` are bookable dates, `emailConfirmation` says whether a confirmation e-mail is sent.
 */
'use client';
import { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { buttonClass, Card } from '@/components/ui';
import { ReservationWizard } from '@/components/reservation-wizard';
import { formatCzk } from '@/lib/money';
import { formatLocalDate } from '@/lib/time';
import { availabilityAction, createReservationAction, quoteAction, type CreatedSummary } from './actions';

export function OnlineReservation({ dates, emailConfirmation }: { dates: string[]; emailConfirmation: boolean }) {
  const [created, setCreated] = useState<CreatedSummary | null>(null);

  if (created) {
    const manageUrl = `/rezervace/${created.token}`;
    return (
      <Card className="space-y-4">
        <div className="flex items-center gap-3 text-success">
          <CheckCircle2 className="size-6" aria-hidden />
          <h2 className="text-lg font-semibold">Rezervace je potvrzená</h2>
        </div>
        <div>
          <p className="text-sm text-muted">Rezervační kód</p>
          <p className="font-mono text-3xl font-semibold tracking-[0.2em]" data-testid="reservation-code">
            {created.code}
          </p>
        </div>
        <p className="text-sm capitalize">
          {formatLocalDate(created.pickupDate)} v {created.pickupTime} · <span className="normal-case">{formatCzk(created.totalMinor)}</span>
        </p>
        <p className="text-sm text-muted">
          {created.email ? (
            <>
              Potvrzení s kódem a odkazem pro změnu nebo zrušení posíláme na <strong className="text-ink">{created.email}</strong>. Pokud nedorazí, zkontrolujte
              složku nevyžádané pošty.
            </>
          ) : (
            'Uložte si rezervační kód a odkaz pro změnu nebo zrušení rezervace.'
          )}{' '}
          Rezervaci dohledáte i podle kódu a e-mailu v sekci Moje rezervace.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href={manageUrl} className={buttonClass('secondary')}>
            Spravovat rezervaci
          </Link>
          <Link href="/" className={buttonClass('ghost')}>
            Zpět na úvod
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
      emailHint={emailConfirmation ? undefined : 'Podle e-mailu a kódu rezervaci později dohledáte.'}
      availability={availabilityAction}
      quote={quoteAction}
      submit={createReservationAction}
      onDone={(result) => setCreated(result as CreatedSummary)}
    />
  );
}

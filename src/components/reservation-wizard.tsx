/**
 * Client multi-step reservation form (day, products, time, contact, review) used by the customer website and by staff (manual reservations and edits).
 * ReservationWizard(props) - `dates` bookable dates; `mode` create | edit (edit skips the contact step); `initial` current values; `availability(date)`, `quote(items)`, `submit(input)` server actions; `onDone(result)` after success; `submitLabel`; `requireEmail` (online customers must give an e-mail, the confirmation with the code goes there); `emailHint` overrides the e-mail hint.
 * WizardSubmit - payload passed to `submit`.
 * Notes: it only displays what the server returns (availability, slots and prices are all server-side). One idempotency key per form instance, so a double click or a retry never creates a second reservation.
 */
'use client';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { Minus, Plus } from 'lucide-react';
import { Alert, Button, Card, Field, Input, Select, cx } from '@/components/ui';
import { formatCzk } from '@/lib/money';
import { formatLocalDate } from '@/lib/time';
import type { Result } from '@/lib/errors';
import type { DayAvailability } from '@/modules/reservations/availability';

type Items = Record<string, number>;

export interface WizardSubmit {
  pickupDate: string;
  pickupTime: string;
  items: { productId: string; quantity: number }[];
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  idempotencyKey: string;
}

interface Quote {
  lines: { productName: string; quantity: number; lineTotalMinor: number }[];
  totalMinor: number;
}

interface Props {
  dates: string[];
  mode: 'create' | 'edit';
  initial?: { pickupDate: string; pickupTime: string; items: Items; customerName: string; customerPhone: string | null; customerEmail?: string | null };
  availability: (date: string) => Promise<Result<DayAvailability>>;
  quote: (items: { productId: string; quantity: number }[]) => Promise<Result<Quote>>;
  submit: (input: WizardSubmit) => Promise<Result<unknown>>;
  onDone: (result: unknown) => void;
  submitLabel?: string;
  requireEmail?: boolean;
  emailHint?: string;
}

const steps = ['Den', 'Pečivo', 'Čas', 'Kontakt', 'Kontrola'] as const;

export function ReservationWizard({ dates, mode, initial, availability, quote, submit, onDone, submitLabel, requireEmail = false, emailHint }: Props) {
  const [step, setStep] = useState(0);
  const [date, setDate] = useState(initial?.pickupDate ?? '');
  const [day, setDay] = useState<DayAvailability | null>(null);
  const [items, setItems] = useState<Items>(initial?.items ?? {});
  const [time, setTime] = useState(initial?.pickupTime ?? '');
  const [name, setName] = useState(initial?.customerName ?? '');
  const [phone, setPhone] = useState(initial?.customerPhone ?? '');
  const [email, setEmail] = useState(initial?.customerEmail ?? '');
  const [review, setReview] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  const selected = useMemo(() => Object.entries(items).filter(([, q]) => q > 0).map(([productId, quantity]) => ({ productId, quantity })), [items]);
  const dateOptions = useMemo(() => (initial && !dates.includes(initial.pickupDate) ? [initial.pickupDate, ...dates] : dates), [dates, initial]);

  useEffect(() => {
    if (!date) return;
    let cancelled = false;
    startTransition(async () => {
      const result = await availability(date);
      if (cancelled) return;
      if (result.ok) {
        setDay(result.data);
        setError(result.data.bookable ? null : result.data.reason);
      } else setError(result.error.message);
    });
    return () => {
      cancelled = true;
    };
  }, [date, availability]);

  function next() {
    setError(null);
    if (step === 0 && !day?.bookable) return setError('Vyberte den, na který lze rezervovat.');
    if (step === 1) {
      if (selected.length === 0) return setError('Vyberte alespoň jeden produkt.');
      const over = selected.find((s) => s.quantity > (day?.products.find((p) => p.id === s.productId)?.available ?? 0));
      if (over) return setError('Některé množství přesahuje dostupnost.');
    }
    if (step === 2 && !day?.slots.includes(time)) return setError('Vyberte čas vyzvednutí.');
    if (step === 3 && name.trim().length < 2) return setError('Vyplňte jméno.');
    if (step === 3 && phone.trim() !== '' && phone.replace(/\D/g, '').length < 9) return setError('Zadejte platné telefonní číslo.');
    if (step === 3 && phone.trim() === '' && email.trim() === '') return setError(requireEmail ? 'Zadejte e-mail.' : 'Zadejte e-mail nebo telefon.');
    if (step === 3 && (requireEmail || email.trim() !== '') && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setError('Zadejte platný e-mail.');
    if (step === 3 || (step === 2 && mode === 'edit')) {
      startTransition(async () => {
        const result = await quote(selected);
        if (!result.ok) return setError(result.error.message);
        setReview(result.data);
        setStep(4);
      });
      return;
    }
    setStep(step + 1);
  }

  function confirm() {
    setError(null);
    startTransition(async () => {
      const result = await submit({ pickupDate: date, pickupTime: time, items: selected, customerName: name, customerPhone: phone, customerEmail: email.trim(), idempotencyKey });
      if (!result.ok) {
        setError(result.error.message);
        if (result.error.code === 'CAPACITY_EXCEEDED' || result.error.code === 'CUTOFF_PASSED') setStep(result.error.code === 'CUTOFF_PASSED' ? 0 : 1);
        return;
      }
      onDone(result.data);
    });
  }

  const visibleSteps = mode === 'edit' ? steps.filter((s) => s !== 'Kontakt') : steps;

  return (
    <div className="space-y-6">
      <ol className="flex flex-wrap gap-2 text-xs" aria-label="Kroky rezervace">
        {visibleSteps.map((label) => {
          const index = steps.indexOf(label);
          return (
            <li key={label} aria-current={index === step ? 'step' : undefined} className={cx('rounded-full border px-3 py-1', index === step ? 'border-accent bg-accent-soft text-accent-strong' : index < step ? 'border-line text-ink' : 'border-line text-muted')}>
              {label}
            </li>
          );
        })}
      </ol>

      {step === 0 && (
        <fieldset className="space-y-3">
          <legend className="mb-2 font-medium">Kdy si pečivo vyzvednete?</legend>
          {dateOptions.length === 0 && <Alert tone="warning">V nejbližších dnech nejsou rezervace možné.</Alert>}
          <div className="grid gap-2 sm:grid-cols-3">
            {dateOptions.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDate(d)}
                aria-pressed={date === d}
                className={cx('rounded-lg border px-3 py-2.5 text-left text-sm capitalize transition-colors', date === d ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:border-accent/50')}
              >
                {formatLocalDate(d)}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {step === 1 && day && (
        <fieldset>
          <legend className="mb-3 font-medium capitalize">Pečivo na {formatLocalDate(date)}</legend>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {day.products.map((p) => {
              const quantity = items[p.id] ?? 0;
              const max = Math.min(p.available, 500);
              return (
                <li key={p.id} className="flex items-center justify-between gap-4 px-4 py-3">
                  <div className="min-w-0">
                    <p className="font-medium">{p.name}</p>
                    <p className="text-sm text-muted">
                      {formatCzk(p.priceMinor)} · {p.available > 0 ? `k dispozici ${p.available} ks` : 'vyprodáno'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button type="button" variant="secondary" size="sm" aria-label={`Méně – ${p.name}`} disabled={quantity === 0} onClick={() => setItems({ ...items, [p.id]: quantity - 1 })}>
                      <Minus className="size-4" aria-hidden />
                    </Button>
                    <Input
                      aria-label={`Počet – ${p.name}`}
                      inputMode="numeric"
                      className="w-16 text-center"
                      value={quantity}
                      onChange={(e) => setItems({ ...items, [p.id]: Math.max(0, Math.min(max, Number(e.target.value.replace(/\D/g, '')) || 0)) })}
                    />
                    <Button type="button" variant="secondary" size="sm" aria-label={`Více – ${p.name}`} disabled={quantity >= max} onClick={() => setItems({ ...items, [p.id]: quantity + 1 })}>
                      <Plus className="size-4" aria-hidden />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}

      {step === 2 && day && (
        <Field label="Čas vyzvednutí" htmlFor="pickup-time">
          <Select id="pickup-time" value={time} onChange={(e) => setTime(e.target.value)} className="max-w-48">
            <option value="">Vyberte čas</option>
            {day.slots.map((slot) => (
              <option key={slot} value={slot}>
                {slot}
              </option>
            ))}
          </Select>
        </Field>
      )}

      {step === 3 && (
        <div className="grid max-w-md gap-4">
          <Field label="Jméno" htmlFor="customer-name">
            <Input id="customer-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </Field>
          <Field
            label="E-mail"
            htmlFor="customer-email"
            hint={emailHint ?? (requireEmail ? 'Pošleme na něj potvrzení s rezervačním kódem a odkazem pro změnu.' : 'Vyplňte e-mail nebo telefon. Na e-mail přijde potvrzení s kódem.')}
          >
            <Input id="customer-email" type="email" autoComplete="email" placeholder="jana@example.cz" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} />
          </Field>
          <Field label={requireEmail ? 'Telefon (nepovinný)' : 'Telefon'} htmlFor="customer-phone" hint={requireEmail ? 'Jen pro případ, že bychom vás potřebovali kontaktovat.' : undefined}>
            <Input id="customer-phone" type="tel" autoComplete="tel" placeholder="777 123 456" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} />
          </Field>
        </div>
      )}

      {step === 4 && review && (
        <Card className="space-y-3">
          <p className="text-sm capitalize text-muted">
            {formatLocalDate(date)}, vyzvednutí v {time}
            {mode === 'create' && (
              <span className="normal-case">
                {' '}
                · {[name, phone.trim(), email.trim()].filter(Boolean).join(', ')}
              </span>
            )}
          </p>
          <ul className="space-y-1 text-sm">
            {review.lines.map((line) => (
              <li key={line.productName} className="flex justify-between gap-4">
                <span>
                  {line.quantity}× {line.productName}
                </span>
                <span>{formatCzk(line.lineTotalMinor)}</span>
              </li>
            ))}
          </ul>
          <p className="flex justify-between border-t border-line pt-3 font-semibold">
            <span>Celkem k úhradě při vyzvednutí</span>
            <span>{formatCzk(review.totalMinor)}</span>
          </p>
        </Card>
      )}

      {error && <Alert tone="danger">{error}</Alert>}

      <div className="flex flex-wrap gap-3">
        {step > 0 && (
          <Button type="button" variant="secondary" disabled={pending} onClick={() => setStep(mode === 'edit' && step === 4 ? 2 : step - 1)}>
            Zpět
          </Button>
        )}
        {step < 4 ? (
          <Button type="button" disabled={pending || (step === 0 && !day?.bookable)} onClick={next}>
            {pending ? 'Načítám…' : 'Pokračovat'}
          </Button>
        ) : (
          <Button type="button" disabled={pending} onClick={confirm}>
            {pending ? 'Ukládám…' : (submitLabel ?? 'Potvrdit rezervaci')}
          </Button>
        )}
      </div>
    </div>
  );
}

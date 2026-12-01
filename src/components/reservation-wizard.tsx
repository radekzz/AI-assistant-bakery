/**
 * Client multi-step reservation form (day, products, time, contact, review) used by the customer website and by staff (manual reservations and edits).
 * ReservationWizard(props) - `dates` bookable dates; `mode` create | edit (edit skips the contact step); `initial` current values; `availability(date)`, `quote(items)`, `submit(input)` server actions; `onDone(result)` after success; `submitLabel`; `requireEmail` (online customers must give an e-mail, the confirmation with the code goes there); `emailHint` overrides the e-mail hint.
 * Texts, dates and prices follow the current UI language (useI18n); product names and server messages are shown as the server actions return them.
 * WizardSubmit - payload passed to `submit`.
 * Notes: it only displays what the server returns (availability, slots and prices are all server-side). One idempotency key per form instance, so a double click or a retry never creates a second reservation.
 */
'use client';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { Minus, Plus } from 'lucide-react';
import { Alert, Button, Card, Field, Input, Select, cx } from '@/components/ui';
import { useI18n } from '@/i18n/client';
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

const steps = ['day', 'products', 'time', 'contact', 'review'] as const;

export function ReservationWizard({ dates, mode, initial, availability, quote, submit, onDone, submitLabel, requireEmail = false, emailHint }: Props) {
  const { locale, m } = useI18n();
  const t = m.customer.wizard;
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
    if (step === 0 && !day?.bookable) return setError(t.errors.chooseDay);
    if (step === 1) {
      if (selected.length === 0) return setError(t.errors.chooseProduct);
      const over = selected.find((s) => s.quantity > (day?.products.find((p) => p.id === s.productId)?.available ?? 0));
      if (over) return setError(t.errors.overAvailability);
    }
    if (step === 2 && !day?.slots.includes(time)) return setError(t.errors.chooseTime);
    if (step === 3 && name.trim().length < 2) return setError(t.errors.name);
    if (step === 3 && phone.trim() !== '' && phone.replace(/\D/g, '').length < 9) return setError(t.errors.phone);
    if (step === 3 && phone.trim() === '' && email.trim() === '') return setError(requireEmail ? t.errors.emailRequired : t.errors.emailOrPhone);
    if (step === 3 && (requireEmail || email.trim() !== '') && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setError(t.errors.emailInvalid);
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

  const visibleSteps = mode === 'edit' ? steps.filter((s) => s !== 'contact') : steps;

  return (
    <div className="space-y-6">
      <ol className="flex flex-wrap gap-2 text-xs" aria-label={t.stepsLabel}>
        {visibleSteps.map((key) => {
          const index = steps.indexOf(key);
          return (
            <li key={key} aria-current={index === step ? 'step' : undefined} className={cx('rounded-full border px-3 py-1', index === step ? 'border-accent bg-accent-soft text-accent-strong' : index < step ? 'border-line text-ink' : 'border-line text-muted')}>
              {t.steps[key]}
            </li>
          );
        })}
      </ol>

      {step === 0 && (
        <fieldset className="space-y-3">
          <legend className="mb-2 font-medium">{t.dayLegend}</legend>
          {dateOptions.length === 0 && <Alert tone="warning">{t.noDates}</Alert>}
          <div className="grid gap-2 sm:grid-cols-3">
            {dateOptions.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDate(d)}
                data-date={d}
                aria-pressed={date === d}
                className={cx('rounded-lg border px-3 py-2.5 text-left text-sm capitalize transition-colors', date === d ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:border-accent/50')}
              >
                {formatLocalDate(d, locale)}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {step === 1 && day && (
        <fieldset>
          <legend className="mb-3 font-medium capitalize">{t.productsLegend(formatLocalDate(date, locale))}</legend>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {day.products.map((p) => {
              const quantity = items[p.id] ?? 0;
              const max = Math.min(p.available, 500);
              return (
                <li key={p.id} className="flex items-center justify-between gap-4 px-4 py-3">
                  <div className="min-w-0">
                    <p className="font-medium">{p.name}</p>
                    <p className="text-sm text-muted">
                      {formatCzk(p.priceMinor, locale)} · {p.available > 0 ? t.available(p.available) : t.soldOut}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button type="button" variant="secondary" size="sm" aria-label={t.less(p.name)} disabled={quantity === 0} onClick={() => setItems({ ...items, [p.id]: quantity - 1 })}>
                      <Minus className="size-4" aria-hidden />
                    </Button>
                    <Input
                      aria-label={t.quantity(p.name)}
                      inputMode="numeric"
                      className="w-16 text-center"
                      value={quantity}
                      onChange={(e) => setItems({ ...items, [p.id]: Math.max(0, Math.min(max, Number(e.target.value.replace(/\D/g, '')) || 0)) })}
                    />
                    <Button type="button" variant="secondary" size="sm" aria-label={t.more(p.name)} disabled={quantity >= max} onClick={() => setItems({ ...items, [p.id]: quantity + 1 })}>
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
        <Field label={t.pickupTime} htmlFor="pickup-time">
          <Select id="pickup-time" value={time} onChange={(e) => setTime(e.target.value)} className="max-w-48">
            <option value="">{t.chooseTime}</option>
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
          <Field label={t.name} htmlFor="customer-name">
            <Input id="customer-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </Field>
          <Field
            label={t.email}
            htmlFor="customer-email"
            hint={emailHint ?? (requireEmail ? t.emailHintRequired : t.emailHintOptional)}
          >
            <Input id="customer-email" type="email" autoComplete="email" placeholder={t.emailPlaceholder} value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} />
          </Field>
          <Field label={requireEmail ? t.phoneOptional : t.phone} htmlFor="customer-phone" hint={requireEmail ? t.phoneHint : undefined}>
            <Input id="customer-phone" type="tel" autoComplete="tel" placeholder={t.phonePlaceholder} value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} />
          </Field>
        </div>
      )}

      {step === 4 && review && (
        <Card className="space-y-3">
          <p className="text-sm capitalize text-muted">
            {t.reviewPickup(formatLocalDate(date, locale), time)}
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
                <span>{formatCzk(line.lineTotalMinor, locale)}</span>
              </li>
            ))}
          </ul>
          <p className="flex justify-between border-t border-line pt-3 font-semibold">
            <span>{t.totalAtPickup}</span>
            <span>{formatCzk(review.totalMinor, locale)}</span>
          </p>
        </Card>
      )}

      {error && <Alert tone="danger">{error}</Alert>}

      <div className="flex flex-wrap gap-3">
        {step > 0 && (
          <Button type="button" variant="secondary" disabled={pending} onClick={() => setStep(mode === 'edit' && step === 4 ? 2 : step - 1)}>
            {m.common.actions.back}
          </Button>
        )}
        {step < 4 ? (
          <Button type="button" disabled={pending || (step === 0 && !day?.bookable)} onClick={next}>
            {pending ? m.common.states.loading : m.common.actions.continue}
          </Button>
        ) : (
          <Button type="button" disabled={pending} onClick={confirm}>
            {pending ? m.common.actions.saving : (submitLabel ?? t.confirm)}
          </Button>
        )}
      </div>
    </div>
  );
}

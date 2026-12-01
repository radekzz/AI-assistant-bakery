/**
 * Client controls for the production plan page.
 * DatePicker({ date, min, max }) - date input navigating to `/admin/vyroba?date=...`.
 * RecalculateButton({ date, disabled }) - requests plan recalculation via recalculateAction.
 * PrintButton() - prints the page.
 * ManualAdjustment({ date, productId, value }) - edits the integer manual adjustment of one product via setManualAdjustmentAction.
 * Texts follow the UI language (useI18n).
 * Notes: the planner runs asynchronously; after recalculating the page refreshes with a delay and Realtime refreshes it again when the plan is done.
 */
'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Printer, RefreshCw } from 'lucide-react';
import { Button, Input } from '@/components/ui';
import { useI18n } from '@/i18n/client';
import { recalculateAction, setManualAdjustmentAction } from '../../actions';

export function DatePicker({ date, min, max }: { date: string; min: string; max: string }) {
  const router = useRouter();
  const { m } = useI18n();
  return (
    <Input
      type="date"
      aria-label={m.admin.plan.datePicker}
      value={date}
      min={min}
      max={max}
      onChange={(e) => e.target.value && router.push(`/admin/vyroba?date=${e.target.value}`)}
      className="w-44"
    />
  );
}

export function RecalculateButton({ date, disabled }: { date: string; disabled: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const { m } = useI18n();
  return (
    <Button
      variant="secondary"
      disabled={disabled || pending}
      onClick={() =>
        start(async () => {
          await recalculateAction(date);
          setTimeout(() => router.refresh(), 1500);
        })
      }
    >
      <RefreshCw className="size-4" aria-hidden /> {pending ? m.admin.plan.recalculating : m.admin.plan.recalculate}
    </Button>
  );
}

export function PrintButton() {
  const { m } = useI18n();
  return (
    <Button variant="secondary" onClick={() => window.print()}>
      <Printer className="size-4" aria-hidden /> {m.admin.plan.print}
    </Button>
  );
}

export function ManualAdjustment({ date, productId, value }: { date: string; productId: string; value: number }) {
  const [draft, setDraft] = useState(String(value));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const { m } = useI18n();
  const dirty = draft !== String(value);

  function save() {
    const parsed = Number(draft);
    if (!Number.isInteger(parsed)) return setError(m.admin.plan.integer);
    start(async () => {
      const result = await setManualAdjustmentAction(date, productId, parsed);
      setError(result.ok ? null : result.error.message);
      router.refresh();
    });
  }

  return (
    <form
      className="inline-flex items-center justify-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <span className="print:inline hidden tabular-nums">{value > 0 ? `+${value}` : value}</span>
      <Input aria-label={m.admin.plan.adjustment} inputMode="numeric" value={draft} onChange={(e) => setDraft(e.target.value)} className="no-print h-8 w-20 text-right" />
      {dirty && (
        <Button type="submit" size="sm" variant="secondary" disabled={pending} className="no-print">
          {m.common.actions.save}
        </Button>
      )}
      {error && <span className="text-xs text-danger">{error}</span>}
    </form>
  );
}

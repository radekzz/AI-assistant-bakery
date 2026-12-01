/**
 * Client form for bakery settings on `/admin/nastaveni`.
 * BakerySettingsForm({ settings }) - edits name, opening hours, closed dates, reservation cutoff (mode, days before, time), pickup slot length and max days ahead; saves via saveBakerySettingsAction.
 * Texts and weekday names follow the UI language (useI18n).
 * Notes: in `previous_closing` mode the fixed cutoff fields are hidden and the stored values are kept for switching back.
 */
'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Alert, Button, Card, Field, Input, Select, Textarea } from '@/components/ui';
import { useI18n } from '@/i18n/client';
import type { BakerySettings, CutoffMode, OpeningHours } from '@/modules/settings/types';
import { saveBakerySettingsAction } from '../../actions';

const days: (keyof OpeningHours)[] = ['1', '2', '3', '4', '5', '6', '7'];

export function BakerySettingsForm({ settings }: { settings: BakerySettings }) {
  const router = useRouter();
  const { m } = useI18n();
  const t = m.admin.bakery;
  const weekdayLabels = m.admin.labels.weekday;
  const [hours, setHours] = useState(settings.openingHours);
  const [cutoffMode, setCutoffMode] = useState<CutoffMode>(settings.cutoffMode);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [pending, start] = useTransition();

  function onSubmit(form: FormData) {
    const value = (name: string) => String(form.get(name) ?? '');
    const payload = {
      name: value('name'),
      openingHours: hours,
      closedDates: value('closedDates')
        .split(/[\s,]+/)
        .map((d) => d.trim())
        .filter(Boolean),
      cutoffMode,
      cutoffDaysBefore: cutoffMode === 'fixed' ? value('cutoffDaysBefore') : settings.cutoffDaysBefore,
      cutoffTime: cutoffMode === 'fixed' ? value('cutoffTime') : settings.cutoffTime,
      pickupSlotMinutes: value('pickupSlotMinutes'),
      maxDaysAhead: value('maxDaysAhead'),
    };
    start(async () => {
      const result = await saveBakerySettingsAction(payload);
      setMessage(result.ok ? { tone: 'success', text: t.saved } : { tone: 'danger', text: result.error.message });
      router.refresh();
    });
  }

  return (
    <form action={onSubmit}>
      <Card className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t.name} htmlFor="name">
            <Input id="name" name="name" defaultValue={settings.name} required maxLength={120} />
          </Field>
          <Field label={t.timezone} htmlFor="timezone" hint={t.timezoneHint}>
            <Input id="timezone" value={settings.timezone} disabled readOnly />
          </Field>
        </div>

        <fieldset>
          <legend className="mb-2 text-sm font-medium">{t.openingHours}</legend>
          <div className="space-y-2">
            {days.map((day) => {
              const value = hours[day];
              return (
                <div key={day} className="flex flex-wrap items-center gap-3 text-sm">
                  <span className="w-16 shrink-0">{weekdayLabels[day]}</span>
                  <label className="flex w-24 shrink-0 items-center gap-2">
                    <input
                      type="checkbox"
                      checked={value !== null}
                      onChange={(e) => setHours({ ...hours, [day]: e.target.checked ? { open: '07:00', close: '17:00' } : null })}
                      className="size-4 accent-accent"
                    />
                    {t.open}
                  </label>
                  {value && (
                    <div className="flex items-center gap-2">
                      <Input type="time" aria-label={t.from(weekdayLabels[day])} value={value.open} onChange={(e) => setHours({ ...hours, [day]: { ...value, open: e.target.value } })} className="w-32" />
                      <span aria-hidden>–</span>
                      <Input type="time" aria-label={t.to(weekdayLabels[day])} value={value.close} onChange={(e) => setHours({ ...hours, [day]: { ...value, close: e.target.value } })} className="w-32" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t.closedDates} htmlFor="closedDates" hint={t.closedDatesHint}>
            <Textarea id="closedDates" name="closedDates" defaultValue={settings.closedDates.join('\n')} />
          </Field>
          <div className="grid gap-4">
            <Field
              label={t.cutoff}
              htmlFor="cutoffMode"
              hint={cutoffMode === 'previous_closing' ? t.cutoffPreviousHint : t.cutoffFixedHint}
            >
              <Select id="cutoffMode" name="cutoffMode" value={cutoffMode} onChange={(e) => setCutoffMode(e.target.value as CutoffMode)}>
                <option value="previous_closing">{t.cutoffPrevious}</option>
                <option value="fixed">{t.cutoffFixed}</option>
              </Select>
            </Field>
            {cutoffMode === 'fixed' && (
              <div className="grid grid-cols-2 gap-3">
                <Field label={t.cutoffDaysBefore} htmlFor="cutoffDaysBefore">
                  <Input id="cutoffDaysBefore" name="cutoffDaysBefore" inputMode="numeric" defaultValue={settings.cutoffDaysBefore} />
                </Field>
                <Field label={t.cutoffTime} htmlFor="cutoffTime">
                  <Input id="cutoffTime" name="cutoffTime" type="time" defaultValue={settings.cutoffTime} />
                </Field>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label={t.pickupSlot} htmlFor="pickupSlotMinutes">
                <Select id="pickupSlotMinutes" name="pickupSlotMinutes" defaultValue={settings.pickupSlotMinutes}>
                  {[10, 15, 20, 30, 60].map((minutes) => (
                    <option key={minutes} value={minutes}>
                      {t.minutes(minutes)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t.maxDaysAhead} htmlFor="maxDaysAhead">
                <Input id="maxDaysAhead" name="maxDaysAhead" inputMode="numeric" defaultValue={settings.maxDaysAhead} />
              </Field>
            </div>
          </div>
        </div>

        {message && <Alert tone={message.tone}>{message.text}</Alert>}
        <Button type="submit" disabled={pending}>
          {pending ? t.saving : t.save}
        </Button>
      </Card>
    </form>
  );
}

/**
 * Client form for bakery settings on `/admin/nastaveni`.
 * BakerySettingsForm({ settings }) - edits name, opening hours, closed dates, reservation cutoff (mode, days before, time), pickup slot length and max days ahead; saves via saveBakerySettingsAction.
 * Notes: in `previous_closing` mode the fixed cutoff fields are hidden and the stored values are kept for switching back.
 */
'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Alert, Button, Card, Field, Input, Select, Textarea } from '@/components/ui';
import { weekdayLabels, type BakerySettings, type CutoffMode, type OpeningHours } from '@/modules/settings/types';
import { saveBakerySettingsAction } from '../../actions';

const days = Object.keys(weekdayLabels) as (keyof OpeningHours)[];

export function BakerySettingsForm({ settings }: { settings: BakerySettings }) {
  const router = useRouter();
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
      setMessage(result.ok ? { tone: 'success', text: 'Uloženo.' } : { tone: 'danger', text: result.error.message });
      router.refresh();
    });
  }

  return (
    <form action={onSubmit}>
      <Card className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Název pekárny" htmlFor="name">
            <Input id="name" name="name" defaultValue={settings.name} required maxLength={120} />
          </Field>
          <Field label="Časové pásmo" htmlFor="timezone" hint="Nastavuje se v konfiguraci nasazení (BAKERY_TIMEZONE), stejně jako půlnoční přepočet.">
            <Input id="timezone" value={settings.timezone} disabled readOnly />
          </Field>
        </div>

        <fieldset>
          <legend className="mb-2 text-sm font-medium">Otevírací doba</legend>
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
                    Otevřeno
                  </label>
                  {value && (
                    <div className="flex items-center gap-2">
                      <Input type="time" aria-label={`${weekdayLabels[day]} od`} value={value.open} onChange={(e) => setHours({ ...hours, [day]: { ...value, open: e.target.value } })} className="w-32" />
                      <span aria-hidden>–</span>
                      <Input type="time" aria-label={`${weekdayLabels[day]} do`} value={value.close} onChange={(e) => setHours({ ...hours, [day]: { ...value, close: e.target.value } })} className="w-32" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Zavřené dny" htmlFor="closedDates" hint="Data ve formátu RRRR-MM-DD, oddělená čárkou nebo novým řádkem.">
            <Textarea id="closedDates" name="closedDates" defaultValue={settings.closedDates.join('\n')} />
          </Field>
          <div className="grid gap-4">
            <Field
              label="Uzávěrka rezervací"
              htmlFor="cutoffMode"
              hint={
                cutoffMode === 'previous_closing'
                  ? 'Rezervace na den D lze dělat do konce otevírací doby posledního otevřeného dne před D (např. na úterý do pondělí 18:00, na pondělí do soboty).'
                  : '0 dní a 00:00 = rezervace na den D lze dělat do půlnoci před dnem D.'
              }
            >
              <Select id="cutoffMode" name="cutoffMode" value={cutoffMode} onChange={(e) => setCutoffMode(e.target.value as CutoffMode)}>
                <option value="previous_closing">S koncem otevírací doby předchozího dne</option>
                <option value="fixed">Pevný čas</option>
              </Select>
            </Field>
            {cutoffMode === 'fixed' && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Uzávěrka – dní předem" htmlFor="cutoffDaysBefore">
                  <Input id="cutoffDaysBefore" name="cutoffDaysBefore" inputMode="numeric" defaultValue={settings.cutoffDaysBefore} />
                </Field>
                <Field label="Uzávěrka – čas" htmlFor="cutoffTime">
                  <Input id="cutoffTime" name="cutoffTime" type="time" defaultValue={settings.cutoffTime} />
                </Field>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Interval vyzvednutí" htmlFor="pickupSlotMinutes">
                <Select id="pickupSlotMinutes" name="pickupSlotMinutes" defaultValue={settings.pickupSlotMinutes}>
                  {[10, 15, 20, 30, 60].map((m) => (
                    <option key={m} value={m}>
                      {m} min
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Rezervace dopředu (dní)" htmlFor="maxDaysAhead">
                <Input id="maxDaysAhead" name="maxDaysAhead" inputMode="numeric" defaultValue={settings.maxDaysAhead} />
              </Field>
            </div>
          </div>
        </div>

        {message && <Alert tone={message.tone}>{message.text}</Alert>}
        <Button type="submit" disabled={pending}>
          {pending ? 'Ukládám…' : 'Uložit nastavení pekárny'}
        </Button>
      </Card>
    </form>
  );
}

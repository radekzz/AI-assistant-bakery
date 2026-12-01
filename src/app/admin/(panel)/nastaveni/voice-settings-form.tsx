/**
 * Client form for AI receptionist settings on `/admin/nastaveni`.
 * VoiceSettingsForm({ settings, providers }) - edits on/off, preferred provider, fallback, Czech and English greeting (greeting / greetingEn), call limits, global budgets and the ordered provider list (enabled, daily/monthly limit, per-minute estimate in USD); saves via saveVoiceSettingsAction, resets a provider via resetProviderAction.
 * Texts and provider labels follow the UI language (useI18n).
 * ReservationNote({ estimate, daily, globalDaily, maxCallSeconds }) - shows how much budget one call reserves and warns when that can never fit a daily limit.
 */
'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Alert, Badge, Button, Card, Field, Input, Select, Textarea } from '@/components/ui';
import { useI18n } from '@/i18n/client';
import { intlLocale } from '@/i18n/config';
import { microsToUsdString, parseUsdToMicros } from '@/lib/money';
import { callReservationMicros } from '@/voice/budget';
import type { VoiceProviderId } from '@/voice/types';
import { resetProviderAction, saveVoiceSettingsAction } from '../../actions';

interface ProviderRow {
  id: VoiceProviderId;
  enabled: boolean;
  configured: boolean;
  model: string;
  dailyBudgetMicros: number;
  monthlyBudgetMicros: number;
  estimatedPerMinuteMicros: number;
  unavailableUntil: string | null;
  unavailableReason: string | null;
}

interface Settings {
  receptionistEnabled: boolean;
  preferredProvider: VoiceProviderId;
  autoFallback: boolean;
  greeting: string;
  greetingEn: string;
  maxCallSeconds: number;
  inactivitySeconds: number;
  globalDailyBudgetMicros: number;
  globalMonthlyBudgetMicros: number;
  fallbackThresholdPercent: number;
  maxConcurrentCalls: number;
  maxDailyPaidCalls: number;
}

type UsdRow = Omit<ProviderRow, 'dailyBudgetMicros' | 'monthlyBudgetMicros' | 'estimatedPerMinuteMicros'> & { daily: string; monthly: string; estimate: string };

export function VoiceSettingsForm({ settings, providers }: { settings: Settings; providers: ProviderRow[] }) {
  const router = useRouter();
  const { locale, m } = useI18n();
  const t = m.admin.voice;
  const voiceProviderLabels = m.admin.labels.provider;
  const [rows, setRows] = useState<UsdRow[]>(
    providers.map((p) => ({ ...p, daily: microsToUsdString(p.dailyBudgetMicros), monthly: microsToUsdString(p.monthlyBudgetMicros), estimate: microsToUsdString(p.estimatedPerMinuteMicros) })),
  );
  const [maxCallSeconds, setMaxCallSeconds] = useState(String(settings.maxCallSeconds));
  const [globalDaily, setGlobalDaily] = useState(microsToUsdString(settings.globalDailyBudgetMicros));
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [pending, start] = useTransition();

  function move(index: number, delta: number) {
    const next = [...rows];
    const [row] = next.splice(index, 1);
    next.splice(index + delta, 0, row);
    setRows(next);
  }

  function update(index: number, patch: Partial<UsdRow>) {
    setRows(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  function onSubmit(form: FormData) {
    const value = (name: string) => String(form.get(name) ?? '');
    const usd = (v: string) => parseUsdToMicros(v) ?? -1;
    const payload = {
      receptionistEnabled: form.get('receptionistEnabled') === 'on',
      preferredProvider: value('preferredProvider'),
      autoFallback: form.get('autoFallback') === 'on',
      greeting: value('greeting'),
      greetingEn: value('greetingEn'),
      maxCallSeconds: value('maxCallSeconds'),
      inactivitySeconds: value('inactivitySeconds'),
      globalDailyBudgetMicros: usd(value('globalDaily')),
      globalMonthlyBudgetMicros: usd(value('globalMonthly')),
      fallbackThresholdPercent: value('fallbackThresholdPercent'),
      maxConcurrentCalls: value('maxConcurrentCalls'),
      maxDailyPaidCalls: value('maxDailyPaidCalls'),
      providers: rows.map((r) => ({ id: r.id, enabled: r.enabled, dailyBudgetMicros: usd(r.daily), monthlyBudgetMicros: usd(r.monthly), estimatedPerMinuteMicros: usd(r.estimate) })),
    };
    start(async () => {
      const result = await saveVoiceSettingsAction(payload);
      setMessage(result.ok ? { tone: 'success', text: t.saved } : { tone: 'danger', text: result.error.message });
      router.refresh();
    });
  }

  return (
    <form action={onSubmit} className="space-y-6">
      <Card className="grid gap-4 sm:grid-cols-2">
        <label className="flex items-center gap-2 text-sm font-medium sm:col-span-2">
          <input type="checkbox" name="receptionistEnabled" defaultChecked={settings.receptionistEnabled} className="size-4 accent-accent" />
          {t.enabled}
        </label>
        <Field label={t.preferred} htmlFor="preferredProvider" hint={t.preferredHint}>
          <Select id="preferredProvider" name="preferredProvider" defaultValue={settings.preferredProvider}>
            {rows.map((r) => (
              <option key={r.id} value={r.id}>
                {voiceProviderLabels[r.id].tier} – {voiceProviderLabels[r.id].name}
              </option>
            ))}
          </Select>
        </Field>
        <label className="flex min-h-10 items-center gap-2 self-start text-sm sm:mt-[1.625rem]">
          <input type="checkbox" name="autoFallback" defaultChecked={settings.autoFallback} className="size-4 accent-accent" />
          {t.autoFallback}
        </label>
        <div className="sm:col-span-2">
          <Field label={t.greeting} htmlFor="greeting">
            <Textarea id="greeting" name="greeting" defaultValue={settings.greeting} maxLength={300} />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label={t.greetingEn} htmlFor="greetingEn" hint={t.greetingEnHint}>
            <Textarea id="greetingEn" name="greetingEn" lang="en" defaultValue={settings.greetingEn} maxLength={300} />
          </Field>
        </div>
        <Field label={t.maxCall} htmlFor="maxCallSeconds" hint={t.maxCallHint}>
          <Input id="maxCallSeconds" name="maxCallSeconds" inputMode="numeric" value={maxCallSeconds} onChange={(e) => setMaxCallSeconds(e.target.value)} />
        </Field>
        <Field label={t.inactivity} htmlFor="inactivitySeconds">
          <Input id="inactivitySeconds" name="inactivitySeconds" inputMode="numeric" defaultValue={settings.inactivitySeconds} />
        </Field>
      </Card>

      <Card className="space-y-3">
        <h3 className="font-semibold">{t.providers}</h3>
        <ol className="divide-y divide-line">
          {rows.map((r, index) => (
            <li key={r.id} className="grid gap-3 py-4 lg:grid-cols-[auto_1fr_auto] lg:items-center">
              <div className="flex gap-1">
                <Button type="button" size="sm" variant="ghost" aria-label={t.moveUp} disabled={index === 0} onClick={() => move(index, -1)}>
                  <ArrowUp className="size-4" aria-hidden />
                </Button>
                <Button type="button" size="sm" variant="ghost" aria-label={t.moveDown} disabled={index === rows.length - 1} onClick={() => move(index, 1)}>
                  <ArrowDown className="size-4" aria-hidden />
                </Button>
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">
                    {index + 1}. {voiceProviderLabels[r.id].tier}
                  </span>
                  <span className="text-sm text-muted">
                    {r.id} · {r.model}
                  </span>
                  {r.configured ? <Badge tone="success">{t.configured}</Badge> : <Badge tone="warning">{t.missingKey}</Badge>}
                  {r.unavailableUntil && <Badge tone="danger">{t.unavailable}</Badge>}
                </div>
                <p className="mt-1 text-xs text-muted">{voiceProviderLabels[r.id].description}</p>
                {r.unavailableUntil && (
                  <p className="mt-1 text-xs text-danger">
                    {t.unavailableUntil(new Date(r.unavailableUntil).toLocaleTimeString(intlLocale(locale)), r.unavailableReason ?? '')}{' '}
                    <button type="button" className="underline" onClick={() => start(async () => void (await resetProviderAction(r.id), router.refresh()))}>
                      {t.resetNow}
                    </button>
                  </p>
                )}
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={r.enabled} onChange={(e) => update(index, { enabled: e.target.checked })} className="size-4 accent-accent" />
                {t.providerEnabled}
              </label>
              <div className="grid grid-cols-3 gap-3 lg:col-span-3">
                <Field label={t.dailyLimit} htmlFor={`${r.id}-daily`}>
                  <Input id={`${r.id}-daily`} inputMode="decimal" value={r.daily} onChange={(e) => update(index, { daily: e.target.value })} />
                </Field>
                <Field label={t.monthlyLimit} htmlFor={`${r.id}-monthly`}>
                  <Input id={`${r.id}-monthly`} inputMode="decimal" value={r.monthly} onChange={(e) => update(index, { monthly: e.target.value })} />
                </Field>
                <Field label={t.estimate} htmlFor={`${r.id}-estimate`} hint={t.estimateHint}>
                  <Input id={`${r.id}-estimate`} inputMode="decimal" value={r.estimate} onChange={(e) => update(index, { estimate: e.target.value })} />
                </Field>
              </div>
              <ReservationNote estimate={r.estimate} daily={r.daily} globalDaily={globalDaily} maxCallSeconds={maxCallSeconds} />
            </li>
          ))}
        </ol>
      </Card>

      <Card className="grid gap-4 sm:grid-cols-3">
        <h3 className="font-semibold sm:col-span-3">{t.globalLimits}</h3>
        <Field label={t.globalDaily} htmlFor="globalDaily">
          <Input id="globalDaily" name="globalDaily" inputMode="decimal" value={globalDaily} onChange={(e) => setGlobalDaily(e.target.value)} />
        </Field>
        <Field label={t.globalMonthly} htmlFor="globalMonthly">
          <Input id="globalMonthly" name="globalMonthly" inputMode="decimal" defaultValue={microsToUsdString(settings.globalMonthlyBudgetMicros)} />
        </Field>
        <Field label={t.threshold} htmlFor="fallbackThresholdPercent" hint={t.thresholdHint}>
          <Input id="fallbackThresholdPercent" name="fallbackThresholdPercent" inputMode="numeric" defaultValue={settings.fallbackThresholdPercent} />
        </Field>
        <Field label={t.maxConcurrent} htmlFor="maxConcurrentCalls">
          <Input id="maxConcurrentCalls" name="maxConcurrentCalls" inputMode="numeric" defaultValue={settings.maxConcurrentCalls} />
        </Field>
        <Field label={t.maxDailyPaid} htmlFor="maxDailyPaidCalls">
          <Input id="maxDailyPaidCalls" name="maxDailyPaidCalls" inputMode="numeric" defaultValue={settings.maxDailyPaidCalls} />
        </Field>
      </Card>

      {message && <Alert tone={message.tone}>{message.text}</Alert>}
      <Button type="submit" disabled={pending}>
        {pending ? t.saving : t.save}
      </Button>
    </form>
  );
}

function ReservationNote({ estimate, daily, globalDaily, maxCallSeconds }: { estimate: string; daily: string; globalDaily: string; maxCallSeconds: string }) {
  const { m } = useI18n();
  const perMinute = parseUsdToMicros(estimate);
  const seconds = Number(maxCallSeconds);
  if (perMinute === null || !Number.isInteger(seconds) || seconds <= 0) return null;
  const reservation = callReservationMicros(perMinute, seconds);
  const limits = [parseUsdToMicros(daily), parseUsdToMicros(globalDaily)].filter((v): v is number => v !== null);
  const tooHigh = limits.some((limit) => reservation > limit);
  return (
    <p className={`text-xs lg:col-span-3 ${tooHigh ? 'text-danger' : 'text-muted'}`}>
      {m.admin.voice.reservationNote(microsToUsdString(reservation))}
      {tooHigh && m.admin.voice.reservationTooHigh}
    </p>
  );
}

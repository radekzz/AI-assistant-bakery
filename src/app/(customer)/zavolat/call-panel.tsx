/**
 * Client component for the browser call with the AI receptionist (call simulation).
 * CallPanel() - starts a voice session via POST /api/voice/sessions (browser capabilities + excluded providers), connects the provider chosen by the server (up to 3 attempts), shows state, duration, mute/hang-up controls and reservation notices, and ends the session via POST /api/voice/sessions/[id]/end.
 * Notes: the server decides which provider is used (budget, limits, configuration); this component only reports capabilities and drives the call. Only the attempt that actually connected may end the call (errors during connect reject connect()); a failed init releases the session and lets the server pick the next provider. Leaving the page (also while connecting) releases the microphone and session. Max call length and inactivity timeout are enforced by a 1 s timer. Turn-based providers (Economy, Standard) play quiet hold music while the assistant has been thinking for over 0.5 s; realtime streams audio itself and thinks only briefly. finish() stops the music at once, before the session end request. Texts, dates and prices are in the UI language (useI18n); the server starts the call in the same language (locale cookie).
 */
'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Mic, MicOff, Phone, PhoneOff } from 'lucide-react';
import { Alert, Button, buttonClass, Card, cx } from '@/components/ui';
import { useI18n } from '@/i18n/client';
import { formatCzk } from '@/lib/money';
import { formatLocalDate } from '@/lib/time';
import { playRingTone, providerFactories } from '@/voice/client';
import { startHoldMusic } from '@/voice/client/hold-music';
import { ApiError, detectCapabilities, postJson, type VoiceActivity, type VoiceProvider } from '@/voice/client/provider';
import type { StartedVoiceSession, StartVoiceSessionResponse, VoiceProviderId, VoiceReservationNotice } from '@/voice/types';

type CallState = 'idle' | 'connecting' | 'connected' | 'ended' | 'failed' | 'unavailable';

const MAX_INIT_ATTEMPTS = 3;
const HOLD_MUSIC_DELAY_MS = 500;
const HOLD_MUSIC_PROVIDERS: VoiceProviderId[] = ['browser-gemini', 'openai-pipeline'];

export function CallPanel() {
  const { locale, m } = useI18n();
  const t = m.voice.call;
  const [state, setState] = useState<CallState>('idle');
  const [activity, setActivity] = useState<VoiceActivity>('listening');
  const [muted, setMuted] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<VoiceReservationNotice | null>(null);
  const [providerId, setProviderId] = useState<VoiceProviderId | null>(null);

  const provider = useRef<VoiceProvider | null>(null);
  const session = useRef<StartedVoiceSession | null>(null);
  const lastActivity = useRef(0);
  const ending = useRef(false);
  const liveAttempt = useRef(0);
  const attemptCounter = useRef(0);
  const unmounted = useRef(false);
  const stopHoldMusic = useRef<(() => void) | null>(null);

  const finish = useCallback(async (status: 'completed' | 'failed', next: CallState, text: string | null, reason?: string) => {
    if (ending.current) return;
    ending.current = true;
    stopHoldMusic.current?.();
    const current = provider.current;
    const currentSession = session.current;
    provider.current = null;
    const usage = await current?.disconnect().catch(() => undefined);
    if (currentSession) {
      await fetch(`/api/voice/sessions/${currentSession.sessionId}/end`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status, reason, usage }),
        keepalive: true,
      }).catch(() => undefined);
    }
    session.current = null;
    setState(next);
    setMessage(text);
  }, []);

  async function start() {
    if (state === 'connecting' || state === 'connected') return;
    ending.current = false;
    liveAttempt.current = 0;
    setNotice(null);
    setMessage(null);
    setSeconds(0);
    setMuted(false);
    setState('connecting');
    const capabilities = detectCapabilities();
    const exclude: VoiceProviderId[] = [];

    for (let attempt = 0; attempt < MAX_INIT_ATTEMPTS; attempt++) {
      const response = await fetch('/api/voice/sessions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ capabilities, exclude }),
      });
      const result = (await response.json().catch(() => null)) as StartVoiceSessionResponse | null;
      if (!result?.ok) {
        setState('unavailable');
        setMessage(result?.error.message ?? t.unavailable);
        return;
      }

      const started = result.session;
      const attemptId = ++attemptCounter.current;
      const isLive = () => liveAttempt.current === attemptId;
      session.current = started;
      setProviderId(started.providerId);
      const instance = providerFactories[started.providerId](started, {
        onActivity: setActivity,
        onUserActivity: () => (lastActivity.current = Date.now()),
        onNotice: setNotice,
        onEndRequested: () => isLive() && void finish('completed', 'ended', t.ended),
        onError: (error) => isLive() && void finish('failed', 'failed', t.interrupted, error.message.slice(0, 180)),
      });
      provider.current = instance;
      try {
        await Promise.all([playRingTone().catch(() => undefined), instance.connect()]);
        if (unmounted.current) {
          liveAttempt.current = attemptId;
          ending.current = false;
          await finish('completed', 'ended', null);
          return;
        }
        liveAttempt.current = attemptId;
        lastActivity.current = Date.now();
        setState('connected');
        return;
      } catch (error) {
        await instance.disconnect().catch(() => undefined);
        provider.current = null;
        await postJson(`/api/voice/sessions/${started.sessionId}/end`, { status: 'init_failed', reason: String((error as Error).message ?? error).slice(0, 180) }).catch(
          () => undefined,
        );
        session.current = null;
        exclude.push(started.providerId);
        if (error instanceof DOMException && error.name === 'NotAllowedError') {
          setState('unavailable');
          setMessage(t.noMicrophone);
          return;
        }
        if (error instanceof ApiError && error.code === 'RATE_LIMITED') break;
      }
    }
    setState('unavailable');
    setMessage(t.connectFailed);
  }

  useEffect(() => {
    if (state !== 'connected') return;
    const timer = setInterval(() => {
      const current = session.current;
      if (!current) return;
      setSeconds((s) => s + 1);
      if (Date.now() >= new Date(current.expiresAt).getTime()) void finish('completed', 'ended', t.maxDuration);
      else if (Date.now() - lastActivity.current > current.inactivitySeconds * 1000 && activity === 'listening') {
        void finish('completed', 'ended', t.inactivity);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [state, activity, finish, t]);

  useEffect(() => {
    if (state !== 'connected' || activity !== 'thinking' || !providerId || !HOLD_MUSIC_PROVIDERS.includes(providerId)) return;
    const delay = setTimeout(() => {
      if (!ending.current) stopHoldMusic.current = startHoldMusic();
    }, HOLD_MUSIC_DELAY_MS);
    return () => {
      clearTimeout(delay);
      stopHoldMusic.current?.();
      stopHoldMusic.current = null;
    };
  }, [state, activity, providerId]);

  useEffect(() => {
    unmounted.current = false;
    return () => {
      unmounted.current = true;
      void finish('completed', 'ended', null);
    };
  }, [finish]);

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    provider.current?.setMuted(next);
    lastActivity.current = Date.now();
  }

  const duration = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

  return (
    <div className="space-y-4">
      <Card className="flex flex-col items-center gap-5 py-8 text-center">
        <div className={cx('flex size-20 items-center justify-center rounded-full', state === 'connected' ? 'bg-success-soft text-success' : 'bg-accent-soft text-accent')}>
          <Phone className="size-8" aria-hidden />
        </div>
        <div aria-live="polite" className="min-h-12">
          {state === 'idle' && <p className="font-medium">{t.bakeryName}</p>}
          {state === 'connecting' && <p className="font-medium">{t.dialing}</p>}
          {state === 'connected' && (
            <>
              <p className="font-mono text-lg tabular-nums">{duration}</p>
              <p className="text-sm text-muted">{m.voice.activity[activity]}</p>
            </>
          )}
          {(state === 'ended' || state === 'failed' || state === 'unavailable') && message && <p className="text-sm">{message}</p>}
          {providerId && state === 'connected' && <p className="mt-1 text-xs text-muted">{t.mode(m.voice.providers[providerId].tier)}</p>}
        </div>

        {state === 'connected' ? (
          <div className="flex gap-4">
            <Button variant="secondary" onClick={toggleMute} aria-pressed={muted} aria-label={muted ? t.unmute : t.mute} className="size-14 rounded-full p-0">
              {muted ? <MicOff className="size-5" aria-hidden /> : <Mic className="size-5" aria-hidden />}
            </Button>
            <Button onClick={() => void finish('completed', 'ended', t.ended)} aria-label={t.hangUp} className="size-14 rounded-full bg-danger p-0 hover:bg-danger/90">
              <PhoneOff className="size-5" aria-hidden />
            </Button>
          </div>
        ) : (
          <Button onClick={() => void start()} disabled={state === 'connecting'} className="h-12 px-6">
            <Phone className="size-4" aria-hidden /> {state === 'idle' ? t.call : t.callAgain}
          </Button>
        )}
      </Card>

      {notice && (
        <Alert tone="success">
          <p className="font-medium">
            {notice.kind === 'created' ? t.noticeCreated : notice.kind === 'updated' ? t.noticeUpdated : t.noticeCancelled} · {t.noticeCode}{' '}
            <span className="font-mono tracking-widest">{notice.code}</span>
          </p>
          {notice.kind !== 'cancelled' && (
            <p className="mt-1 capitalize">
              {t.noticeAt(formatLocalDate(notice.pickupDate, locale), notice.pickupTime)} · <span className="normal-case">{formatCzk(notice.totalMinor, locale)}</span>
            </p>
          )}
          {notice.manageUrl && (
            <a href={notice.manageUrl} className="mt-2 inline-block underline">
              {t.manage}
            </a>
          )}
        </Alert>
      )}

      {(state === 'failed' || state === 'unavailable') && (
        <Alert tone="warning">
          {t.onlineHint}{' '}
          <Link href="/rezervace" className={cx(buttonClass('secondary', 'sm'), 'ml-2')}>
            {t.onlineButton}
          </Link>
        </Alert>
      )}
    </div>
  );
}

/**
 * Standard (openai-pipeline) provider: the browser records one utterance at a time (simple energy-based voice
 * activity detection), the server runs STT -> agent -> TTS and returns the spoken reply.
 *
 * - createOpenAiPipelineProvider(session, events): ProviderFactory returning a VoiceProvider (connect, setMuted, disconnect).
 *
 * Notes: an utterance starts after SPEECH_START_MS above SPEECH_THRESHOLD and ends after SILENCE_END_MS of silence
 * or MAX_UTTERANCE_MS. A failure of the greeting request in connect() is an initialization failure, which triggers
 * provider fallback.
 */
'use client';
import type { ConversationTurn, TurnResponse } from '../types';
import { unwrap, type ProviderFactory } from './provider';

const SPEECH_THRESHOLD = 0.03;
const SPEECH_START_MS = 150;
const SILENCE_END_MS = 900;
const MAX_UTTERANCE_MS = 15_000;

export const createOpenAiPipelineProvider: ProviderFactory = (session, events) => {
  const history: ConversationTurn[] = [];
  let stream: MediaStream | null = null;
  let audioContext: AudioContext | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let recorder: MediaRecorder | null = null;
  let player: HTMLAudioElement | null = null;
  let busy = false;
  let muted = false;
  let closed = false;

  const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported?.(t));
  const extension = mimeType?.includes('mp4') ? 'm4a' : mimeType?.includes('ogg') ? 'ogg' : 'webm';

  function play(base64: string | undefined): Promise<void> {
    return new Promise((resolve) => {
      if (!base64 || closed) return resolve();
      player = new Audio(`data:audio/mpeg;base64,${base64}`);
      player.onended = () => resolve();
      player.onerror = () => resolve();
      events.onActivity('speaking');
      void player.play().catch(() => resolve());
    });
  }

  async function sendTurn(form: FormData): Promise<TurnResponse> {
    const response = await fetch(`/api/voice/sessions/${session.sessionId}/turn`, { method: 'POST', body: form });
    return unwrap<TurnResponse>(response);
  }

  async function handleUtterance(blob: Blob) {
    busy = true;
    events.onActivity('thinking');
    try {
      const form = new FormData();
      form.append('audio', new File([blob], `utterance.${extension}`, { type: blob.type }));
      form.append('history', JSON.stringify(history));
      const response = await sendTurn(form);
      if (response.transcript) {
        events.onUserActivity();
        history.push({ role: 'user', text: response.transcript }, { role: 'assistant', text: response.reply });
      }
      if (response.notice) events.onNotice(response.notice);
      await play(response.audio);
      if (response.endCall) return events.onEndRequested();
    } catch (error) {
      return events.onError(error as Error);
    } finally {
      busy = false;
    }
    if (!closed) events.onActivity(muted ? 'muted' : 'listening');
  }

  function startVad() {
    const analyser = audioContext!.createAnalyser();
    analyser.fftSize = 1024;
    audioContext!.createMediaStreamSource(stream!).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    let speechSince = 0;
    let silenceSince = 0;
    let startedAt = 0;
    let chunks: Blob[] = [];

    timer = setInterval(() => {
      if (closed || busy || muted) return;
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const s of samples) sum += s * s;
      const level = Math.sqrt(sum / samples.length);
      const now = performance.now();

      if (!recorder) {
        speechSince = level > SPEECH_THRESHOLD ? speechSince || now : 0;
        if (speechSince && now - speechSince > SPEECH_START_MS) {
          chunks = [];
          recorder = new MediaRecorder(stream!, mimeType ? { mimeType } : undefined);
          recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
          recorder.onstop = () => {
            const blob = new Blob(chunks, { type: recorder?.mimeType || mimeType || 'audio/webm' });
            recorder = null;
            if (!closed && blob.size > 2000) void handleUtterance(blob);
            else busy = false;
          };
          recorder.start();
          startedAt = now;
          silenceSince = 0;
          events.onUserActivity();
        }
        return;
      }
      silenceSince = level < SPEECH_THRESHOLD ? silenceSince || now : 0;
      if ((silenceSince && now - silenceSince > SILENCE_END_MS) || now - startedAt > MAX_UTTERANCE_MS) {
        busy = true;
        recorder.stop();
      }
    }, 50);
  }

  return {
    id: 'openai-pipeline',
    async connect() {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      audioContext = new AudioContext();
      const form = new FormData();
      form.append('greeting', '1');
      busy = true;
      const greeting = await sendTurn(form);
      if (closed) return;
      history.push({ role: 'assistant', text: greeting.reply });
      startVad();
      await play(greeting.audio);
      busy = false;
      events.onActivity('listening');
    },
    setMuted(value) {
      muted = value;
      stream?.getAudioTracks().forEach((t) => (t.enabled = !value));
      events.onActivity(value ? 'muted' : busy ? 'thinking' : 'listening');
    },
    async disconnect() {
      closed = true;
      if (timer) clearInterval(timer);
      if (recorder?.state === 'recording') recorder.stop();
      player?.pause();
      stream?.getTracks().forEach((t) => t.stop());
      await audioContext?.close().catch(() => undefined);
      return undefined;
    },
  };
};

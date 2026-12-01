/**
 * Economy (browser-gemini) provider: Web Speech API recognition and synthesis in the browser, conversation and
 * tools on the server (Gemini). Turn-based, best supported in Chrome.
 *
 * - createBrowserGeminiProvider(session, events): ProviderFactory returning a VoiceProvider (connect, setMuted, disconnect).
 *
 * Notes: recognition, synthesis voice and spelling use the session's locale (speechLocale: cs-CZ / en-US). Replies
 * are spoken via toSpokenText with the codes returned during this call, so phone numbers and codes are read
 * character by character. The microphone is requested explicitly so a denial is an initialization failure,
 * not a silent call. Recognition stops after each phrase or silence and is resumed unless busy (a start() on an
 * already started recognition is ignored). Chrome loads voices asynchronously, so connect waits briefly for them
 * so the greeting uses the best voice too.
 */
'use client';
import { speechLocale } from '@/i18n/config';
import type { ConversationTurn, TurnResponse } from '../types';
import { toSpokenText } from '../speech-text';
import { pickVoice } from './voice-pick';
import { postJson, type ProviderFactory } from './provider';

interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: { 0: { transcript: string }; isFinal: boolean }[] & { length: number } }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}

export const createBrowserGeminiProvider: ProviderFactory = (session, events) => {
  const w = window as unknown as { SpeechRecognition?: new () => RecognitionLike; webkitSpeechRecognition?: new () => RecognitionLike };
  const Recognition = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  const history: ConversationTurn[] = [];
  let recognition: RecognitionLike | null = null;
  let busy = false;
  let muted = false;
  let closed = false;
  const knownCodes: string[] = [];
  const lang = speechLocale(session.locale);

  function callVoice(): SpeechSynthesisVoice | undefined {
    return pickVoice(speechSynthesis.getVoices(), session.locale);
  }

  function speak(text: string): Promise<void> {
    return new Promise((resolve) => {
      if (!text || closed) return resolve();
      const utterance = new SpeechSynthesisUtterance(toSpokenText(text, knownCodes, session.locale));
      utterance.lang = lang;
      const voice = callVoice();
      if (voice) utterance.voice = voice;
      utterance.onend = () => resolve();
      utterance.onerror = () => resolve();
      events.onActivity('speaking');
      speechSynthesis.speak(utterance);
    });
  }

  function listen() {
    if (closed || muted || busy || !recognition) return;
    events.onActivity('listening');
    try {
      recognition.start();
    } catch {}
  }

  async function handleUtterance(text: string) {
    busy = true;
    events.onUserActivity();
    events.onActivity('thinking');
    try {
      const response = await postJson<TurnResponse>(`/api/voice/sessions/${session.sessionId}/turn`, { text, history });
      history.push({ role: 'user', text }, { role: 'assistant', text: response.reply });
      if (response.notice) events.onNotice(response.notice);
      if (response.notice) knownCodes.push(response.notice.code);
      await speak(response.reply);
      if (response.endCall) return events.onEndRequested();
    } catch (error) {
      return events.onError(error as Error);
    } finally {
      busy = false;
    }
    listen();
  }

  return {
    id: 'browser-gemini',
    async connect() {
      if (!Recognition || !('speechSynthesis' in window)) throw new Error('Web Speech API is not available in this browser');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());

      recognition = new Recognition();
      recognition.lang = lang;
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.onresult = (event) => {
        const result = event.results[event.results.length - 1];
        const text = result?.[0]?.transcript?.trim();
        if (result?.isFinal && text) void handleUtterance(text);
      };
      recognition.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') events.onError(new Error('Microphone permission denied'));
      };
      recognition.onend = () => listen();

      if (speechSynthesis.getVoices().length === 0) {
        await new Promise<void>((resolve) => {
          const done = () => {
            speechSynthesis.removeEventListener('voiceschanged', done);
            resolve();
          };
          speechSynthesis.addEventListener('voiceschanged', done);
          setTimeout(done, 800);
        });
      }
      busy = true;
      await speak(session.greeting);
      history.push({ role: 'assistant', text: session.greeting });
      busy = false;
      listen();
    },
    setMuted(value) {
      muted = value;
      if (muted) {
        recognition?.abort();
        events.onActivity('muted');
      } else listen();
    },
    async disconnect() {
      closed = true;
      recognition?.abort();
      speechSynthesis.cancel();
      return undefined;
    },
  };
};

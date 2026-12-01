/**
 * Voice types shared by browser and server code. No secrets here.
 *
 * - voiceProviderIds / VoiceProviderId: browser-gemini (Economy), openai-pipeline (Standard), openai-realtime (Premium).
 * - isSupportedByClient(id, capabilities): whether the browser has the features the provider needs.
 * - VoiceReservationNotice: shown to the customer when a reservation was created, changed or cancelled during the call.
 * - StartedVoiceSession, StartVoiceSessionResponse, ConversationTurn, TurnResponse: API shapes
 *   (StartedVoiceSession.locale = language of the call, greeting in that language; TurnResponse.audio = base64 MP3,
 *   openai-pipeline only).
 * - ClientReportedUsage: usage the browser can observe for the realtime provider (response.done events).
 */
import type { Locale } from '@/i18n/config';

export const voiceProviderIds = ['browser-gemini', 'openai-pipeline', 'openai-realtime'] as const;
export type VoiceProviderId = (typeof voiceProviderIds)[number];

export interface ClientCapabilities {
  microphone: boolean;
  speechRecognition: boolean;
  speechSynthesis: boolean;
  mediaRecorder: boolean;
  webrtc: boolean;
}

export function isSupportedByClient(id: VoiceProviderId, c: ClientCapabilities): boolean {
  switch (id) {
    case 'browser-gemini':
      return c.speechRecognition && c.speechSynthesis;
    case 'openai-pipeline':
      return c.microphone && c.mediaRecorder;
    case 'openai-realtime':
      return c.microphone && c.webrtc;
  }
}

export interface VoiceReservationNotice {
  kind: 'created' | 'updated' | 'cancelled';
  code: string;
  pickupDate: string;
  pickupTime: string;
  totalMinor: number;
  manageUrl: string | null;
}

export interface StartedVoiceSession {
  sessionId: string;
  providerId: VoiceProviderId;
  locale: Locale;
  greeting: string;
  maxCallSeconds: number;
  inactivitySeconds: number;
  expiresAt: string;
}

export type StartVoiceSessionResponse =
  | { ok: true; session: StartedVoiceSession }
  | { ok: false; error: { code: string; message: string }; skipped?: { providerId: VoiceProviderId; reason: string }[] };

export interface ConversationTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface TurnResponse {
  reply: string;
  audio?: string;
  transcript?: string;
  endCall: boolean;
  notice?: VoiceReservationNotice;
}

export interface ClientReportedUsage {
  inputTextTokens: number;
  outputTextTokens: number;
  inputAudioTokens: number;
  outputAudioTokens: number;
  cachedTokens: number;
}

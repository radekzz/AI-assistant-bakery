/**
 * Minimal common interface of browser-side voice providers. It covers only what the call UI needs; each provider
 * keeps its own internal model (turn-based vs. realtime).
 *
 * - VoiceProviderEvents: onActivity(activity), onUserActivity() (customer said something, resets the inactivity
 *   timer), onNotice(notice), onEndRequested() (the assistant or the server budget guard ended the call),
 *   onError(error) (failure during an established call).
 * - VoiceProvider: connect() opens microphone/connection and speaks the greeting, rejects on initialization failure;
 *   setMuted(muted); disconnect() releases microphone and connection, returns browser-observed usage if any.
 * - ProviderFactory(session, events): creates a VoiceProvider.
 * - detectCapabilities(): browser features relevant to provider support.
 * - ApiError(code, message): API error with a stable code.
 * - postJson(url, body, init?): same-origin JSON POST to our API, unwrapping { ok, data } responses.
 * - unwrap(response): data of an { ok, data } response, or throws ApiError.
 */
'use client';
import type { ClientCapabilities, ClientReportedUsage, StartedVoiceSession, VoiceProviderId, VoiceReservationNotice } from '../types';

export type VoiceActivity = 'listening' | 'thinking' | 'speaking' | 'muted';

export interface VoiceProviderEvents {
  onActivity(activity: VoiceActivity): void;
  onUserActivity(): void;
  onNotice(notice: VoiceReservationNotice): void;
  onEndRequested(): void;
  onError(error: Error): void;
}

export interface VoiceProvider {
  readonly id: VoiceProviderId;
  connect(): Promise<void>;
  setMuted(muted: boolean): void;
  disconnect(): Promise<ClientReportedUsage | undefined>;
}

export type ProviderFactory = (session: StartedVoiceSession, events: VoiceProviderEvents) => VoiceProvider;

export function detectCapabilities(): ClientCapabilities {
  const w = window as unknown as Record<string, unknown>;
  return {
    microphone: Boolean(navigator.mediaDevices?.getUserMedia),
    speechRecognition: Boolean(w.SpeechRecognition || w.webkitSpeechRecognition),
    speechSynthesis: 'speechSynthesis' in window,
    mediaRecorder: typeof window.MediaRecorder !== 'undefined',
    webrtc: typeof window.RTCPeerConnection !== 'undefined',
  };
}

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function postJson<T>(url: string, body: unknown, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    ...init,
  });
  return unwrap<T>(response);
}

export async function unwrap<T>(response: Response): Promise<T> {
  const json = (await response.json().catch(() => null)) as { ok: boolean; data?: T; error?: { code: string; message: string } } | null;
  if (!json?.ok) throw new ApiError(json?.error?.code ?? 'INTERNAL_ERROR', json?.error?.message ?? 'Request failed');
  return json.data as T;
}

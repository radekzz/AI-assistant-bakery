/**
 * Premium (openai-realtime) provider: speech-to-speech over WebRTC with interruption support.
 *
 * - createOpenAiRealtimeProvider(session, events): ProviderFactory returning a VoiceProvider; disconnect() returns the
 *   token usage observed in response.done events.
 *
 * Notes: the opening greeting instruction is in the session's locale. The SDP exchange goes through our server (no key in the browser); tool calls arriving on the data channel
 * are relayed to our server, which executes them. After endCall the farewell is let to finish (3.5 s) before
 * hanging up. The data channel "opened" promise is awaited later; its no-op catch avoids an unhandled rejection if
 * the SDP step fails first.
 */
'use client';
import { messages } from '@/i18n/messages';
import type { ClientReportedUsage, VoiceReservationNotice } from '../types';
import { postJson, type ProviderFactory } from './provider';

export const createOpenAiRealtimeProvider: ProviderFactory = (session, events) => {
  let pc: RTCPeerConnection | null = null;
  let channel: RTCDataChannel | null = null;
  let stream: MediaStream | null = null;
  const audio = new Audio();
  audio.autoplay = true;
  let ending = false;
  const usage: ClientReportedUsage = { inputTextTokens: 0, outputTextTokens: 0, inputAudioTokens: 0, outputAudioTokens: 0, cachedTokens: 0 };

  function send(event: Record<string, unknown>) {
    if (channel?.readyState === 'open') channel.send(JSON.stringify(event));
  }

  async function onToolCall(callId: string, name: string, args: string) {
    try {
      const result = await postJson<{ output: unknown; notice: VoiceReservationNotice | null; endCall: boolean }>(
        `/api/voice/sessions/${session.sessionId}/tool`,
        { name, arguments: args },
      );
      if (result.notice) events.onNotice(result.notice);
      send({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: callId, output: JSON.stringify(result.output) } });
      if (result.endCall) {
        ending = true;
        setTimeout(() => events.onEndRequested(), 3500);
        return;
      }
      send({ type: 'response.create' });
    } catch (error) {
      events.onError(error as Error);
    }
  }

  function onServerEvent(raw: string) {
    let event: Record<string, unknown>;
    try {
      event = JSON.parse(raw);
    } catch {
      return;
    }
    switch (event.type) {
      case 'input_audio_buffer.speech_started':
        events.onUserActivity();
        events.onActivity('listening');
        break;
      case 'response.created':
        events.onActivity('thinking');
        break;
      case 'output_audio_buffer.started':
        events.onActivity('speaking');
        break;
      case 'output_audio_buffer.stopped':
        if (!ending) events.onActivity('listening');
        break;
      case 'response.function_call_arguments.done':
        void onToolCall(String(event.call_id), String(event.name), String(event.arguments ?? '{}'));
        break;
      case 'response.done': {
        const u = (event.response as { usage?: Record<string, unknown> } | undefined)?.usage;
        const input = (u?.input_token_details ?? {}) as Record<string, number>;
        const output = (u?.output_token_details ?? {}) as Record<string, number>;
        usage.inputTextTokens += input.text_tokens ?? 0;
        usage.inputAudioTokens += input.audio_tokens ?? 0;
        usage.cachedTokens += input.cached_tokens ?? 0;
        usage.outputTextTokens += output.text_tokens ?? 0;
        usage.outputAudioTokens += output.audio_tokens ?? 0;
        break;
      }
    }
  }

  return {
    id: 'openai-realtime',
    async connect() {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      pc = new RTCPeerConnection();
      pc.ontrack = (e) => (audio.srcObject = e.streams[0]);
      pc.onconnectionstatechange = () => {
        if (pc && (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') && !ending) {
          events.onError(new Error('Connection lost'));
        }
      };
      stream.getTracks().forEach((track) => pc!.addTrack(track, stream!));
      channel = pc.createDataChannel('oai-events');
      channel.onmessage = (e) => onServerEvent(String(e.data));
      const opened = new Promise<void>((resolve, reject) => {
        channel!.onopen = () => resolve();
        setTimeout(() => reject(new Error('Realtime data channel timeout')), 10_000);
      });
      opened.catch(() => undefined);

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      const { sdp } = await postJson<{ sdp: string }>(`/api/voice/sessions/${session.sessionId}/realtime`, { sdp: offer.sdp });
      await pc.setRemoteDescription({ type: 'answer', sdp });
      await opened;
      if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected' || pc.connectionState === 'closed') {
        throw new Error('Realtime connection failed during setup');
      }

      send({ type: 'response.create', response: { instructions: messages[session.locale].voice.realtimeGreeting(session.greeting) } });
      events.onActivity('speaking');
    },
    setMuted(value) {
      stream?.getAudioTracks().forEach((t) => (t.enabled = !value));
      events.onActivity(value ? 'muted' : 'listening');
    },
    async disconnect() {
      ending = true;
      channel?.close();
      pc?.close();
      stream?.getTracks().forEach((t) => t.stop());
      audio.srcObject = null;
      return usage;
    },
  };
};

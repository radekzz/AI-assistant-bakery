/**
 * Browser voice provider registry.
 *
 * - providerFactories: ProviderFactory per VoiceProviderId.
 * - playRingTone(): plays two short Czech ring tones (425 Hz) generated with Web Audio, no audio asset needed.
 */
'use client';
import type { VoiceProviderId } from '../types';
import { createBrowserGeminiProvider } from './browser-gemini';
import { createOpenAiPipelineProvider } from './openai-pipeline';
import { createOpenAiRealtimeProvider } from './openai-realtime';
import type { ProviderFactory } from './provider';

export const providerFactories: Record<VoiceProviderId, ProviderFactory> = {
  'browser-gemini': createBrowserGeminiProvider,
  'openai-pipeline': createOpenAiPipelineProvider,
  'openai-realtime': createOpenAiRealtimeProvider,
};

export async function playRingTone(): Promise<void> {
  const context = new AudioContext();
  const gain = context.createGain();
  gain.gain.value = 0.08;
  gain.connect(context.destination);
  for (const start of [0, 1.4]) {
    const oscillator = context.createOscillator();
    oscillator.frequency.value = 425;
    oscillator.connect(gain);
    oscillator.start(context.currentTime + start);
    oscillator.stop(context.currentTime + start + 0.9);
  }
  await new Promise((resolve) => setTimeout(resolve, 2400));
  await context.close();
}

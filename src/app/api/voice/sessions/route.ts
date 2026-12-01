/**
 * Route handler for `/api/voice/sessions`: starts a call with server-side admission (budget, limits) and provider selection.
 * POST(request) - same-origin, rate limited; body { capabilities: { microphone, speechRecognition, speechSynthesis, mediaRecorder, webrtc }, exclude?: provider ids }; returns the started session or an error with skipped providers.
 */
import { z } from 'zod';
import { NextResponse } from 'next/server';
import { assertSameOrigin, handle, rateLimit, readJson, visitorKey } from '@/lib/api';
import { AppError, errorMessages, httpStatusFor } from '@/lib/errors';
import { startVoiceSession } from '@/voice/server/sessions';
import { voiceProviderIds, type StartVoiceSessionResponse } from '@/voice/types';

const bodySchema = z.object({
  capabilities: z.object({
    microphone: z.boolean(),
    speechRecognition: z.boolean(),
    speechSynthesis: z.boolean(),
    mediaRecorder: z.boolean(),
    webrtc: z.boolean(),
  }),
  exclude: z.array(z.enum(voiceProviderIds)).max(3).default([]),
});

export const POST = handle(async (request) => {
  await assertSameOrigin();
  const clientKey = await visitorKey();
  await rateLimit(`voice-start:${clientKey}`, 6, 600);
  const parsed = bodySchema.safeParse(await readJson(request));
  if (!parsed.success) throw new AppError('VALIDATION_ERROR');

  const result = await startVoiceSession({ ...parsed.data, clientKey });
  if (result.ok) return NextResponse.json({ ok: true, session: result.session } satisfies StartVoiceSessionResponse);
  return NextResponse.json(
    { ok: false, error: { code: result.code, message: errorMessages[result.code] }, skipped: result.skipped } satisfies StartVoiceSessionResponse,
    { status: httpStatusFor[result.code] },
  );
});

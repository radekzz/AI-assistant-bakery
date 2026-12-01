/**
 * Route handler for `/api/voice/sessions`: starts a call with server-side admission (budget, limits) and provider selection.
 * POST(request) - same-origin, rate limited; body { capabilities: { microphone, speechRecognition, speechSynthesis, mediaRecorder, webrtc }, exclude?: provider ids }; the call language is the visitor's locale cookie (default 'cs'); returns the started session (with locale and the greeting in it) or an error with skipped providers, messages in that language.
 */
import { z } from 'zod';
import { NextResponse } from 'next/server';
import { assertSameOrigin, handle, rateLimit, readJson, visitorKey } from '@/lib/api';
import { AppError, errorMessage, httpStatusFor } from '@/lib/errors';
import { LOCALE_COOKIE, toLocale } from '@/i18n/config';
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
  const locale = toLocale(request.cookies.get(LOCALE_COOKIE)?.value);

  const result = await startVoiceSession({ ...parsed.data, clientKey, locale });
  if (result.ok) return NextResponse.json({ ok: true, session: result.session } satisfies StartVoiceSessionResponse);
  return NextResponse.json(
    { ok: false, error: { code: result.code, message: errorMessage(result.code, locale) }, skipped: result.skipped } satisfies StartVoiceSessionResponse,
    { status: httpStatusFor[result.code] },
  );
});

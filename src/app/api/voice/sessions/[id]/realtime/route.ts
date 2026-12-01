/**
 * Route handler for `/api/voice/sessions/[id]/realtime` (Premium): forwards the browser's WebRTC offer to OpenAI with the server-defined session config.
 * POST(request, { params }) - same-origin, rate limited; `params.id` is the visitor's active openai-realtime session; body { sdp }; returns the answer { sdp }.
 * Notes: instructions and tools are in the session's locale. Exactly one OpenAI call per session, claimed atomically before calling the API. If the session ended while the call was being created, the call is hung up so no unmanaged paid call is left.
 */
import { z } from 'zod';
import { assertSameOrigin, handle, ok, rateLimit, readJson, visitorKey } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { createRealtimeCall, hangupRealtimeCall } from '@/voice/server/openai-realtime';
import { claimRealtimeSlot, releaseRealtimeSlot, requireActiveSession, setExternalCallId } from '@/voice/server/sessions';
import { buildInstructions } from '@/voice/server/turn';

const bodySchema = z.object({ sdp: z.string().min(10).max(20_000) });

export const POST = handle(async (request, { params }: { params: Promise<{ id: string }> }) => {
  await assertSameOrigin();
  const { id } = await params;
  const clientKey = await visitorKey();
  await rateLimit(`voice-realtime:${clientKey}`, 5, 600);
  const session = await requireActiveSession(id, clientKey);
  if (session.providerId !== 'openai-realtime') throw new AppError('VALIDATION_ERROR');
  const parsed = bodySchema.safeParse(await readJson(request, 30_000));
  if (!parsed.success) throw new AppError('VALIDATION_ERROR');

  if (!(await claimRealtimeSlot(id))) throw new AppError('CONFLICT');
  const call = await createRealtimeCall(parsed.data.sdp, await buildInstructions(new Date(), session.locale), session.locale).catch(async (error) => {
    await releaseRealtimeSlot(id);
    throw error;
  });
  if (!(await setExternalCallId(id, call.callId))) {
    await hangupRealtimeCall(call.callId);
    throw new AppError('SESSION_EXPIRED');
  }
  return ok({ sdp: call.answerSdp });
});

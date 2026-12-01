/**
 * Route handler for `/api/voice/sessions/[id]/tool` (Premium): the realtime model asks for a tool over the WebRTC data channel and the browser relays the call here.
 * POST(request, { params }) - same-origin, rate limited; `params.id` is the visitor's active openai-realtime session; body { name, arguments (JSON string) }; returns { output, notice, endCall }.
 * Notes: execution, validation and authorization happen on the server, bound to the session and in its locale.
 */
import { z } from 'zod';
import { assertSameOrigin, handle, ok, rateLimit, readJson, visitorKey } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { executeTool } from '@/agents/receptionist/tools';
import { recordOutcome, requireActiveSession } from '@/voice/server/sessions';

const bodySchema = z.object({ name: z.string().max(64), arguments: z.string().max(10_000) });

export const POST = handle(async (request, { params }: { params: Promise<{ id: string }> }) => {
  await assertSameOrigin();
  const { id } = await params;
  const session = await requireActiveSession(id, await visitorKey());
  if (session.providerId !== 'openai-realtime') throw new AppError('VALIDATION_ERROR');
  await rateLimit(`voice-tool:${id}`, 60, 600);

  const parsed = bodySchema.safeParse(await readJson(request));
  if (!parsed.success) throw new AppError('VALIDATION_ERROR');
  let args: unknown;
  try {
    args = JSON.parse(parsed.data.arguments || '{}');
  } catch {
    args = {};
  }

  const outcome = await executeTool(parsed.data.name, args, { sessionId: id, now: new Date(), locale: session.locale });
  if (outcome.reservationOutcome) await recordOutcome(id, outcome.reservationOutcome);
  return ok({ output: outcome.result, notice: outcome.notice ?? null, endCall: Boolean(outcome.endCall) });
});

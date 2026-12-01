/**
 * Route handler for `/api/voice/sessions/[id]/end`: ends a call and settles its budget.
 * POST(request, { params }) - same-origin only; `params.id` is a session UUID owned by the visitor; body { status: completed | failed | init_failed, reason?, usage? (token counts) }.
 * Notes: idempotent; overdue sessions are settled by the server anyway.
 */
import { z } from 'zod';
import { assertSameOrigin, handle, ok, readJson, visitorKey } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { db } from '@/lib/db';
import { failSessionInit, settleSession } from '@/voice/server/sessions';

const count = z.number().int().min(0).max(10_000_000);
const bodySchema = z.object({
  status: z.enum(['completed', 'failed', 'init_failed']),
  reason: z.string().max(200).optional(),
  usage: z
    .object({ inputTextTokens: count, outputTextTokens: count, inputAudioTokens: count, outputAudioTokens: count, cachedTokens: count })
    .optional(),
});

export const POST = handle(async (request, { params }: { params: Promise<{ id: string }> }) => {
  await assertSameOrigin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new AppError('NOT_FOUND');
  const clientKey = await visitorKey();
  const parsed = bodySchema.safeParse(await readJson(request));
  if (!parsed.success) throw new AppError('VALIDATION_ERROR');

  const [owned] = await db()`select 1 from voice_sessions where id = ${id} and client_key = ${clientKey}`;
  if (!owned) throw new AppError('NOT_FOUND');

  if (parsed.data.status === 'init_failed') {
    await failSessionInit(id, clientKey, parsed.data.reason ?? 'init_failed');
  } else {
    await settleSession(id, { status: parsed.data.status, reason: parsed.data.reason, clientUsage: parsed.data.usage });
  }
  return ok({ ended: true });
});

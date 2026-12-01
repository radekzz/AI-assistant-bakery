/**
 * Route handler for `/api/voice/sessions/[id]/turn`: one conversational turn; maxDuration 60 s.
 * POST(request, { params }) - same-origin, rate limited; Economy sends JSON { text, history }, Standard sends multipart with `audio` and `history` (or `greeting=1` for the opening turn).
 */
import { assertSameOrigin, handle, ok, rateLimit, readJson, visitorKey } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { audioTurn, greetingTurn, textTurn } from '@/voice/server/turn';
import { safeJson } from '@/voice/server/llm';

export const maxDuration = 60;

export const POST = handle(async (request, { params }: { params: Promise<{ id: string }> }) => {
  await assertSameOrigin();
  const { id } = await params;
  const clientKey = await visitorKey();
  await rateLimit(`voice-turn:${id}`, 60, 600);

  if ((request.headers.get('content-type') ?? '').startsWith('multipart/form-data')) {
    const form = await request.formData();
    if (form.get('greeting') === '1') return ok(await greetingTurn(id, clientKey));
    const audio = form.get('audio');
    if (!(audio instanceof Blob)) throw new AppError('VALIDATION_ERROR');
    return ok(await audioTurn(id, clientKey, audio, safeJson(String(form.get('history') ?? '[]'))));
  }
  const body = (await readJson(request)) as { text?: unknown; history?: unknown };
  return ok(await textTurn(id, clientKey, { text: body.text, history: body.history }));
});

/**
 * Minimal text-LLM adapters with function calling (Strategy pattern). Plain fetch keeps dependencies small and
 * makes the request shape explicit and reviewable.
 *
 * - AgentMessage, ToolCall, ToolDefinition, LlmUsage, LlmResponse: provider-neutral types.
 * - ChatLlm: { model, complete(system, messages, tools) }.
 * - geminiLlm(): Gemini adapter (generateContent REST, GEMINI_API_KEY / GEMINI_MODEL).
 * - openAiLlm(): OpenAI adapter (Chat Completions, OPENAI_API_KEY / OPENAI_TEXT_MODEL).
 * - safeJson(value): JSON.parse that returns {} on invalid input.
 *
 * Notes: Gemini model parts are replayed unchanged so thought signatures are preserved; Gemini thinking tokens are
 * billed as output. Function calling in OpenAI Chat Completions requires reasoning_effort "none" for this model
 * family. Requests time out after 20 s.
 */
import 'server-only';
import { env } from '@/lib/env';
import { AppError } from '@/lib/errors';
import { MAX_OUTPUT_TOKENS } from '@/agents/receptionist/guardrails';

export type AgentMessage =
  | { role: 'user'; text: string }
  | { role: 'assistant'; text: string }
  | { role: 'assistant_tools'; calls: ToolCall[]; raw?: unknown }
  | { role: 'tool'; callId: string; name: string; result: unknown };

export interface ToolCall {
  id: string;
  name: string;
  args: unknown;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface LlmUsage {
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
}

export interface LlmResponse {
  text: string | null;
  calls: ToolCall[];
  raw?: unknown;
  usage: LlmUsage;
}

export interface ChatLlm {
  model: string;
  complete(system: string, messages: AgentMessage[], tools: ToolDefinition[]): Promise<LlmResponse>;
}

const TIMEOUT_MS = 20_000;

async function postJson(url: string, headers: Record<string, string>, body: unknown): Promise<Record<string, unknown>> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    throw new AppError('PROVIDER_ERROR', undefined, { status: response.status, detail });
  }
  return (await response.json()) as Record<string, unknown>;
}

interface GeminiPart {
  text?: string;
  functionCall?: { name: string; args?: unknown; id?: string };
  functionResponse?: { name: string; id?: string; response: unknown };
  thought?: boolean;
  thoughtSignature?: string;
}

export function geminiLlm(): ChatLlm {
  const { GEMINI_API_KEY, GEMINI_MODEL } = env();
  if (!GEMINI_API_KEY) throw new AppError('NO_PROVIDER_AVAILABLE');
  return {
    model: GEMINI_MODEL,
    async complete(system, messages, tools) {
      const contents: { role: 'user' | 'model'; parts: GeminiPart[] }[] = [];
      for (const message of messages) {
        if (message.role === 'user') contents.push({ role: 'user', parts: [{ text: message.text }] });
        else if (message.role === 'assistant') contents.push({ role: 'model', parts: [{ text: message.text }] });
        else if (message.role === 'assistant_tools') contents.push({ role: 'model', parts: message.raw as GeminiPart[] });
        else {
          const part: GeminiPart = { functionResponse: { name: message.name, id: message.callId, response: { result: message.result } } };
          const last = contents[contents.length - 1];
          if (last?.role === 'user' && last.parts.every((p) => p.functionResponse)) last.parts.push(part);
          else contents.push({ role: 'user', parts: [part] });
        }
      }

      const data = await postJson(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent`,
        { 'x-goog-api-key': GEMINI_API_KEY },
        {
          systemInstruction: { parts: [{ text: system }] },
          contents,
          tools: [{ functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: t.parameters })) }],
          generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS, temperature: 0.4, thinkingConfig: { thinkingLevel: 'minimal' } },
        },
      );

      const candidate = (data.candidates as { content?: { parts?: GeminiPart[] } }[] | undefined)?.[0];
      const parts = candidate?.content?.parts ?? [];
      const usage = (data.usageMetadata ?? {}) as Record<string, number | undefined>;
      const calls = parts
        .filter((p) => p.functionCall)
        .map((p, index) => ({ id: p.functionCall!.id ?? `call_${index}`, name: p.functionCall!.name, args: p.functionCall!.args ?? {} }));
      const text = parts
        .filter((p) => p.text && !p.thought)
        .map((p) => p.text)
        .join('')
        .trim();
      return {
        text: text || null,
        calls,
        raw: parts,
        usage: {
          inputTokens: (usage.promptTokenCount ?? 0) + (usage.toolUsePromptTokenCount ?? 0),
          cachedTokens: usage.cachedContentTokenCount ?? 0,
          outputTokens: (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0),
        },
      };
    },
  };
}

export function openAiLlm(): ChatLlm {
  const { OPENAI_API_KEY, OPENAI_TEXT_MODEL } = env();
  if (!OPENAI_API_KEY) throw new AppError('NO_PROVIDER_AVAILABLE');
  return {
    model: OPENAI_TEXT_MODEL,
    async complete(system, messages, tools) {
      const chat: Record<string, unknown>[] = [{ role: 'developer', content: system }];
      for (const message of messages) {
        if (message.role === 'user' || message.role === 'assistant') chat.push({ role: message.role, content: message.text });
        else if (message.role === 'assistant_tools') {
          chat.push({
            role: 'assistant',
            content: null,
            tool_calls: message.calls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args ?? {}) } })),
          });
        } else chat.push({ role: 'tool', tool_call_id: message.callId, content: JSON.stringify(message.result) });
      }

      const data = await postJson(
        'https://api.openai.com/v1/chat/completions',
        { authorization: `Bearer ${OPENAI_API_KEY}` },
        {
          model: OPENAI_TEXT_MODEL,
          messages: chat,
          tools: tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } })),
          reasoning_effort: 'none',
          max_completion_tokens: MAX_OUTPUT_TOKENS,
        },
      );

      const message = (data.choices as { message: { content: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[] } }[])[0]
        ?.message;
      const usage = (data.usage ?? {}) as { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };
      return {
        text: message?.content?.trim() || null,
        calls: (message?.tool_calls ?? []).map((c) => ({ id: c.id, name: c.function.name, args: safeJson(c.function.arguments) })),
        usage: {
          inputTokens: usage.prompt_tokens ?? 0,
          cachedTokens: usage.prompt_tokens_details?.cached_tokens ?? 0,
          outputTokens: usage.completion_tokens ?? 0,
        },
      };
    },
  };
}

export function safeJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}

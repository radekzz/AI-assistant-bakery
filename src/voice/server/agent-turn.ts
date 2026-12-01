/**
 * One conversational turn for text-based providers (Economy and Standard).
 *
 * - runAgentTurn({ llm, instructions, history, userText, ctx, execute? }): model -> tool calls (executed on the
 *   server) -> model ... -> spoken reply, at most MAX_TOOL_ROUNDS_PER_TURN tool rounds (the last round offers no
 *   tools). Tool definitions and the apology fallback reply are in ctx.locale (default 'cs'). Returns reply, endCall,
 *   the last notice/outcome and summed token usage.
 *
 * Notes: the model only sees tool results; it never touches the database directly.
 */
import 'server-only';
import { defaultLocale } from '@/i18n/config';
import { textFor } from '@/i18n/server-text';
import { MAX_TOOL_ROUNDS_PER_TURN } from '@/agents/receptionist/guardrails';
import { executeTool, toolDefinitions, type ToolContext, type ToolOutcome } from '@/agents/receptionist/tools';
import type { ConversationTurn, VoiceReservationNotice } from '../types';
import type { AgentMessage, ChatLlm, LlmUsage } from './llm';

export interface AgentTurnResult {
  reply: string;
  endCall: boolean;
  notice?: VoiceReservationNotice;
  outcome?: ToolOutcome['reservationOutcome'];
  usage: LlmUsage;
}

export async function runAgentTurn(input: {
  llm: ChatLlm;
  instructions: string;
  history: ConversationTurn[];
  userText: string;
  ctx: ToolContext;
  execute?: typeof executeTool;
}): Promise<AgentTurnResult> {
  const execute = input.execute ?? executeTool;
  const locale = input.ctx.locale ?? defaultLocale;
  const fallbackReply = textFor('voice.fallbackReply', locale);
  const tools = toolDefinitions(locale);
  const messages: AgentMessage[] = [...input.history.map((t) => ({ role: t.role, text: t.text }) as AgentMessage), { role: 'user', text: input.userText }];
  const usage: LlmUsage = { inputTokens: 0, cachedTokens: 0, outputTokens: 0 };
  let notice: VoiceReservationNotice | undefined;
  let outcome: ToolOutcome['reservationOutcome'];
  let endCall = false;

  for (let round = 0; round <= MAX_TOOL_ROUNDS_PER_TURN; round++) {
    const response = await input.llm.complete(input.instructions, messages, round === MAX_TOOL_ROUNDS_PER_TURN ? [] : tools);
    usage.inputTokens += response.usage.inputTokens;
    usage.cachedTokens += response.usage.cachedTokens;
    usage.outputTokens += response.usage.outputTokens;

    if (response.calls.length === 0) {
      return { reply: response.text ?? fallbackReply, endCall, notice, outcome, usage };
    }

    messages.push({ role: 'assistant_tools', calls: response.calls, raw: response.raw });
    for (const call of response.calls) {
      const result = await execute(call.name, call.args, input.ctx);
      notice = result.notice ?? notice;
      outcome = result.reservationOutcome ?? outcome;
      endCall = endCall || Boolean(result.endCall);
      messages.push({ role: 'tool', callId: call.id, name: call.name, result: result.result });
    }
  }
  return { reply: fallbackReply, endCall, notice, outcome, usage };
}

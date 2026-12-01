/**
 * One conversational turn for text-based providers (Economy and Standard).
 *
 * - runAgentTurn({ llm, instructions, history, userText, ctx, execute? }): model -> tool calls (executed on the
 *   server) -> model ... -> spoken reply, at most MAX_TOOL_ROUNDS_PER_TURN tool rounds (the last round offers no
 *   tools). Returns reply, endCall, the last notice/outcome and summed token usage; falls back to an apology reply.
 *
 * Notes: the model only sees tool results; it never touches the database directly.
 */
import 'server-only';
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

const FALLBACK_REPLY = 'Omlouvám se, teď se mi to nepodařilo. Rezervaci můžete udělat také online na našem webu.';

export async function runAgentTurn(input: {
  llm: ChatLlm;
  instructions: string;
  history: ConversationTurn[];
  userText: string;
  ctx: ToolContext;
  execute?: typeof executeTool;
}): Promise<AgentTurnResult> {
  const execute = input.execute ?? executeTool;
  const tools = toolDefinitions();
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
      return { reply: response.text ?? FALLBACK_REPLY, endCall, notice, outcome, usage };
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
  return { reply: FALLBACK_REPLY, endCall, notice, outcome, usage };
}

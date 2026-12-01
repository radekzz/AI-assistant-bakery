/**
 * Guardrails around the receptionist LLM: limits that cap cost and abuse.
 *
 * - MAX_USER_TEXT_CHARS, MAX_HISTORY_TURNS, MAX_TOOL_ROUNDS_PER_TURN, MAX_OUTPUT_TOKENS,
 *   MAX_FAILED_VERIFICATIONS_PER_CALL: the limits.
 * - sanitizeHistory(history): normalizes untrusted conversation history from the browser (valid turns only,
 *   last MAX_HISTORY_TURNS, sanitized text, empty turns dropped).
 * - sanitizeUserText(text): strips control characters and truncates to MAX_USER_TEXT_CHARS, so a single turn
 *   cannot carry a huge prompt.
 *
 * Notes: the real protection is that every tool validates its input and enforces business rules on the server.
 */

import type { ConversationTurn } from '@/voice/types';

export const MAX_USER_TEXT_CHARS = 600;
export const MAX_HISTORY_TURNS = 30;
export const MAX_TOOL_ROUNDS_PER_TURN = 6;
export const MAX_OUTPUT_TOKENS = 400;
export const MAX_FAILED_VERIFICATIONS_PER_CALL = 5;

export function sanitizeHistory(history: unknown): ConversationTurn[] {
  if (!Array.isArray(history)) return [];
  return history
    .filter(
      (turn): turn is ConversationTurn =>
        typeof turn === 'object' && turn !== null && (turn.role === 'user' || turn.role === 'assistant') && typeof turn.text === 'string',
    )
    .slice(-MAX_HISTORY_TURNS)
    .map((turn) => ({ role: turn.role, text: sanitizeUserText(turn.text) }))
    .filter((turn) => turn.text.length > 0);
}

export function sanitizeUserText(text: string): string {
  return text
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, MAX_USER_TEXT_CHARS);
}

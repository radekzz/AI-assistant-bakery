/**
 * Unit tests of the receptionist instructions per call language: Czech by default with the Czech greeting and
 * resolved dates, English for an English session with the English greeting, English dates and the same rules
 * (codes and phone numbers spelled, no invented prices, tools as the only source of facts).
 */
import { describe, expect, it } from 'vitest';
import { receptionistInstructions } from '@/agents/receptionist/instructions';

const base = { bakeryName: 'Pekárna U Kvásku', timezone: 'Europe/Prague', now: new Date('2026-12-01T09:00:00Z') };

describe('receptionist instructions', () => {
  it('are Czech by default', () => {
    const text = receptionistInstructions({ ...base, greeting: 'Dobrý den' });
    expect(text).toContain('Mluvíš česky');
    expect(text).toContain('„Dobrý den“');
    expect(text).toContain('(2026-12-02)');
    expect(receptionistInstructions({ ...base, greeting: 'Dobrý den', locale: 'cs' })).toBe(text);
  });

  it('are English for an English session, with the same rules', () => {
    const text = receptionistInstructions({ ...base, greeting: 'Hello', locale: 'en' });
    expect(text).toContain('You speak English');
    expect(text).toContain('Opening greeting: "Hello"');
    expect(text).toContain('Wednesday 2 December (2026-12-02)');
    expect(text).toContain('codeSpoken');
    expect(text).toContain('"seven, three, two. one, two, three. four, five, six"');
    expect(text).toContain('Never invent anything, especially not prices');
    expect(text).not.toContain('Mluvíš česky');
  });
});

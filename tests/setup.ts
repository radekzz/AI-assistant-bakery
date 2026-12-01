/**
 * Vitest setup file, loaded before every test file. No network, no paid APIs:
 * - mocks @/events/inngest with an in-memory recorder (globalThis.__sentEvents); tests assert
 *   which events were published and invoke consumers directly,
 * - wraps fetch to throw on any openai.com / googleapis.com call,
 * - mocks @/lib/mailer so e-mails are recorded in globalThis.__sentMails instead of sent;
 *   set globalThis.__mailConfigured = false to simulate missing SMTP.
 */
import { vi } from 'vitest';

const { sentEvents } = vi.hoisted(() => {
  const sentEvents: { id?: string; name: string; data: Record<string, unknown> }[] = [];
  (globalThis as { __sentEvents?: typeof sentEvents }).__sentEvents = sentEvents;
  return { sentEvents };
});

vi.mock('@/events/inngest', () => ({
  inngest: {
    send: vi.fn(async (events: { id?: string; name: string; data: Record<string, unknown> }[]) => {
      sentEvents.push(...events);
      return { ids: events.map((e) => e.id) };
    }),
    createFunction: vi.fn(() => ({})),
  },
}));

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (/openai\.com|googleapis\.com/.test(url)) throw new Error(`Blocked external AI call in tests: ${url}`);
  return realFetch(input, init);
}) as typeof fetch;

const { sentMails } = vi.hoisted(() => {
  const sentMails: { to: string; subject: string; text: string; html: string }[] = [];
  (globalThis as { __sentMails?: typeof sentMails }).__sentMails = sentMails;
  return { sentMails };
});

vi.mock('@/lib/mailer', () => ({
  isMailConfigured: async () => (globalThis as { __mailConfigured?: boolean }).__mailConfigured !== false,
  sendMail: vi.fn(async (message: { to: string; subject: string; text: string; html: string }) => {
    sentMails.push(message);
  }),
}));

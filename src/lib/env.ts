/**
 * Server environment, validated with zod.
 * - env(): returns the parsed and cached ServerEnv; validated lazily on first use so a missing optional key (e.g. an AI
 *   provider) never breaks the whole application. Throws on invalid config, including missing demo secrets when
 *   DEMO_ACCESS_ENABLED=true and DEMO_SESSION_SECRET shorter than 32 characters.
 * - ServerEnv: type of the environment. APP_SECRET (min. 32 chars) derives reservation access tokens. SMTP_URL is any SMTP
 *   provider (e.g. smtp://user:pass@host:587; locally Mailpit from the Supabase CLI at smtp://127.0.0.1:54325); unset = e-mails skipped.
 */
import 'server-only';
import { z } from 'zod';

const booleanFromString = z
  .enum(['true', 'false'])
  .default('true')
  .transform((value) => value === 'true');

const optionalString = z
  .string()
  .optional()
  .transform((value) => (value && value.trim() !== '' ? value.trim() : undefined));

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  NEXT_PUBLIC_APP_URL: z.url().default('http://localhost:3000'),
  BAKERY_TIMEZONE: z.string().default('Europe/Prague'),
  APP_SECRET: z.string().min(32, 'APP_SECRET must be at least 32 characters'),

  DEMO_ACCESS_ENABLED: booleanFromString,
  DEMO_ACCESS_PASSWORD: optionalString,
  DEMO_SESSION_SECRET: optionalString,
  DEMO_SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),

  GEMINI_API_KEY: optionalString,
  GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),

  OPENAI_API_KEY: optionalString,
  OPENAI_TEXT_MODEL: z.string().default('gpt-6-luna'),
  OPENAI_STT_MODEL: z.string().default('gpt-transcribe'),
  OPENAI_TTS_MODEL: z.string().default('gpt-4o-mini-tts'),
  OPENAI_TTS_VOICE: z.string().default('marin'),
  OPENAI_REALTIME_MODEL: z.string().default('gpt-realtime-2.1-mini'),
  OPENAI_REALTIME_VOICE: z.string().default('marin'),

  SMTP_URL: optionalString,
  MAIL_FROM: z.string().default('Pekárna U Kvásku <rezervace@pekarna-u-kvasku.test>'),

  INNGEST_EVENT_KEY: optionalString,
  INNGEST_SIGNING_KEY: optionalString,
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cached: ServerEnv | undefined;

export function env(): ServerEnv {
  if (cached) return cached;
  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
    throw new Error(`Invalid server environment: ${issues}`);
  }
  const value = parsed.data;
  if (value.DEMO_ACCESS_ENABLED && (!value.DEMO_ACCESS_PASSWORD || !value.DEMO_SESSION_SECRET)) {
    throw new Error('DEMO_ACCESS_PASSWORD and DEMO_SESSION_SECRET are required when DEMO_ACCESS_ENABLED=true');
  }
  if (value.DEMO_SESSION_SECRET && value.DEMO_SESSION_SECRET.length < 32) {
    throw new Error('DEMO_SESSION_SECRET must be at least 32 characters');
  }
  cached = value;
  return value;
}

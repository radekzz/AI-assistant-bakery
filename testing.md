# Testing

## Overview

| Layer | Tool | Location | Needs | Command |
|---|---|---|---|---|
| Unit | Vitest | `tests/unit` | nothing | `npm test` |
| Integration | Vitest | `tests/integration` | local Supabase Postgres (`npm run db:start`) | `npm run test:integration` |
| E2E | Playwright (Chromium) | `tests/e2e` | local Supabase, admin user, `npx playwright install chromium` | `npm run test:e2e` |
| Static | `tsc`, ESLint, `next build` | – | – | `npm run typecheck && npm run lint && npm run build` |

## Isolation

- **Integration tests** recreate the database `bakeplan_test` from the real migration and seed on every run (`tests/global-setup.ts`). A small stand-in for `auth.jwt()` is created so that the RLS policies can be tested. Each test calls `resetDatabase()` (`tests/integration/helpers.ts`), which truncates all tables, re-seeds them and opens every weekday.
- **E2E tests** build the app and run it with `next start` on port 3100 against a fresh `bakeplan_e2e` database. They use their own Inngest Dev Server on port 8290 (`playwright.config.ts`). The development database and the dev server on port 3000 are never touched. Supabase Auth is shared, so the admin user must exist (`npm run setup:admin`).
- Files run sequentially (`fileParallelism: false`, Playwright `workers: 1`) because they share a database.

## External services

- **Inngest** is mocked in Vitest (`tests/setup.ts` records `inngest.send`). Tests deliver outbox events to the consumers directly.
- **E-mail** is mocked in Vitest (`tests/setup.ts` records `sendMail`). The E2E test sends through the real SMTP path into local Mailpit and reads it back via its API.
- **AI APIs are never called.** `fetch` to `openai.com` and `googleapis.com` throws in Vitest. The agent loop is tested with a scripted `ChatLlm`. E2E uses fake keys only to mark providers as configured and never starts a real call.
- **The mock LLM is test-only.** It is not a voice provider.

## Coverage by risk

| Unit | Integration | E2E |
|---|---|---|
| Buffer math, capacity priority, manual adjustment | Reservation create, update, move and cancel; outbox in the same transaction | Demo gate, wrong password, robots |
| Cutoff, DST, local dates, slots, prices, phone numbers | Concurrent reservations versus capacity | Online reservation, cancel, lookup |
| Router selection, fallback reasons, recovery | Idempotent create and replay conflicts, price snapshot | Admin login, manual reservation → plan via Inngest |
| Budget evaluation, settlement, pricing in integers | Planner: duplicate events, moved reservations, freeze, closing, concurrent recalculation | Product buffer update → plan |
| Cookie signing, guardrails, event → dates | Outbox failure and recovery | Provider configuration, automatic budget fallback (UI + API) |
| | Voice admission under concurrency, limits, expiry, init failure, turn lease, realtime slot | Unauthorized API access (401 / 403 / 404) |
| | Tools: validation, confirmation, verification limit, full mocked agent turn | Mobile viewport |
| | RLS and grants as `anon`, `authenticated` and admin | |

## Not automated

- **Manual smoke test of the three real voice providers.** It needs API keys and was not done yet (see TODO.md). For each provider:
  - make one Czech call,
  - check the greeting, a product question, and a reservation with confirmation,
  - hang up,
  - check the usage row in Settings.
- **Realtime push to the admin.** It was verified manually with a script: an admin receives change payloads, while an anonymous subscriber receives only an empty event with `401 Unauthorized`. The E2E uses a separate database, so it relies on reloads instead.
- **Print layout and an accessibility audit (axe or a screen reader).**

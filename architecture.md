# BakePlan – Architecture

## 1. Architectural goals

1. **One source of truth.** Postgres decides availability, prices, capacity and budget. Browsers and AI models never do.
2. **Same rules for every channel.** The web form, the AI receptionist and staff all call one Reservation Service.
3. **Predictable numbers.** The production plan and the AI budget are plain deterministic code that the owner can verify by hand.
4. **Keep working when something fails.** AI providers, Inngest and Realtime are optional for taking reservations: there is a fallback, a retry or a refresh.
5. **Small and readable.** One deployable unit, plain functions, a few explicit modules, minimal dependencies (`postgres`, `zod`, `inngest`, `@supabase/*`).

## 2. System context diagram

```mermaid
flowchart LR
  customer([Customer]) -- browser --> app
  staff([Owner / staff]) -- browser --> app
  subgraph app [Next.js app on Vercel]
    web[Customer pages and server actions]
    admin[Admin pages and server actions]
    voiceApi[Voice API routes]
    inngestRoute["/api/inngest"]
  end
  app -- SQL --> pg[(Supabase Postgres)]
  admin -. login .-> auth[Supabase Auth]
  pg -- changes --> rt[Supabase Realtime] -. refresh signal .-> staff
  app -- events --> inngest[Inngest Cloud] -- invokes --> inngestRoute
  voiceApi -- tools, LLM --> gemini[Gemini API]
  voiceApi -- STT, LLM, TTS, Realtime SDP --> openai[OpenAI API]
  customer -. WebRTC audio .-> openai
```

## 3. Module responsibilities

| Module | Responsibility |
|---|---|
| `src/proxy.ts`, `modules/access` | Global demo gate (signed cookie), `noindex` header, admin session refresh |
| `modules/auth` | Admin authorization (`getUser()` + `app_metadata.role`) |
| `modules/settings` | Bakery settings (opening hours, cutoff, slots) |
| `modules/products` | Product catalog and admin CRUD. Capacity decrease guard. Emits product events |
| `modules/reservations` | `rules.ts`: pure rules (cutoff, hours, slots, price). `service.ts`: transactional Reservation Service. `availability.ts`: read model |
| `modules/production` | `calculate.ts`: pure plan math. `planner.ts`: event consumer, recalculation, manual adjustment |
| `events` | Event definitions, transactional outbox, publisher, Inngest functions |
| `agents/receptionist` | Instructions, whitelisted tools, guardrails (LLM-facing) |
| `voice` | Provider types, pricing, budget controller, router (pure). `server/`: sessions, LLM adapters, audio, realtime. `client/`: browser providers |
| `app` | Routes, pages and server actions. Thin: parse the input, authorize, call a module |

## 4. Dependency direction

```mermaid
flowchart TD
  app[app: routes, pages, actions] --> modules
  app --> voice
  voice --> agents[agents/receptionist]
  agents --> modules[modules: reservations, products, production, settings]
  modules --> events
  modules --> lib[lib: db, env, time, money, errors]
  events --> lib
```

- **Pure core.** `rules.ts`, `calculate.ts`, `budget.ts`, `router.ts` and `pricing.ts` have no I/O. They are unit-tested directly.
- **No AI dependency in the domain.** AI providers depend on the shared tools; the domain never depends on an AI provider.
- **Dependency inversion where it pays off.** `runAgentTurn` receives a `ChatLlm` strategy (Gemini or OpenAI, or a mock in tests) and an `executeTool` function.

## 5. Reservation flow

```mermaid
sequenceDiagram
  participant C as Channel (web / voice tool / staff)
  participant S as Reservation Service
  participant DB as Postgres
  participant O as Outbox publisher
  participant I as Inngest
  participant P as Production Planner
  C->>S: createReservation(input, idempotencyKey)
  S->>S: Zod validation, cutoff, opening hours, slot
  S->>DB: BEGIN; SELECT products FOR UPDATE (id order)
  S->>DB: idempotency check; sum reserved; capacity check
  S->>DB: INSERT reservation + items (price snapshot) + outbox event
  S->>DB: COMMIT
  S->>O: publish(event ids)
  O->>I: send (event id = outbox id)
  I->>P: production-planner(event)
  P->>DB: recalculate day from current data
```

- **Pricing.** The service computes the price from DB prices. Each item stores `unit_price_minor` as a snapshot.
- **Changes.** Products already in the reservation keep their snapshot price; only newly added products use today's price.
- **Customer access.** The access token is `HMAC(APP_SECRET, idempotencyKey)`. Only its SHA-256 hash is stored. Because the token is derived, an idempotent retry returns the same link, and a lookup by code + e-mail or phone can regenerate it without the server ever storing it.

## 6. Voice provider architecture

| | Economy `browser-gemini` | Standard `openai-pipeline` | Premium `openai-realtime` |
|---|---|---|---|
| Speech in | Web Speech API (browser) | Browser VAD + MediaRecorder → `/v1/audio/transcriptions` | WebRTC audio to OpenAI |
| Thinking | Gemini `generateContent` with function calling (server) | OpenAI Chat Completions with tools (server) | Realtime model |
| Speech out | `speechSynthesis` (browser) | `/v1/audio/speech` MP3 | WebRTC audio |
| Tools | executed in the server turn loop | executed in the server turn loop | data channel → browser → `/tool` route → server |
| Usage | measured on the server | measured on the server (TTS estimated by length) | `response.done` reported by the browser, floored by a duration estimate |

The common browser interface (`voice/client/provider.ts`) covers only what all three share: `connect`, `setMuted`, `disconnect`, plus events (activity, notice, end, error). Capability detection and usage reporting are part of it.

The internals stay different on purpose. Economy and Standard are turn-based HTTP; Premium is a streaming WebRTC session.

Shared by all three providers:

- the same instructions (`receptionistInstructions`),
- the same tools (`executeTool`),
- the same Reservation Service and the same events.

**Premium uses the "unified interface".** The server forwards the browser's SDP offer to `POST /v1/realtime/calls` together with the session config (instructions, tools, `max_output_tokens`). The reasons:

1. No API key or ephemeral token reaches the browser.
2. The browser cannot change the instructions or the tools.
3. The server learns the `call_id` and can call `POST /v1/realtime/calls/{id}/hangup`.

## 7. Provider selection and fallback

`voice/router.ts` is a pure function. Candidates are ordered by the preferred provider first, then by priority. A candidate is skipped when it is:

- excluded (it failed during this call attempt),
- disabled,
- not configured (missing key),
- unsupported by the browser,
- temporarily unavailable (5 minutes after an initialization failure),
- out of budget, or over the threshold,
- a paid provider while the global threshold is reached or the daily paid-call limit is used up.

With automatic fallback off, only the preferred provider is considered. When no provider is left, the UI offers the online reservation.

**Initialization failure** (microphone, SDP, greeting TTS):

1. The browser reports `init_failed`.
2. The server settles the session and marks the provider unavailable (`voice.provider.unavailable`).
3. The browser requests a new session, excluding that provider. The server picks the next one (`voice.provider.switched`).

A call that fails after it has started is ended. The customer gets "Zavolat znovu" or the online form. Migrating a live call to another provider is not part of P0.

## 8. Budget management

All amounts are integer micro-USD. Prices live in `voice/pricing.ts`, separate from the budget logic.

**Admission** (`startVoiceSession`), in one transaction under `pg_advisory_xact_lock`:

1. Expire overdue sessions.
2. Check the per-visitor limits, then `max_concurrent_calls`.
3. Compute committed = settled cost + reserved amount of active calls, per provider and globally, per day and per month (in bakery time).
4. Select a provider.
5. Insert the session with `reserved_micros = ceil(estimated_per_minute_micros × max_call_seconds / 60)` and emit `voice.call.started`.

Concurrent admissions are serialized, so two calls cannot both take the last part of a budget (integration test).

**During a call** (Economy, Standard): every turn adds measured cost to `accrued_micros`. Once it reaches the reserved amount, the server refuses further turns and ends the call.

**Settlement:**

- Economy and Standard are charged the measured cost.
- Realtime is charged `max(client-reported usage cost, duration × conservative rate)`.
- When nothing is known, the full reservation is charged. Unknown usage is stored as `NULL`, never as 0.

**Enforcement without the browser:**

- `voice-session-watchdog` sleeps until `expires_at` and then expires the session, including the realtime hang-up.
- `outbox-recovery` also sweeps overdue sessions every 5 minutes.

**Threshold and exhaustion events** are written once per scope and period, as operational records.

## 9. Event-driven architecture

Event envelope: `{ id, type, version, occurredAt, correlationId, payload }`. The outbox row holds the envelope; the payload goes to Inngest as `data`, with `_meta`.

| Event | Producer | Consumer / purpose |
|---|---|---|
| `reservation.created / updated / cancelled` | Reservation Service | Production Planner |
| `reservation.created` | Reservation Service | Confirmation e-mail (separate function, so a mail outage never delays planning; `confirmation_email_sent_at` prevents duplicates on replay) |
| `product.updated`, `production.buffer.updated`, `production.capacity.updated` | Products | Production Planner (whole horizon) |
| `production.recalculation.requested` | Settings save, admin "Recalculate" | Production Planner |
| `day.started` | midnight cron | Production Planner: final calculation and close of today, new horizon day |
| `production.plan.updated` | Planner | operational record (admin refresh goes through Realtime on `production_plans`) |
| `voice.call.started` | Session admission | Watchdog (server-side maximum duration) |
| `voice.call.completed / failed`, `voice.provider.unavailable / switched`, `voice.budget.threshold.reached / exhausted` | Voice sessions | operational records |

`voice.usage.recorded` from the brief is not emitted. Usage is stored on the session row and `voice.call.completed` carries the cost, so a separate event would have no consumer.

Payloads carry IDs and dates only, never names, phone numbers or e-mails. The e-mail consumer loads the address from the database.

## 10. Transactional outbox

- `enqueueEvent(tx, …)` inserts into `outbox_events` in the same transaction as the business change.
- After commit, `publishAfterCommit(ids)` sends the events to Inngest and sets `published_at`. On failure it records `attempts` and `last_error` and never throws.
- The `outbox-recovery` cron (every 5 minutes) republishes everything that is still unpublished. It uses `FOR UPDATE SKIP LOCKED`, so parallel runs are safe.
- The Inngest event id is the outbox id. A resend after an unknown outcome is de-duplicated by Inngest, and consumers are idempotent anyway.

This gives at-least-once delivery without a running broker or process.

## 11. Production planning

```text
reserved        = Σ quantities of non-cancelled reservations (confirmed + collected + no_show)
calculated      = fixed ? value : ceil(reserved × value / 100); then max(calculated, minimum)
applied buffer  = min(calculated, max(capacity − reserved, 0))
auto            = reserved + applied buffer
final           = max(reserved, auto + manual_adjustment)     -- generated column
```

**Deterministic and idempotent.** Each recalculation rebuilds the day from current rows. It never adds or subtracts event payload values, so duplicate or reordered events converge to the same result (tested).

**Stale writes.** Recalculations of one day serialize on the `production_plans` row lock. In READ COMMITTED, the transaction that gets the lock later also reads newer data, so an older calculation cannot overwrite a newer one. `version` increments with every recalculation.

**Cutoff.** Configurable (`bakery_settings.cutoff_mode`):

- `previous_closing` (seeded): reservations for day D close at the closing time of the last open day before D, because the overnight bake starts after closing (Tuesday → Monday 18:00; Monday after a closed Sunday → Saturday 12:00).
- `fixed`: (D − `cutoff_days_before`) at `cutoff_time`; 0 days and 00:00 is the brief's default.

Then:

- New reservations for a closed day are rejected with `nextAvailableDate`.
- The first recalculation after the cutoff is the final one and sets `closed_at`. The `outbox-recovery` cron runs it within 5 minutes of the cutoff (`closeDuePlans`); any event for the day after the cutoff closes it immediately; `day.started` at midnight is a backstop. After that, automatic recalculations skip the day.
- Race at the cutoff instant: the reservation transaction holds a share lock on the day's `production_plans` row and refuses a closed plan, while closing takes `FOR UPDATE`. Either the closing run counts the reservation or the reservation is refused, never "confirmed but not baked". The same check refuses days whose plan was closed before a settings change moved the cutoff later.
- Collecting reservations therefore never lowers what had to be baked.
- The manual adjustment stays editable.
- Remaining gap: a buffer or capacity edit within the ≤ 5 minutes between the cutoff and the closing run is still applied by that run.

**Capacity.** Reservations are validated against capacity under the product lock. A capacity decrease below already confirmed quantities is refused, and the conflicting days are listed.

**Why no LLM.** The plan is arithmetic with clear business rules. An LLM would add cost and latency, and its results would not be reproducible. The owner must be able to trust and check every number.

## 12. Database model

```mermaid
erDiagram
  products ||--o{ reservation_items : "snapshot of"
  reservations ||--|{ reservation_items : contains
  production_plans ||--|{ production_plan_items : contains
  products ||--o{ production_plan_items : planned
  voice_providers ||--o{ voice_sessions : serves
  voice_providers ||--|| voice_settings : preferred
  reservations |o--o{ voice_sessions : outcome
```

Other tables: `bakery_settings` (singleton), `outbox_events`, `processed_events` (consumer de-dupe), `rate_limits` (fixed windows, shared across serverless instances) and `product_images`.

**Product photos** are stored as `bytea` in `product_images` and served by `GET /api/product-images/{id}` (immutable cache headers, `nosniff`, sandbox CSP). The local Supabase stack runs without Storage and Vercel has no persistent disk, and the images are few and small (≤ 2 MB, JPEG/PNG/WebP detected from the bytes; SVG is refused because it can carry script). The route is public like `/public/products/*.svg` (photos are not sensitive) and CDN-cacheable (`s-maxage`). `imageUrl` accepts only uploaded photos and the bundled illustrations, never external hosts. Unused uploads are deleted by the 5-minute cron after one day. Moving to Supabase Storage later only changes `src/modules/products/images.ts` and the URLs.

Deliberate simplifications compared with the suggested tables:

- **Budget reservations** are columns on `voice_sessions` (`reserved_micros`, `accrued_micros`, `cost_micros`), not a separate `voice_budget_reservations` table. There is exactly one reservation per call, so a separate table would add joins with no new information.
- **Usage counters** are on `voice_sessions` too (no separate `voice_usage` table), for the same reason.
- **Provider settings** are relational rows in `voice_providers` instead of JSON, so they get typed and constrained columns.

Conventions:

- Money is stored as integers: CZK in haléř (1/100 CZK), AI cost in micro-USD.
- Timestamps are `timestamptz` (UTC). Business dates (`pickup_date`, `plan_date`) are bakery-local `date`.

## 13. Realtime updates

The admin subscribes to `postgres_changes` on `reservations` and `production_plans`. RLS allows `SELECT` only to admins.

Any change triggers `router.refresh()`, so the page re-renders from the server. Realtime only signals; it is not the source of truth.

Verified locally: an admin receives the change payload, and an anonymous subscriber gets only an empty event with `401 Unauthorized`, so no data leaks. The only thing a direct Realtime subscriber learns is that something changed.

When the channel is down, the header shows "Offline" and the page refreshes every 60 s. After a reconnect it reloads immediately.

## 14. Authentication and authorization

| Layer | Mechanism |
|---|---|
| Demo gate | `bp_demo` cookie with value `exp.visitorId.HMAC-SHA256`. `HttpOnly`, `SameSite=Lax`, `Secure` in production, configurable TTL. Checked in the proxy and again in API routes (`visitorKey()`). Brute force is limited to 10 attempts per IP and 300 globally per 15 minutes, with a constant-time compare |
| Admin | Supabase Auth email + password, sign-up disabled. `getUser()` verifies the JWT with Auth. The role comes from `app_metadata` (only the service role can write it). Every admin page goes through `requireAdminPage()` and every action through `requireAdmin()` |
| Customer reservation | 256-bit token link (sent by e-mail), or code + e-mail or phone (rate limited). The 6-character code alone grants nothing. Voice calls verify code + phone, so reservations without a phone are managed online |
| Voice session | Bound to the visitor key (hash of the demo session id). All follow-up calls check ownership and `status = active` |
| Inngest | `/api/inngest` is outside the demo gate. Requests are verified by the SDK with `INNGEST_SIGNING_KEY` |
| Database | The server uses `DATABASE_URL`. The Data API `anon` role has no grants, and `authenticated` admins can only `SELECT` two signal tables |

CSRF:

- Server actions are protected by Next's origin check.
- JSON APIs are protected by `assertSameOrigin()`.
- The demo login is a plain form with `SameSite` cookies; login CSRF is harmless here.

## 15. Concurrency management

| Resource | Mechanism |
|---|---|
| Capacity per product and day | `SELECT … FROM products WHERE id = ANY(...) ORDER BY id FOR UPDATE`, then sum and insert in the same transaction. Capacity edits take the same lock |
| Duplicate submission | Unique `idempotency_key`, checked after the lock is acquired |
| Reservation edits | `FOR UPDATE` on the reservation row, optional `expectedVersion` (customer edits) |
| Plan recalculation | `FOR UPDATE` on `production_plans(plan_date)` |
| Budget admission | `pg_advisory_xact_lock` (global, short) |
| Outbox publishing | `FOR UPDATE SKIP LOCKED` |

## 16. Idempotence

- **Reservation create.** The client sends a random key per form instance. The voice key is derived from session + content.
- **Cancel and status changes.** Calling them on a reservation that already has the target state succeeds without emitting a new event.
- **Planner.** Uses `processed_events (event_id, consumer)`, and the computation itself is absolute.
- **Outbox.** The Inngest event id equals the outbox id.
- **Session settlement.** Only an `active` session can be settled, so watchdog, sweeper and browser can all try safely.

## 17. Failure handling

| Failure | Behaviour |
|---|---|
| Inngest down | Events stay in the outbox; the cron republishes them. Reservations still succeed |
| Planner error | Inngest retries (5×). The plan shows the last recalculation time |
| AI provider down or not configured | Router skips it. An initialization failure marks it unavailable for 5 minutes and the next provider is tried. At the end of the chain, the online reservation is offered |
| Call dropped or browser closed | `keepalive` end request. Otherwise the watchdog and sweeper settle the session (and hang up realtime) |
| Realtime down | The admin polls every 60 s |
| Missing optional env | That provider shows "missing API key" in the admin; the rest works |

Errors are structured JSON logs without personal data. Clients receive stable error codes with Czech messages (`lib/errors.ts`).

## 18. Deployment architecture

- **Vercel** runs the Next.js app: pages, server actions, route handlers and `/api/inngest`. The proxy runs in the Node.js runtime.
- **Supabase** provides Postgres (session pooler for serverless, `prepare: false`, small pool; the transaction pooler hangs on postgres.js pipelining), Auth and Realtime.
  The session pooler admits only 15 clients, and suspended Vercel instances do not run timers, so `src/lib/db.ts` uses `max: 2`, `idle_timeout: 5` and registers `after()` with a 6 s timer per request (the postgres.js equivalent of `attachDatabasePool`), which closes idle connections before the instance is suspended. Keep requests well below `maxDuration` so this tail fits.
- **Inngest Cloud** stores the events, schedules the crons and the `sleepUntil` watchdog, and invokes `/api/inngest`.

No process runs permanently: crons and events replace workers.

## 19. Architectural decisions and trade-offs

| Decision | Why | Trade-off |
|---|---|---|
| **Modular monolith, not microservices** | One small team, one database, strong consistency needs (capacity, budget). Modules give separation without network hops, distributed transactions or duplicated deployment | Scaling is per app, not per module. That is irrelevant at bakery scale |
| **Direct SQL via `postgres`** instead of the Supabase Data API | Real transactions and row locks are required for capacity and budget safety. RLS stays as defense in depth with zero public grants | The server needs `DATABASE_URL` (pooler) |
| **Production Planner and Budget Controller without LLM** | Deterministic arithmetic: cheaper, faster, reproducible, testable, explainable to the owner | – |
| **Outbox + Inngest** instead of direct calls | Atomic "change + event", retries, crons and `sleepUntil` without our own worker | One more managed service. Events are delayed by seconds |
| **Server actions** for UI mutations, route handlers for voice and Inngest | Less boilerplate and built-in CSRF protection for forms. Voice needs plain HTTP with streaming and multipart | Two styles of endpoints |
| **Proxying the realtime SDP** instead of ephemeral keys | The server controls config and can hang up, and nothing secret goes to the browser | One extra hop at call setup only (audio still flows directly to OpenAI) |
| **Turn history kept by the browser** for Economy and Standard | Serverless-friendly and stores no transcripts. The history is sanitized and capped, and every tool re-validates | A malicious client can only confuse its own conversation |
| **Derived access token** | Idempotent retries and code + e-mail/phone recovery without storing the token | Rotating `APP_SECRET` invalidates existing links |
| **Cache Components disabled** | Nearly every page shows live operational data; dynamic rendering is simpler | No static shell; acceptable for an internal tool |
| **Local UI primitives** instead of shadcn/ui | Only a few components are needed | – |

## 20. Known limitations

See [README – Known limitations](README.md#21-known-limitations). In short:

- the real AI providers have no smoke test yet,
- the app is not deployed yet,
- realtime usage is reported by the client (floored by an estimate),
- Economy depends on browser support,
- barge-in works only in Premium.

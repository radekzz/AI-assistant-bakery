# BakePlan

## What the solution includes and why

**Live app:** https://bakeplan.vercel.app. It sits behind a demo password; the password and the admin login are shared separately, never in the repository. The whole app (customer site, admin and the AI receptionist) can be switched between **Czech and English** (CZ / EN in the header).

The owner has two problems: **phone calls to reserve bread** and **working out what to bake**. The solution rests on two things: reservations from every channel end up in one place, and the production plan is calculated from them automatically.

- **Online reservation without registration.** The cheapest way to cut down phone calls. The customer picks a day, the bread and a pickup time, and gets a code and a link to change or cancel the reservation themselves. No account is needed, because for tomorrow's bread an account would only put people off.
- **AI receptionist on the phone.** Some people (typically older customers) will keep calling however good the website is. The voice assistant takes a reservation, tells prices or allergens and spells numbers and codes character by character so the caller can check them. It follows the same rules as the website and never decides about capacity or prices itself; it only calls the reservation service. It has daily and monthly budgets, and when they run out or a provider fails it switches to a cheaper provider or sends the customer to the online form. The demo runs the Economy mode (browser speech + Gemini on Google's free tier), so calls cost nothing; please try it in Google Chrome. The paid OpenAI modes are implemented but switched off.
- **Manual reservations in the admin.** Phone calls will not disappear overnight, so staff enter a phone reservation in a few seconds. The same rules apply as on the website.
- **Production plan.** This answers "what do we bake" directly. For each day it adds up the reserved quantities, adds a buffer for walk-in customers (a fixed number or a percentage, with a per-product minimum), caps the plan at the product's daily capacity, and staff can add or remove items by hand. The bakery bakes overnight, so in the evening the admin shows tomorrow's plan. Reservations close at the closing time of the last open day before pickup (or at a fixed time), and the plan then freezes. The plan is recalculated within seconds of every change, refreshes itself in the admin and can be printed.
- **Reliability over extra features.** Every channel calls one reservation service. Capacity is checked under row locks, so two people can never both reserve the last loaf. Submitting twice does not create a duplicate, and events between reservations and the plan go through an outbox, so nothing is lost when a service is down. For a bakery that bakes by the plan every morning, a wrong number costs more than a missing feature.
- **Runs for free.** The app runs on the free tiers of Vercel, Supabase, Inngest and Gemini. Confirmation e-mails with the code work as soon as the owner fills in SMTP in the admin; until then the customer sees the code on screen. I deliberately left out SMS because it costs money and e-mail is enough.

**Deliberately left out:** payments in advance, customer accounts, ingredient stock and recipes, and multiple branches. None of them solves either of the two problems, and each would make the solution considerably more complex.

---

Bread reservations and production planning for a small bakery, with an AI voice receptionist. Demo for the fictional **Pekárna U Kvásku** bakery.

> The UI is available in Czech and English (switchable at runtime); code and technical documentation are in English.

- [architecture.md](architecture.md): architecture, decisions and trade-offs
- [agents.md](agents.md): AI receptionist, deterministic workers, tool contracts
- [TODO.md](TODO.md): P0 status (verified items only), P1/P2 backlog

## 1. Project overview

BakePlan is a modular Next.js monolith. Customers reserve bread online or by talking to an AI receptionist in the browser. Staff can add reservations manually. A deterministic, event-driven planner keeps the production plan up to date, and the admin sees changes live.

## 2. Business problem

> "People call us to reserve bread and pastries. Managing reservations and calculating what to bake takes a lot of our time."

## 3. Solution overview

| Need | Solution |
|---|---|
| Customers keep calling | AI receptionist that answers "a call" in the browser, in Czech or English, and uses the same reservation rules as the web |
| Customers who prefer the web | 5-step reservation without registration, with a secure link for changes |
| Staff taking phone orders | Manual reservations in the admin |
| "What do we bake tomorrow?" | Production plan per day: reserved + walk-in buffer (fixed / % / minimum), capped by capacity, plus a manual correction, printable |
| AI costs must stay under control | Deterministic budget controller: daily/monthly limits, per-call reservations, automatic fallback to a cheaper provider or the online form |
| External services fail | Outbox with retries, provider fallback; the web reservation never depends on AI |

## 4. Implemented features

Only verified features are listed. Full status is in [TODO.md](TODO.md).

- **Demo gate.** The whole platform sits behind one password:
  - HMAC-signed `HttpOnly` cookie,
  - brute-force limit stored in Postgres,
  - `noindex` everywhere.
- **Customer site.** Homepage with opening hours and the product catalog. Online reservation, confirmation code, and manage, change or cancel through a secret link. Online reservations need an e-mail (phone optional). Lookup by code + e-mail or phone.
- **Product photos.** Uploaded in the product form (JPEG, PNG or WebP up to 2 MB), stored in Postgres.
- **E-mail settings.** SMTP is configured in the admin (Settings → E-mail); the password is stored encrypted (AES-GCM, key from `APP_SECRET`) and never shown again. `SMTP_URL` in the environment takes precedence. Without e-mail, customers see only the code and the manage link.
- **Confirmation e-mail.** Online reservations require an e-mail. The customer receives the reservation code and the manage link (sent once via Inngest over SMTP; locally into Mailpit at http://localhost:54324). Staff can add an e-mail to manual reservations.
- **Reservation Service.** Shared by web, voice and staff:
  - server-side validation and pricing,
  - capacity checks under row locks,
  - reservation cutoff,
  - idempotency keys,
  - price snapshots.
- **Events.**
  - Transactional outbox, published to Inngest and retried by a recovery cron.
  - The planner is an idempotent consumer.
  - Midnight `day.started` cron in `Europe/Prague`.
- **Production plan.** Fixed, percentage and minimum buffers. Capacity priority with a warning. Manual adjustment kept separate. The plan freezes at the cutoff. Realtime refresh and print layout.
- **Admin.** Supabase Auth (email + password, no sign-up, `app_metadata.role = admin`). Sections:
  - Dashboard,
  - Production plan,
  - Reservations (filters, detail, edit, cancel, collected, no-show),
  - Products (archive, buffers, capacity),
  - Settings (bakery, voice, budgets).
- **AI receptionist.** Three providers:
  - `browser-gemini`, `openai-pipeline` and `openai-realtime`,
  - router with priority, preferred provider and automatic fallback,
  - budget controller,
  - server-side hang-up for realtime calls.
  - Real API smoke tests are **not done yet** (no keys available), see [Known limitations](#21-known-limitations).

## 5. Technology stack

- **App:** Next.js 16 (App Router, Turbopack), React 19, TypeScript strict, Tailwind CSS 4, Lucide, Zod 4
- **Data:** PostgreSQL on Supabase via `postgres` (direct SQL with transactions), Supabase Auth, Supabase Realtime
- **Events:** Inngest (functions, cron, `sleepUntil`)
- **AI:** Gemini `generateContent` REST, OpenAI Chat Completions, Audio (STT/TTS) and Realtime (WebRTC), Web Speech API
- **Tests:** Vitest (unit and integration against a real Postgres), Playwright (E2E)
- **Deploy:** Vercel, Supabase, Inngest Cloud

UI primitives are a few local components in `src/components/ui.tsx` instead of shadcn/ui, because the app needs only buttons, inputs, cards and badges.

## 6. Quick start (local)

Requirements: Node 24+, Docker Desktop running.

```bash
cd bakeplan
npm install
npm run db:start              # local Supabase (Postgres, Auth, Realtime) + migrations + seed
cp .env.example .env.local    # then fill in the values, see section 7
npm run setup:admin           # creates the demo admin from DEMO_ADMIN_EMAIL / DEMO_ADMIN_PASSWORD
npm run dev:all               # Next.js on :3000 + Inngest Dev Server on :8288
```

Then open http://localhost:3000 and enter the `DEMO_ACCESS_PASSWORD`. The admin is at `/admin`.

**Every next time** one command is enough:

```bash
npm run start                 # macOS/Linux: starts Docker Desktop (macOS) if needed, local Supabase if not running, then dev:all
```

Ctrl+C stops the app servers. Supabase keeps running; stop it with `npm run db:stop`.

## 7. Environment variables

All variables are documented in [.env.example](.env.example). They are validated by Zod on first use (`src/lib/env.ts`).

For local values, `npm run db:start` prints the Supabase URL and keys:

| Variable | Local value |
|---|---|
| `DATABASE_URL` | `postgresql://postgres:postgres@127.0.0.1:54322/postgres` |
| `NEXT_PUBLIC_SUPABASE_URL` | `http://127.0.0.1:54321` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the `ANON_KEY` output |
| `SUPABASE_SERVICE_ROLE_KEY` | the `SERVICE_ROLE_KEY` output (only for `setup:admin`) |
| `INNGEST_DEV` | `1` |
| `SMTP_URL` | `smtp://127.0.0.1:54325` (Mailpit; read the e-mails at http://localhost:54324) |
| `APP_SECRET`, `DEMO_SESSION_SECRET` | `openssl rand -base64 48` |

A missing `GEMINI_API_KEY` or `OPENAI_API_KEY` only marks those providers as "not configured". The rest of the app works. `DEFAULT_VOICE_PROVIDER` from the brief is not used: the default (Economy) is seeded into the database, and the owner changes it in the admin without a redeploy.

## 8. Supabase setup

**Local.** Use `npm run db:start` (Supabase CLI in Docker).

The project pins `supabase@3.5.0-beta.6`. With CLI 3.4.0, the realtime health check crashed (exit 139) on the test machine. Studio is excluded to save disk space.

**Cloud:**

1. Create a project (region close to Vercel, e.g. `eu-central-1`).
2. Settings → Authentication: **disable sign-ups**.
3. Apply migrations and seed: `npx supabase link --project-ref <ref>`, then `npx supabase db push`, then run `supabase/seed.sql` in the SQL editor.
4. Take the **session** pooler connection string (port 5432) as `DATABASE_URL`. The transaction pooler (6543) hangs on concurrent queries from postgres.js.
5. The Data API needs no exposure. All tables have RLS enabled and no `anon` grants.

## 9. Database migrations

Migrations live in `supabase/migrations/`. The initial schema (`20261129000000_initial_schema.sql`) contains tables, foreign keys, unique and check constraints, indexes, RLS, grants and the Realtime publication; later migrations add the per-minute call budget estimate, the e-mail confirmation, the cutoff mode, optional phone, product images, SMTP settings, and the language support (`products.translations`, `reservations.locale`, `voice_settings.greeting_en`, `voice_sessions.locale`).

- `npm run db:reset` re-applies migrations and seed locally (this wipes local data).

## 10. Seed data

`supabase/seed.sql` contains:

- bakery settings (opening hours, cutoff at the previous open day's closing time, 14 days ahead),
- 8 products with prices, ingredients, allergens, capacity and buffers,
- voice provider settings with the default demo budget.

Seed product images are our own SVG illustrations in `public/products`; photos uploaded in the admin are stored in Postgres. There is no personal data in the seed.

## 11. Admin account setup

There is no public registration. `npm run setup:admin` uses the service role key to create the user, or update an existing one, with `app_metadata.role = "admin"`.

## 12. Inngest setup

- **Local:** `npm run dev:all` starts the Dev Server. Its UI at http://localhost:8288 shows events and runs.
- **Production:**
  1. Create an app in Inngest Cloud.
  2. Set `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY` in Vercel.
  3. After deploy, sync the app URL `https://<app>/api/inngest`, or use the Vercel integration.

Functions:

| Function | Trigger |
|---|---|
| `production-planner` | domain events |
| `reservation-confirmation-email` | `reservation.created` |
| `day-started` | cron `TZ=Europe/Prague 0 0 * * *` |
| `outbox-recovery` | cron every 5 minutes (republish outbox, expire voice sessions, close plans after the cutoff) |
| `voice-session-watchdog` | `voice.call.started` |

## 13. Voice provider setup

| Provider | Needs | Browser |
|---|---|---|
| Economy `browser-gemini` | `GEMINI_API_KEY` | Chrome (Web Speech API) |
| Standard `openai-pipeline` | `OPENAI_API_KEY` | any modern browser with MediaRecorder |
| Premium `openai-realtime` | `OPENAI_API_KEY` | WebRTC |

Models are configurable through the env variables. Defaults were checked against the official docs on 2026-11-29. Also set hard spend limits directly at OpenAI (Project → Limits) and Google (Cloud Billing budget / spend cap): the app's budget is a protective layer, not a billing guarantee.

## 14. Running locally

| Command | What it does |
|---|---|
| `npm run start` | everything for local work: Docker (macOS) → Supabase → app + Inngest Dev Server |
| `npm run dev:all` | app + Inngest Dev Server |
| `npm run start:prod` | production server (`next start`) after `npm run build` |
| `npm run dev` | app only. Events are kept in the outbox and published once Inngest is reachable. |
| `npm run db:stop` | stops local Supabase |

## 15. Running tests

```bash
npm test                 # unit tests (no DB needed)
npm run test:integration # needs `npm run db:start`; uses a separate database `bakeplan_test`
npm run test:e2e         # builds the app, runs it on :3100 with database `bakeplan_e2e` and its own Inngest Dev Server
npm run typecheck && npm run lint && npm run build
```

Automated tests never call paid AI APIs. Outgoing requests to `openai.com` and `googleapis.com` are blocked in the test setup, and the LLM is replaced by a scripted mock.

## 16. Deployment instructions

1. **Supabase cloud:** follow section 8.
2. **Vercel:** import the `bakeplan` directory as a Next.js project. Set all variables from `.env.example`:
   - `NODE_ENV` is set by Vercel,
   - `DEMO_ACCESS_ENABLED=true`,
   - production values for `NEXT_PUBLIC_APP_URL`, `DATABASE_URL` (pooler) and the Supabase keys,
   - `SMTP_URL` and `MAIL_FROM` from an e-mail provider with a verified sender domain (without them reservations work, but no confirmation e-mails are sent).
3. **Inngest Cloud:** follow section 12.
4. Run `npm run setup:admin` once, with the production env loaded locally.
5. Verify:
   - the demo gate,
   - admin login,
   - an online reservation,
   - the plan recalculation (Inngest run),
   - Settings → AI receptionist shows the configured providers as available.

## 17. Demo access instructions

1. Open the app and enter the demo password (shared privately, never in Git).
2. On the customer site, try the online reservation and the call with the AI receptionist (in Google Chrome). The microphone permission is required for the call. Switch the language with CZ / EN in the header.
3. Open "Administrace" in the footer and sign in with the admin email and password.
4. "Leave the demo" ("Odhlásit z dema") in the footer clears the demo session.

## 18. Architecture summary

A modular monolith with a single source of truth (Postgres):

- Every channel calls the same Reservation Service. The service writes the reservation and an outbox event in one transaction.
- Inngest delivers the event to the Production Planner, which rebuilds the day's plan from current data.
- Supabase Realtime tells the admin to refresh.

AI providers only call whitelisted server tools. Details and diagrams are in [architecture.md](architecture.md).

## 19. Security overview

- **Demo gate in `src/proxy.ts`.** Exempt paths:
  - `/access`, `/api/access` (rate limited),
  - `/api/inngest` (Inngest signing key),
  - `/robots.txt`.
- **Admin.** Authorized server-side in every page, server action and route. The role lives in `app_metadata`, which only the service role can write.
- **Customer data.**
  - Changes need a 256-bit token. Only its hash is stored.
  - The short code works only together with the e-mail or phone number, rate limited.
- **Database.** RLS on all tables, no `anon` grants, admins have read-only access to two signal tables. Tests verify this.
- **AI.**
  - Keys are server-only. The realtime SDP exchange is proxied, so no key or ephemeral token reaches the browser.
  - Tools are whitelisted, validated with Zod and require explicit confirmation for writes.
  - No audio or transcripts are stored.
- **Requests.** Same-origin check on JSON APIs (server actions have Next's built-in origin check). Security headers and `Permissions-Policy: microphone=(self)` are set.

## 20. Cost management

**Default demo limits:**

- 5 USD per month, 1 USD per day,
- 80 % fallback threshold,
- 300 s (5 minutes) maximum per call, adjustable in Settings (30–900 s); 30 s inactivity timeout,
- 2 concurrent calls, 20 paid calls per day.

**Admission.** Before a call starts, the server reserves a conservative estimate (the provider's estimated price per minute × the maximum call length) inside a transaction under an advisory lock. Changing the maximum call length therefore also changes how much budget each call reserves.

**Settlement.** After the call, the server stores the measured cost (Economy and Standard) or `max(client-reported, duration estimate)` (Realtime), then releases the reservation.

**Enforcement.**

- Overdue calls are expired and hung up by the watchdog and the 5-minute recovery job.
- The Standard and Economy turn endpoints refuse work once the call's reserved amount is used up.

**Rough cost of a full 5-minute call (estimates):**

| Provider | Cost |
|---|---|
| Economy | about 0.02–0.085 USD, often 0 on the Gemini free tier |
| Standard | about 0.05–0.135 USD |
| Premium | about 0.17–0.42 USD (the per-call reservation: 0.085 / 0.135 / 0.42 USD) |

## 21. Known limitations

- **Only the Economy voice mode is verified with real calls.** Economy (browser speech + Gemini) runs locally and in the production demo on Google's free tier. The OpenAI modes (Standard, Premium) are implemented against the official docs but not verified end to end. Unverified details:
  - `gpt-transcribe` with `languages[]=cs`,
  - the format of the realtime `Location` header,
  - the voice quality of the OpenAI modes.
- **The production demo runs without paid AI keys and without SMTP.** Only the free Gemini key is configured; customers see the reservation code on screen instead of an e-mail.
- **Realtime usage comes from the browser.** OpenAI delivers realtime usage to the client, so the server floors it with a duration-based estimate. The budget is a protective mechanism, not a guarantee against provider billing.
- **Economy depends on the browser.** It works best in Chrome. Chrome's speech recognition sends audio to Google.
- **No barge-in on turn-based providers.** The customer cannot interrupt Economy or Standard while the assistant speaks. Only Premium supports interruption.
- **Timezone is deployment configuration** (`BAKERY_TIMEZONE`), because the midnight cron is scheduled in it.

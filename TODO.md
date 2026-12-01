# TODO

Legend:

- `[x]` = implemented **and verified**, by automated tests, a local run, typecheck or build.
- `[ ]` = not done, or implemented but not verified. The note says which.

## P0 – Current implementation

### Foundation
- [x] Next.js application (16.4, App Router)
- [x] TypeScript strict mode
- [x] Minimalist design system (warm neutrals, local UI primitives)
- [x] Responsive layout (E2E mobile viewport test)
- [x] Supabase database (local stack)
- [x] Database migrations
- [x] Seed data
- [x] Environment validation (Zod; optional AI keys only disable providers)

### Security
- [x] Global demo password protection (E2E)
- [x] Secure demo session (HMAC-signed, HttpOnly, SameSite, Secure in production, TTL; unit tests)
- [x] Brute-force protection (Postgres rate limit per IP and global)
- [x] Protected application APIs (E2E: 401 without cookie, 403 cross-origin, 404 for foreign sessions)
- [x] Admin authentication (Supabase Auth, no sign-up; E2E)
- [x] Admin authorization (server-side in every page and action)
- [x] RLS policies (integration test as `anon` / `authenticated` / admin)
- [x] Noindex configuration (robots.txt, `X-Robots-Tag`, meta)
- [x] Secure secret handling (server-only env; no keys in the client; realtime SDP proxied)

### Customer website
- [x] Bakery homepage
- [x] Product catalog
- [x] Online reservation (E2E)
- [x] Reservation confirmation (code + manage link)
- [x] Confirmation e-mail with the code and manage link (required for online reservations; integration tests; E2E checks delivery into local Mailpit)
- [x] SMTP settings in the admin (encrypted password, test e-mail; env `SMTP_URL` overrides; integration tests)
- [ ] Confirmation e-mail in production. **Blocked: no e-mail provider with a verified sender domain** (then fill in Nastavení → E-mail).
- [ ] E-mails for changes and cancellations, and "resend my code" by phone + e-mail. Not implemented.
- [ ] Voice reservations do not collect an e-mail (dictating addresses is error-prone). The code is read out in the call.
- [x] Reservation lookup (code + e-mail or phone; E2E). Online: e-mail required, phone optional; voice: phone required.
- [x] Reservation update (token link; integration tests; UI wizard in edit mode)
- [x] Reservation cancellation (E2E)

### Voice receptionist
- [ ] Browser call simulation. Implemented: states, ring tone, timer, mute, end, error, notice, fallback. Not tested with a real microphone and provider yet.
- [ ] Microphone access. Implemented, including release in `disconnect()`. Not manually verified.
- [x] Call lifecycle, server side (admission, end, expiry, watchdog; integration tests)
- [x] Shared receptionist instructions
- [x] Shared agent tools (integration tests)
- [x] Guardrails (unit and integration tests)
- [ ] Economy provider (`browser-gemini`). Implemented. **Blocked: no `GEMINI_API_KEY`**, no smoke test.
- [ ] Standard provider (`openai-pipeline`). Implemented. **Blocked: no `OPENAI_API_KEY`**, no smoke test.
- [ ] Premium provider (`openai-realtime`). Implemented. **Blocked: no `OPENAI_API_KEY`**, no smoke test.
- [x] Provider abstraction
- [x] Provider capability detection (router unit tests; browser detection not manually verified)
- [x] Provider router (unit tests)
- [x] Configurable provider priority (E2E)
- [x] Automatic fallback (unit, integration and E2E)
- [x] Online reservation fallback (router returns none and the UI offers the online form; tested via API, UI path not manually clicked)

### Cost management
- [x] Daily budgets
- [x] Monthly budgets
- [x] Per-provider budgets
- [x] Usage recording (server-measured, nullable unknowns)
- [x] Cost estimation (integer micro-USD price list)
- [x] Atomic budget reservation (concurrency integration test)
- [x] Concurrent call limits
- [x] Session expiration (sweeper and watchdog; integration test)
- [x] Maximum call duration (server-enforced)
- [x] Automatic budget fallback (E2E)
- [x] Provider recovery (unavailability expires; manual reset in the admin)
- [x] Budget overview in administration

### Reservations
- [x] Shared Reservation Service
- [x] Server-side validation
- [x] Price snapshots
- [x] Capacity validation
- [x] Cutoff validation
- [x] Transaction safety (row locks; concurrent reservations test)
- [x] Idempotency
- [x] Reservation source tracking

### Event infrastructure
- [x] Domain event definitions
- [x] Transactional outbox
- [x] Inngest integration (local Dev Server, E2E)
- [x] Retry handling (Inngest retries + outbox republish)
- [x] Idempotent consumers
- [x] Outbox recovery (integration test)
- [ ] Midnight scheduled event. The cron is configured (`TZ=Europe/Prague 0 0 * * *`) and the handler logic is tested, but a real midnight run was not observed.

### Production
- [x] Production Planner
- [x] Fixed buffer
- [x] Percentage buffer
- [x] Minimum buffer
- [x] Capacity handling
- [x] Automatic recalculation (E2E via Inngest)
- [x] Midnight recalculation: `day.started` handler logic. Real cron firing not observed, see above.
- [x] Manual adjustment
- [x] Realtime updates (verified manually by script: admin receives changes, anon gets an empty 401 event; fallback polling implemented)

### Administration
- [x] Dashboard
- [x] Production plan
- [x] Reservation management
- [x] Manual reservations (E2E)
- [x] Product management (E2E buffer update)
- [x] Product photo upload (JPEG/PNG/WebP ≤ 2 MB, type checked by content, stored in Postgres, orphans pruned after a day; integration + E2E)
- [x] Bakery settings
- [x] Voice provider settings (E2E)
- [x] Budget settings
- [ ] Printable production plan. Print CSS is implemented but not checked in a print preview.

### Quality
- [x] Unit tests (49)
- [x] Integration tests (45, real Postgres)
- [x] E2E tests (10 tests covering all 12 required scenarios)
- [ ] Voice provider smoke tests. **Blocked: no API keys.**
- [x] Security tests (gate, cookie, RLS, authorization, CSRF origin)
- [x] Responsive layout verification (mobile E2E)
- [ ] Accessibility verification. Done: labels, focus states, `aria-live`, roles. Not done: an axe or screen-reader audit.
- [x] Type checking
- [x] Linting
- [x] Production build

### Delivery
- [x] README.md
- [x] architecture.md
- [x] agents.md
- [x] TODO.md
- [x] .env.example
- [ ] Vercel deployment. **Blocked: no Vercel access.**
- [ ] Supabase production setup. **Blocked: no Supabase cloud project.**
- [ ] Inngest production setup. **Blocked: no Inngest Cloud account.**
- [ ] Final deployed application verification
- [x] Demo credentials prepared. Local only, in `.env.local`, which is not committed.

### Technical debt to resolve before or soon after deploy
- [ ] Replace `gpt-4o-mini-tts` before its announced shutdown on 2027-01-06.
- [ ] Re-check the pinned Supabase CLI beta (`3.5.0-beta.6`) and move to a stable release once it is available.

## P1 – Future improvements

Documented only, not implemented.

- [ ] Agent Activity Monitor
- [ ] Event Monitor UI
- [ ] Simulation Lab
- [ ] Advanced provider analytics
- [ ] Cost per successful reservation dashboard
- [ ] Advanced call history
- [ ] Optional call transcripts with retention policy
- [ ] Seamless provider migration during active calls
- [ ] SMS confirmation
- [ ] Email confirmation for changes and cancellations
- [ ] Additional voice providers
- [ ] Gemini Live provider
- [ ] Advanced provider health monitoring
- [ ] Inventory-aware same-day reservations
- [ ] Historical production analysis
- [ ] AI-based demand prediction
- [ ] Automated buffer recommendations

## P2 – Future expansion

Documented only, not implemented.

- [ ] Real telephone number
- [ ] SIP integration
- [ ] Twilio integration
- [ ] Incoming PSTN calls
- [ ] Multi-tenant SaaS architecture
- [ ] Multiple bakery locations
- [ ] Employee management
- [ ] Inventory management
- [ ] Ingredient planning
- [ ] Online payments
- [ ] POS integration
- [ ] Accounting integration
- [ ] Subscription billing
- [ ] Customer loyalty system
- [ ] Mobile application
- [ ] Delivery management
- [ ] Local AI voice models

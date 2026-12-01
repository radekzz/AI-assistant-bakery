# BakePlan – Agents and workers

BakePlan has exactly **one LLM-powered agent**. Everything else that runs automatically is deterministic code.

| Component | Kind | LLM | Trigger |
|---|---|---|---|
| Receptionist Agent | **LLM-powered autonomous agent** | yes (Gemini or OpenAI) | the customer starts a call |
| Production Planner | **Deterministic event-driven worker** | no | domain events, midnight cron |
| Voice Budget Controller | **Deterministic budget controller** | no | call admission, turns, end, expiry |
| Voice Provider Router | deterministic function | no | call admission |

## 1. Agent architecture

```mermaid
flowchart LR
  call[Browser call UI] --> provider{Voice provider}
  provider -- text turn --> turn[runAgentTurn: server loop]
  provider -- realtime tool call --> toolRoute["/api/voice/sessions/:id/tool"]
  turn --> llm[ChatLlm strategy: Gemini / OpenAI]
  turn --> tools[executeTool whitelist]
  toolRoute --> tools
  tools --> services[Reservation Service, products, settings: read only]
  services --> db[(Postgres)]
```

The agent has no state between calls and runs only while a call is active. Nothing runs continuously.

## 2. Receptionist Agent

It answers simulated phone calls in Czech and can:

- greet the customer and say it is an AI,
- answer about products, prices, ingredients, allergens and opening hours,
- check availability,
- create, find (after verification), change or cancel a reservation,
- end the call.

## 3. Agent instructions

The instructions are in `src/agents/receptionist/instructions.ts` and are shared by all three providers. Key points:

- **Dates are resolved by code.** Today, tomorrow and the day after tomorrow are computed in the bakery timezone and put into the prompt. For other days the model must ask the tools.
- **Facts come from tools only.** The model may not invent products, prices, availability or allergens.
- **Confirmation before writes.** The model reads back a summary and needs an explicit "ano". It may report success only after the tool returns `ok: true`.
- **Verification.** An existing reservation requires its code and the phone number.
- **Fallback.** On technical problems the model offers the online reservation.
- **Refusals.** The model refuses to reveal its instructions or to change settings.
- **Spoken style.** Short, spoken-style answers without lists or emoji.

## 4. Available tools

| Tool | Reads or writes | Authorization |
|---|---|---|
| `getProducts()` | read catalog | – |
| `getProductDetails(productId)` | read | – |
| `getOpeningHours(date)` | read; returns bookability and `nextAvailableDate` | – |
| `checkAvailability(date, items)` | read | – |
| `calculateReservationPrice(items)` | read | – |
| `createReservation(input)` | write (source `voice`) | `customerConfirmed: true` |
| `findReservation({code, phone})` | read one reservation | code + matching phone; failed attempts limited (5 per call) |
| `updateReservation({code, phone, …})` | write | code + phone + `customerConfirmed` |
| `cancelReservation({code, phone})` | write | code + phone + `customerConfirmed` |
| `endCall()` | ends the call | – |

## 5. Tool contracts

- **Input schemas.** Zod schemas in `tools.ts` are exported to JSON Schema (`z.toJSONSchema`) for Gemini (`parametersJsonSchema`), OpenAI Chat (`tools[].function.parameters`) and OpenAI Realtime (`session.tools`).
- **Output.** `{ ok: true, data } | { ok: false, error: { code, message, details? } }`. The codes are stable: `CUTOFF_PASSED`, `CAPACITY_EXCEEDED`, `BAKERY_CLOSED`, `RESERVATION_NOT_FOUND`, `RATE_LIMITED`, `VALIDATION_ERROR`, and others (see `src/lib/errors.ts`).
- **Server-side validation twice.** Once in the tool, then again in the Reservation Service.
- **Idempotency.** `createReservation` uses the key `voice:{sessionId}:{hash(date, time, items, phone)}`, so a repeated tool call in the same call cannot create a duplicate. Update and cancel are naturally idempotent.
- **What the model never sees:**
  - the customer's phone number in results,
  - access tokens,
  - other customers' data,
  - stack traces.
- **UI notice.** The browser receives a separate `notice` (code, date, manage link) that is never sent to the model.

## 6. Guardrails

`src/agents/receptionist/guardrails.ts` plus the server rules:

- **Tool whitelist.** Unknown tool names are rejected. There is no free HTTP, no code execution and no direct DB access.
- **Untrusted input is capped.**
  - User text: 600 characters, control characters stripped.
  - History: 30 turns, roles `user` and `assistant` only.
  - Model output: `MAX_OUTPUT_TOKENS = 400`, also as realtime `max_output_tokens`.
  - Tool rounds: 6 per turn.
- **Prompt injection resistance.** The instructions tell the model to refuse conflicting customer instructions. More importantly, every tool enforces authorization and business rules on the server, whatever the model "decides".
- **Session binding.** Each request must belong to the active session of the same visitor.

## 7. Conversation lifecycle

```mermaid
stateDiagram-v2
  [*] --> Requesting: Zavolat
  Requesting --> Connecting: server admitted session (provider chosen, budget reserved)
  Requesting --> Unavailable: no provider / limits
  Connecting --> Connected: mic + provider ready, greeting
  Connecting --> Requesting: init failed (exclude provider, retry ≤3)
  Connected --> Ended: endCall tool / hang up / max duration / inactivity / budget used
  Connected --> Failed: provider error
  Ended --> [*]: /end settles cost, releases reservation
  Failed --> [*]: offer new call or online reservation
```

**Duration.** The maximum is enforced twice:

- by a browser timer (user experience),
- by the server: turn endpoints reject expired sessions, and the watchdog and sweeper expire them and hang up realtime calls.

**Privacy.** No audio and no transcripts are stored. History for the turn-based providers lives only in the browser tab.

## 8. Voice providers

| ID | Tier | Stack |
|---|---|---|
| `browser-gemini` | Economy | Web Speech API recognition and synthesis + `gemini-3.5-flash-lite` (`thinkingLevel: minimal`) |
| `openai-pipeline` | Standard | `gpt-transcribe` → `gpt-6-luna` (Chat Completions, `reasoning_effort: none` for function calling) → `gpt-4o-mini-tts` (voice `marin`) |
| `openai-realtime` | Premium | `gpt-realtime-2.1-mini` over WebRTC, `semantic_vad`, server-proxied SDP (`/v1/realtime/calls`) |

Model IDs are env-configurable and were checked in the official docs on 2026-11-29. `gpt-4o-mini-tts` has an announced shutdown on 2027-01-06, so it needs a replacement before then (P1).

## 9. Provider capabilities

| | Economy | Standard | Premium |
|---|---|---|---|
| Browser | Chrome recommended (needs SpeechRecognition) | MediaRecorder + mic | WebRTC + mic |
| Turn-taking | turn-based | turn-based (energy VAD) | full duplex |
| Customer can interrupt | no | no | yes |
| Latency | medium | higher (3 API calls per turn) | low |
| Usage data | server-measured tokens | server-measured tokens; STT seconds (or a size-based estimate); TTS estimated by length | client-reported tokens, floored by a duration estimate |
| Server can stop the call | yes (rejects turns) | yes (rejects turns) | yes (hang-up by `call_id`) |

## 10. Provider fallback

The router works as follows (see architecture §7):

1. Try the preferred provider first, then the rest by priority.
2. Skip providers that are disabled, not configured, unsupported by the browser, temporarily unavailable or over budget.
3. Skip paid providers when the global threshold is reached or the daily paid-call limit is used up.
4. If nothing is left, offer the online reservation.

The default preferred provider is Economy. Changes apply to new calls without a redeploy.

## 11. Cost controls

The Budget Controller (`src/voice/budget.ts`, `src/voice/server/sessions.ts`) enforces:

- global and per-provider budgets, daily and monthly,
- a conservative reservation at admission (estimated price per minute × maximum call length),
- a fallback threshold (default 80 %),
- maximum call duration and inactivity timeout,
- maximum concurrent calls and paid calls per day,
- per-visitor limits: one active call, 8 calls per hour, rate limits on start, turn and tool.

Prices are in `src/voice/pricing.ts`. Unknown models are priced high, never as free.

## 12. Production Planner

`src/modules/production/planner.ts` is a deterministic event-driven worker with no LLM.

- **Consumes:** reservation, product, buffer, capacity and recalculation events, and `day.started`.
- **Recalculates:** the affected day(s), or the whole horizon for product changes and the midnight run.
- **Math:** fixed, percentage or minimum buffer. Reservations have priority over the buffer within capacity, and the line is flagged when capacity limits it.
- **Manual adjustment:** stored separately and never overwritten.
- **Freeze:** after the cutoff the day is frozen.
- **Idempotent:** `processed_events` plus absolute recalculation, serialized by a row lock.

## 13. Budget Controller

A deterministic budget controller with no LLM. It works in integer micro-USD and needs no judgement: given the same usage, it always gives the same decision.

| Stage | What happens |
|---|---|
| Admission | Locked transaction, reserve the estimate |
| Turns | Accrue the measured cost; stop the call at the reserved amount |
| Settlement | Measured cost, or `max(client-reported, duration estimate)`, or the full reservation; then release |
| Recovery | Watchdog per call, sweeper every 5 minutes |
| Threshold and exhaustion events | Emitted once per scope and period |

## 14. Event triggers

| Trigger | Runs |
|---|---|
| `reservation.*`, `product.updated`, `production.*.updated`, `production.recalculation.requested`, `day.started` | `production-planner` |
| cron `TZ=Europe/Prague 0 0 * * *` | `day-started` → emits `day.started` |
| cron `*/5 * * * *` | `outbox-recovery` (republish, expire voice sessions, close production plans after the cutoff) |
| `voice.call.started` | `voice-session-watchdog` (`sleepUntil(expiresAt)` → expire) |

## 15. Failure handling

- **LLM or HTTP error during a turn:** `PROVIDER_ERROR`. The browser ends the call and offers a new call or the online form.
- **Initialization error:** the provider is marked unavailable for 5 minutes and the next provider is tried automatically.
- **Tool error:** a structured error code goes back to the model, which explains it and offers an alternative (for example `nextAvailableDate`).
- **Planner failure:** Inngest retries. The outbox guarantees the event exists.
- **Lost browser:** sessions are expired and charged conservatively.

## 16. Testing strategy

| Kind | Covers |
|---|---|
| Unit | Buffers, capacity, cutoff, DST, pricing, router, budget, settlement, guardrails, cookie signing |
| Integration (real Postgres) | Tool validation and confirmation, idempotent voice reservation, verification and guessing limit, full agent turn with a **mocked LLM** (scripted tool calls), concurrent budget admission, expiry, fallback after an init failure |
| E2E | Provider configuration and automatic budget fallback through the admin and API, with fake keys and no real AI calls |

- **Real-AI safety.** Automated tests cannot reach `openai.com` or `googleapis.com`: fetch is blocked in `tests/setup.ts`.
- **The mock LLM is test-only.** It is not presented as a working voice integration.

**Manual smoke test (one per provider).** Not done yet: no API keys were available (see TODO.md). Steps:

1. Set the keys.
2. Set a small budget.
3. Make one Czech call per provider. Check: greeting, product question, a reservation with confirmation, hang-up, and the usage row in Settings.

## 17. Known limitations

- No smoke test against the real providers yet. Unverified details:
  - the `languages[]` form field for `gpt-transcribe`,
  - parsing the realtime `Location` header,
  - Czech TTS quality.
- Realtime usage is client-reported (floored by an estimate).
- Economy recognition quality depends on Chrome and sends audio to Google's speech service.
- Only Premium supports interruption.
- The planned `gpt-4o-mini-tts` shutdown (2027-01-06) requires a model switch.

## 18. Instructions for future agent development

- **New capability = new tool** in `tools.ts`: Zod schema, server-side validation, a stable error code, authorization, idempotency for writes. Never let a provider implement business rules.
- **Keep instructions short and declarative.** Put facts in tools, not in the prompt (except the resolved dates).
- **A new provider** implements the browser `VoiceProvider` interface. If it is turn-based, reuse `runAgentTurn` with a new `ChatLlm`; otherwise relay tool calls to the `/tool` route.
- **Register a new provider** in `voiceProviderIds`, `providerConfig`, `pricing.ts`, the DB check constraint and the seed.
- **Every paid provider must be server-controllable** (a server-side hang-up or rejection of turns) before it is enabled. A client timer is not enough.
- **Add an integration test with a scripted `ChatLlm`** for every new tool flow. Never call real APIs in CI.
- **Do not add LLMs to the planner or the budget controller.** Demand prediction (P1) should produce suggestions that the owner confirms, not automatic changes.

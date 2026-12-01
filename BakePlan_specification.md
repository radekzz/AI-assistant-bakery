# BakePlan – AI-powered Bakery Reservation & Production Planning

## 1. Project overview

Build a complete, working and deployed web application, BakePlan, for a small bakery.

The application solves the following business problem:

> The owner of a small bakery says: "People call us to reserve bread and pastries. Managing reservations and calculating what to bake takes up a lot of our time."

The goal is to automate taking reservations and production planning without requiring customers to change their existing habits.

Customers can reserve baked goods online or through an autonomous voice AI assistant. Staff can also enter reservations manually.

The production plan is updated automatically based on domain events and rules configured by the bakery owner.

The project is part of a hiring process for a senior developer position. The main evaluation criteria are solution quality, product thinking, architecture, simplicity and the ability to explain individual decisions.

It is not about the amount of code produced.

---

## 2. Implementation principles

Follow these principles:

- KISS.
- YAGNI.
- DRY to a reasonable extent.
- Separation of Concerns.
- Dependency Inversion.
- Event-driven Architecture.
- Adapter Pattern.
- Strategy Pattern.
- Type safety.
- Security by design.
- Cost awareness.
- Idempotence.
- Predictable business logic.

The architecture must be clean, minimalist and easy to understand.

Do not create abstractions that have no concrete use.

Do not create generic frameworks inside the application.

Do not use microservices.

Do not use an LLM for deterministic calculations.

Do not add functionality outside the defined P0 scope.

Prefer simple functions over classes unless classes bring a concrete advantage.

Minimize the number of external dependencies.

All code, comments, variable names, database table names and technical documentation will be in English.

The user interface will be in Czech.

---

## 3. Technology stack

### Application

- Next.js App Router.
- React.
- TypeScript with strict mode.
- Tailwind CSS.
- shadcn/ui only for components that are actually needed.
- Lucide Icons.
- Zod.

### Backend

- Next.js Route Handlers.
- PostgreSQL via Supabase.
- Supabase Auth.
- Supabase Realtime.

### Event infrastructure

- Inngest.
- Inngest scheduled functions.
- Persistent domain events.
- Idempotent event handlers.

### AI and voice

- Gemini API.
- Web Speech API.
- OpenAI Speech-to-Text API.
- OpenAI text models with tool calling.
- OpenAI Text-to-Speech API.
- OpenAI Realtime API.
- WebRTC.

### Testing

- Vitest.
- Playwright.

### Deployment

- Vercel.
- Supabase.
- Inngest Cloud.

Use current stable and mutually compatible versions of the technologies.

Before implementing the AI providers, verify their current official documentation, available models, pricing and supported features.

Do not make up model names or non-existent APIs.

---

## 4. Project architecture

Use a modular monolith.

```text
                    Customer
                        |
        +---------------+---------------+
        |                               |
 Online reservation               Voice reservation
        |                               |
        |                       Receptionist Agent
        |                               |
        |                       Shared Agent Tools
        |                               |
        +---------------+---------------+
                        |
              Reservation Service
                        |
                 PostgreSQL
                        |
                Transactional Outbox
                        |
                    Event Bus
                        |
                        +-------- Scheduled events
                        |
               Production Planner
                        |
                 Production Plan
                        |
                Realtime Dashboard
```

All ways of creating a reservation must use the same application and domain logic.

No AI provider may implement its own reservation rules.

No frontend may directly decide on product availability, prices or production capacity.

The server is the single source of truth.

---

## 5. Suggested directory structure

```text
bakeplan/
├── src/
│   ├── app/
│   │   ├── (access)/
│   │   ├── (customer)/
│   │   ├── admin/
│   │   └── api/
│   │
│   ├── components/
│   │   └── ui/
│   │
│   ├── modules/
│   │   ├── access/
│   │   ├── auth/
│   │   ├── products/
│   │   ├── reservations/
│   │   ├── production/
│   │   ├── settings/
│   │   └── voice/
│   │
│   ├── agents/
│   │   └── receptionist/
│   │       ├── instructions.ts
│   │       ├── tools.ts
│   │       └── guardrails.ts
│   │
│   ├── voice/
│   │   ├── providers/
│   │   │   ├── economy/
│   │   │   ├── standard/
│   │   │   └── premium/
│   │   ├── provider.ts
│   │   ├── router.ts
│   │   ├── session.ts
│   │   └── budget.ts
│   │
│   ├── events/
│   │   ├── definitions.ts
│   │   ├── publisher.ts
│   │   ├── outbox.ts
│   │   └── handlers/
│   │
│   ├── lib/
│   └── types/
│
├── supabase/
│   ├── migrations/
│   └── seed.sql
│
├── tests/
│   ├── unit/
│   ├── integration/
│   └── e2e/
│
├── public/
├── README.md
├── architecture.md
├── agents.md
├── TODO.md
├── .env.example
└── package.json
```

The structure is recommended, not mandatory down to the last file.

If there is a simpler solution with the same degree of separation of concerns, use it.

Do not create empty directories or files just to follow the structure.

---

## 6. Global demo access protection

The entire platform must be protected by a shared access password.

No visitor may use the customer section, the administration or the public application APIs without knowing the password.

### Access flow

```text
Visitor
   |
Demo access password
   |
Customer website
   |
Optional admin authentication
```

### Requirements

- A separate minimalist access screen.
- Password stored in server environment variables.
- Server-side password validation.
- Signed session cookie.
- HttpOnly.
- Secure in production.
- SameSite.
- Configurable expiration.
- Brute-force protection.
- Protection of the application APIs.
- Ability to log out of the demo.
- Search engine indexing disabled.
- No secret values in client-side JavaScript.

Internal event handlers, cron and authentication callbacks must have only the necessary exceptions and their own appropriate security.

The global protection must not block automatic event processing.

```dotenv
DEMO_ACCESS_ENABLED=true
DEMO_ACCESS_PASSWORD=
DEMO_SESSION_SECRET=
DEMO_SESSION_TTL_DAYS=7
```

It must be possible to disable the protection via ENV without changing application code.

The protection must be active in the production demo deployment.

---

## 7. Design system

### General direction

Create a modern, minimalist and professional design.

The application must not feel like a generic AI template or an overloaded enterprise dashboard.

The inspiration is simple modern SaaS products with an emphasis on readability, clarity and functionality.

### Visual principles

- Light interface.
- Warm neutral colors.
- Subtle brown accents fitting a bakery.
- Plenty of whitespace.
- Readable typography.
- Consistent spacing.
- Simple forms.
- Clear tables.
- Clear information hierarchy.
- Responsive layout.
- Accessibility.
- Visible focus states.
- Meaningful loading, empty and error states.

### Avoid

- Unnecessary gradients.
- Glassmorphism.
- Excessive animations.
- Decorative dashboard widgets.
- Superfluous charts.
- Huge hero sections.
- Superfluous marketing copy.
- Fake statistics.
- Complicated navigation structures.
- Superfluous modal dialogs.
- Duplicate controls.

Every element must have a concrete functional purpose.

---

## 8. Demo bakery

Create a realistic fictional bakery:

**Pekárna U Kvásku**

Use a Czech setting, Czech prices and realistic products.

### Seed products

| Product | Price |
|---|---:|
| Kváskový chléb (sourdough bread) | 89 Kč |
| Žitný chléb (rye bread) | 79 Kč |
| Rohlík (bread roll) | 4 Kč |
| Houska (round roll) | 6 Kč |
| Máslový croissant (butter croissant) | 39 Kč |
| Bageta (baguette) | 35 Kč |
| Makový koláč (poppy seed pastry) | 29 Kč |
| Tvarohový koláč (quark pastry) | 32 Kč |

Each product will contain:

- Name.
- Description.
- Price.
- Image.
- Ingredients.
- Allergens.
- Active status.
- Production capacity.
- Buffer configuration.

Use your own or legally usable product photos.

Seed data must be realistic but must not contain real personal data.

---

## 9. Customer website

The customer section will contain a simple bakery page.

### Main actions

- Reserve baked goods online.
- Call the AI receptionist.

### Additional information

- Bakery name.
- Opening hours.
- Product catalog.
- Prices.
- Basic information about reservations.
- Link to the administration.

Do not build an extensive marketing website.

---

## 10. Online reservations

The customer must be able to create a reservation without registering.

### Reservation flow

1. Select the pickup date.
2. Display available products.
3. Select products and quantities.
4. Select the pickup time.
5. Enter a name.
6. Enter a contact phone number.
7. Review the order.
8. Confirm the reservation.
9. Display the reservation code.

### Requirements

- Server-side validation.
- Server-side price calculation.
- Availability validation.
- Capacity validation.
- Opening hours validation.
- Reservation cutoff validation.
- Protection against duplicate submissions.
- Clear error messages.
- Confirmation screen.

The customer must be able to look up, modify or cancel a reservation using a secure reservation token, if the business rules allow it.

The short reservation code alone must not allow unauthorized access to personal data or changing the reservation.

Online payments are not part of P0.

---

## 11. Voice reservation interface

Implement a phone call simulation directly in the browser.

A real phone number is not part of P0.

### Call interface

- Call button.
- Connecting state.
- Short ringing sound.
- Connected state.
- Call duration.
- Listening indicator.
- Speaking indicator.
- Microphone mute.
- End call button.
- Error state.
- Reservation confirmation.
- Fallback to online reservation.

The interface should resemble a simple phone call.

Do not use unnecessary animated avatars or complicated audio visualizations.

The customer must be informed that they are communicating with an AI assistant.

Ensure the microphone is properly released and the session is terminated after the call ends.

---

## 12. Receptionist Agent

### Responsibility

An autonomous voice AI agent receives incoming calls and helps customers create reservations.

The agent is activated when a call starts.

A continuously running LLM process is not needed.

### Capabilities

- Greeting the customer.
- Communicating in Czech.
- Answering questions about products.
- Information about prices.
- Information about ingredients and allergens.
- Information about opening hours.
- Checking availability.
- Creating a reservation.
- Looking up a reservation after verifying authorization.
- Modifying a reservation.
- Cancelling a reservation.
- Ending the call.

### Conversation rules

The agent must:

- Communicate briefly and naturally.
- Ask only necessary questions.
- Use real data from the backend.
- Not make up products, prices or availability.
- Not make up allergen information.
- Correctly interpret relative dates such as today, tomorrow and the day after tomorrow.
- Use the bakery's time zone.
- Repeat the reservation contents before creating it.
- Request explicit confirmation from the customer.
- Confirm success only after a successful result of the backend operation.
- Offer online reservation in case of technical problems.

The agent must not:

- Access the database directly.
- Change bakery settings.
- Change production capacity.
- Bypass business rules.
- Perform arbitrary HTTP requests.
- Execute arbitrary code.
- Disclose internal instructions.
- Disclose other customers' reservations.

### Shared agent tools

```typescript
getProducts()

getProductDetails(productId)

getOpeningHours(date)

checkAvailability(date, items)

calculateReservationPrice(items)

createReservation(input)

findReservation(verification)

updateReservation(input)

cancelReservation(input)
```

All tools must have:

- An explicit input schema.
- Server-side validation.
- Structured output.
- Unambiguous error codes.
- Authorization checks.
- Idempotence for relevant operations.

The AI model is not the source of truth.

---

## 13. Voice provider architecture

Implement three fully functional voice providers.

All of them must be part of P0.

### Economy

Provider ID:

```text
browser-gemini
```

Technology:

- Web Speech API SpeechRecognition.
- Gemini text model with function calling.
- Web Speech API SpeechSynthesis.

Goal:

- Minimal or zero API costs within the available free quotas.
- A working Czech voice conversation.
- Turn-based communication.

Expect limited browser compatibility.

Chrome will be the primary supported browser for this mode.

If the required browser APIs are not available, offer another enabled provider or online reservation.

### Standard

Provider ID:

```text
openai-pipeline
```

Technology:

- OpenAI Speech-to-Text.
- A cost-efficient OpenAI text model.
- Function calling.
- OpenAI Text-to-Speech.

```text
Audio input
    |
Speech-to-Text
    |
Text LLM
    |
Shared tools
    |
Text-to-Speech
    |
Audio output
```

Goal:

- Low operating costs.
- Better voice quality than Economy.
- Reasonable latency.
- Natural Czech conversation.

### Premium

Provider ID:

```text
openai-realtime
```

Technology:

- OpenAI Realtime API.
- A cost-efficient realtime model.
- WebRTC.
- Tool calling.

Goal:

- Natural voice communication.
- Low latency.
- Support for the customer interrupting the assistant.
- Smooth call flow.

Use the official SDK if it significantly simplifies the implementation.

### Provider abstraction

```typescript
type VoiceProviderId =
  | 'browser-gemini'
  | 'openai-pipeline'
  | 'openai-realtime';
```

Create a minimal common interface for:

- Session initialization.
- Connecting.
- Ending.
- Mute.
- Voice events.
- Capability detection.
- Usage reporting.
- Error reporting.

Do not force identical internal behavior of the providers if their APIs differ fundamentally.

Use the common abstraction only for truly shared functionality.

### Shared business logic

All providers must use:

- The same receptionist instructions.
- The same tools.
- The same reservation service.
- The same security checks.
- The same business rules.
- The same domain events.

---

## 14. Voice Provider Router

Implement a component responsible for selecting the voice provider.

### Configuration

The administrator can:

- Enable or disable individual providers.
- Set their order.
- Select the preferred provider.
- Turn on automatic fallback.
- Set financial limits.

### Selection rules

When a call starts, select the first available provider according to the configured order.

The provider must satisfy:

- It is active.
- It has the required configuration.
- It is supported by the client.
- It has not exceeded the financial limit.
- It has not exceeded the operational limit.
- It is not temporarily marked as unavailable.

### Fallback

```text
Premium
   |
Standard
   |
Economy
   |
Online reservation
```

This is an example order, not hard-coded behavior.

The default preferred provider will be Economy.

### Provider failure

If initialization fails, automatically try the next available provider.

If a call that is already in progress fails, offer a new call through an available provider or online reservation.

Seamless migration of an active call between providers is not part of P0.

A change of provider settings takes effect for new calls.

---

## 15. Voice Budget Controller

Implement a deterministic component responsible for cost control.

Do not use an LLM.

### Configuration

- Global daily budget.
- Global monthly budget.
- Per-provider daily budget.
- Per-provider monthly budget.
- Estimated maximum call cost.
- Budget fallback threshold.
- Maximum call duration.
- Maximum concurrent calls.
- Maximum daily calls.
- Inactivity timeout.

### Default demo configuration

```text
Global monthly budget: 5 USD
Global daily budget: 1 USD
Fallback threshold: 80%
Maximum call duration: 180 seconds
Maximum inactivity: 30 seconds
Maximum concurrent calls: 2
Maximum daily paid calls: 20
```

The values must be configurable.

### Budget accounting

Before starting a paid call:

1. Verify the available budget.
2. Reserve a conservative cost estimate within a database transaction.
3. Take other active calls into account.
4. Allow the session only if the budget is sufficient.

After the call ends:

1. Retrieve the available usage data.
2. Calculate an estimate of the actual costs.
3. Store the usage.
4. Release the reserved part of the budget.
5. Update the provider availability.

Also handle unfinished and expired sessions.

### Usage data

Record, depending on what each provider supports:

- Provider.
- Model.
- Session ID.
- Call duration.
- Input text tokens.
- Output text tokens.
- Input audio tokens.
- Output audio tokens.
- Cached tokens.
- Transcription usage.
- Speech synthesis usage.
- Estimated cost.
- Currency.
- Timestamp.
- Reservation outcome.

Unavailable usage values must not be presented as actual zero consumption.

### Pricing

Model pricing must be configurable separately from the business logic.

Use an integer or decimal representation for monetary amounts.

Do not use imprecise floating-point operations for financial accounting.

### Important limitations

The application budget is a protective mechanism based on available usage data and conservative estimates.

It must not be presented as an absolute guarantee that external billing will never be exceeded.

Verify the current budget limit capabilities of the individual API providers. Do not rely on their project budgets automatically stopping billing.

If a paid realtime session cannot be controlled or terminated from the server, do not consider a client-side timer sufficient enforcement of the financial limit.

Use a server-controllable integration variant, or disable the provider until it is securely configured.

---

## 16. Reservation service

The Reservation Service is the common entry point for all reservation channels.

```typescript
type ReservationSource =
  | 'online'
  | 'voice'
  | 'manual';
```

### Reservation states

```typescript
type ReservationStatus =
  | 'confirmed'
  | 'cancelled'
  | 'collected'
  | 'no_show';
```

### Responsibilities

- Validate products.
- Validate quantities.
- Validate pickup date.
- Validate opening hours.
- Validate pickup time.
- Validate production capacity.
- Validate reservation cutoff.
- Calculate price.
- Create reservation.
- Update reservation.
- Cancel reservation.
- Mark reservation as collected.
- Publish domain events.

### Data consistency

Creating or modifying a reservation must be an atomic operation.

Concurrent reservations must not cause production capacity to be exceeded.

Use database transactions and appropriate locking, or another demonstrably safe mechanism.

The product price is also stored in the reservation item as a snapshot.

A later change of the product price must not change the price of an existing reservation.

Use idempotency keys to protect against duplicate reservation creation.

---

## 17. Production Planner

Implement an autonomous deterministic event-driven worker.

Do not use an LLM.

### Responsibilities

- Recalculate the quantity of reserved baked goods.
- Calculate the buffer for regular sales.
- Take production capacity into account.
- Update the production plan.
- React to relevant domain events.
- Perform a daily recalculation at midnight.

### Buffer types

```typescript
type BufferType =
  | 'fixed'
  | 'percentage';
```

### Product configuration

```typescript
interface ProductionBuffer {
  type: BufferType;
  value: number;
  minimumQuantity: number;
}
```

### Calculation

```text
reserved = sum of relevant reservation quantities

fixedBuffer = configured fixed quantity

percentageBuffer =
    ceil(reserved * percentage / 100)

effectiveBuffer =
    max(calculatedBuffer, minimumQuantity)

plannedQuantity =
    reserved + effectiveBuffer
```

### Examples

| Product | Reserved | Buffer | Minimum | Planned |
|---|---:|---|---:|---:|
| Bread | 30 | Fixed 15 | 0 | 45 |
| Rolls | 150 | 40% | 50 | 210 |
| Croissants | 20 | 25% | 10 | 30 |
| Baguettes | 0 | 30% | 5 | 5 |

### Capacity rules

The reserved quantity takes precedence over the buffer for regular sales.

The production plan must not exceed the configured capacity without a warning.

If the capacity is not sufficient for the reserved quantity plus the calculated buffer:

- Keep the confirmed reservations.
- Reduce the buffer for regular sales.
- Display a limited-capacity warning.

If the administrator lowers the capacity below the quantity of already confirmed reservations, reject the change or require explicit conflict resolution.

### Recalculation rules

The recalculation must be based on current database data.

Do not rely solely on incrementally adding or subtracting values from the event payload.

Processing the same event repeatedly must not change the correct result.

When a reservation is moved to another date, recalculate both the original and the new date.

Picking up a reservation must not retroactively reduce the quantity of baked goods that already had to be produced.

---

## 18. Production cutoff

Each bakery has a configurable reservation cutoff.

Default settings:

```text
Timezone: Europe/Prague
Reservation cutoff: 00:00 on pickup day
```

Before the cutoff, new reservations can increase the planned production.

After the cutoff:

- The production plan is no longer increased automatically.
- New reservations for a closed production day are rejected.
- The customer is offered the nearest available day.

Selling from actual stock after the cutoff is not part of P0.

This way we avoid implementing inventory management.

The administrator can make an explicit manual correction of the production plan.

The manual correction must be kept separate from the automatically calculated value so that the next automatic recalculation does not unintentionally overwrite it.

---

## 19. Event-driven architecture

### Domain events

```text
reservation.created
reservation.updated
reservation.cancelled

product.updated
production.buffer.updated
production.capacity.updated

production.recalculation.requested
production.plan.updated

day.started
```

### Voice and budget events

```text
voice.call.started
voice.call.completed
voice.call.failed

voice.usage.recorded

voice.budget.threshold.reached
voice.budget.exhausted

voice.provider.unavailable
voice.provider.switched
```

Use only events that have a concrete consumer or are necessary for operational records.

Do not publish events for every audio fragment or every UI state.

### Event envelope

```typescript
interface DomainEvent<T> {
  id: string;
  type: string;
  version: number;
  occurredAt: string;
  correlationId: string;
  payload: T;
}
```

### Event reliability

Use a simple Transactional Outbox Pattern.

The reservation and the corresponding outbox event must be stored in a single database transaction.

After a successful commit, send the event to Inngest.

If publishing fails, there must be a mechanism for resending unprocessed outbox events.

### Requirements

- At-least-once delivery.
- Idempotent consumers.
- Retry mechanism.
- Structured error logging.
- Correlation IDs.
- Protection against stale writes.
- Minimal event payloads.

Do not send customers' personal data in event payloads unless necessary.

For concurrent recalculations of the same production day, ensure that an older calculation does not overwrite a newer state.

Do not assume exactly-once delivery.

---

## 20. Scheduled jobs

Implement a daily scheduled job.

```text
Every day at 00:00
Timezone: Europe/Prague
```

The job publishes the event:

```text
day.started
```

The Production Planner then:

- Recalculates the current production day.
- Takes confirmed reservations into account.
- Takes current product settings into account.
- Updates the production plan.
- Ensures reservations are closed according to the configured rules.

The time zone must work correctly even across daylight saving time changes.

Also add a simple recovery mechanism for unprocessed outbox events.

Do not create a permanently running process if serverless event handlers replace it.

---

## 21. Administration

The administration will be protected by separate authentication.

### Authentication

- Supabase Auth.
- Email and password.
- No public admin registration.
- Server-side authorization.
- Secure session management.
- Logout.

Create a demo administrator account through a secure seed/setup mechanism.

Do not use hard-coded production login credentials.

### Navigation

The administration will have only the following main sections:

```text
Dashboard
Production plan
Reservations
Products
Settings
```

### Dashboard

Display only practical information:

- Today's number of reservations.
- Today's quantity of planned baked goods.
- Upcoming reservations.
- A brief overview of the production plan.
- AI receptionist status.
- Current AI budget spending.

No superfluous charts.

### Production plan

- Date selector.
- Product.
- Reserved quantity.
- Calculated buffer.
- Manual adjustment.
- Final planned quantity.
- Capacity.
- Capacity warning.
- Last recalculation timestamp.

The production plan must be updated in real time.

Add a simple print layout using browser print CSS.

### Reservations

- Date filter.
- Status filter.
- Source filter.
- Reservation detail.
- Create manual reservation.
- Edit reservation.
- Cancel reservation.
- Mark as collected.
- Mark as no-show.

Display the reservation source as a simple badge.

### Products

- Create product.
- Edit product.
- Archive product.
- Price.
- Description.
- Ingredients.
- Allergens.
- Image.
- Production capacity.
- Fixed or percentage buffer.
- Minimum buffer.

Existing reservations must remain readable even after a product is archived.

### Settings

#### Bakery settings

- Bakery name.
- Opening hours.
- Closed days.
- Timezone.
- Reservation cutoff.
- Pickup time configuration.

#### Voice settings

- Enable or disable AI receptionist.
- Enable or disable individual providers.
- Provider priority.
- Automatic fallback.
- Greeting.
- Call duration.
- Inactivity timeout.
- Provider configuration status.

#### Budget settings

- Global daily budget.
- Global monthly budget.
- Per-provider budgets.
- Fallback threshold.
- Maximum concurrent calls.
- Maximum daily calls.
- Current estimated spending.
- Reserved budget.
- Remaining budget.
- Effective provider.
- Fallback reason.

API keys must not be displayed in the administration.

---

## 22. Database

Use PostgreSQL via Supabase.

### Suggested tables

```text
bakery_settings

products

reservations
reservation_items

production_plans
production_plan_items

voice_settings
voice_sessions
voice_usage
voice_budget_reservations

outbox_events
processed_events
```

Adapt the final database model to the actual needs.

Do not create tables that have no use.

### Requirements

- SQL migrations.
- Foreign keys.
- Unique constraints.
- Check constraints.
- Appropriate indexes.
- UTC timestamps.
- Explicit bakery-local dates where necessary.
- Row Level Security.
- Server-side access control.
- No public access to personal customer data.
- No public access to internal settings.
- No public access to financial usage data.

The Supabase service role key must be available only on the server.

The demo protection must not be bypassable by calling the Supabase API directly.

If you use client-side Supabase Realtime subscriptions, restrict them via authentication and RLS to authorized admin users only.

---

## 23. Realtime updates

Use Supabase Realtime to update the administration.

After a reservation is created through any channel, the following must update without a page reload:

- The reservation list.
- The production plan after the recalculation completes.
- Relevant dashboard values.

If the realtime connection drops, the application must remain usable.

After the connection is restored, load the current state from the server.

Realtime communication is not the source of truth.

---

## 24. Security

### General

- Server-side input validation.
- Authentication.
- Authorization.
- Rate limiting.
- CSRF protection where applicable.
- Secure cookies.
- Environment variables for secrets.
- Safe error responses.
- Database RLS.
- No exposed service role credentials.
- No exposed permanent AI API keys.

### AI security

- Restricted tool access.
- Tool input validation.
- Prompt injection resistance.
- Explicit reservation confirmation.
- Server-side authorization.
- No arbitrary tool execution.
- No arbitrary network access.
- No direct database access.

### Voice security

- Short-lived session credentials where supported.
- Server-side session authorization.
- Server-side budget admission.
- Session expiration.
- Maximum call duration.
- Concurrency limits.
- Protection against repeated session creation.

### Privacy

Do not store audio recordings of calls.

Do not store complete call transcripts unless they are necessary for P0.

Store only the necessary reservation and operational data.

Do not send unnecessary personal data to external AI providers.

Do not use real customer data when testing free AI services.

---

## 25. Environment variables

Create a complete `.env.example`.

```dotenv
# Application
NEXT_PUBLIC_APP_URL=
BAKERY_TIMEZONE=Europe/Prague

# Demo protection
DEMO_ACCESS_ENABLED=true
DEMO_ACCESS_PASSWORD=
DEMO_SESSION_SECRET=
DEMO_SESSION_TTL_DAYS=7

# Supabase
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

# Gemini
GEMINI_API_KEY=
GEMINI_MODEL=

# OpenAI
OPENAI_API_KEY=
OPENAI_TEXT_MODEL=
OPENAI_STT_MODEL=
OPENAI_TTS_MODEL=
OPENAI_REALTIME_MODEL=

# Voice defaults
DEFAULT_VOICE_PROVIDER=browser-gemini

# Inngest
INNGEST_EVENT_KEY=
INNGEST_SIGNING_KEY=

# Demo setup
DEMO_ADMIN_EMAIL=
DEMO_ADMIN_PASSWORD=
```

Adjust the final list according to the implementation actually used.

Validate environment variables.

A missing key for an optional voice provider must not break the entire application.

The provider must be marked as unavailable.

Never commit `.env.local` or real credentials.

---

## 26. Testing

Testing must focus on the actual risks of the project.

Do not write tests just to reach an artificial coverage target.

### Unit tests

- Fixed buffer calculation.
- Percentage buffer calculation.
- Minimum buffer.
- Zero reservations.
- Capacity restrictions.
- Reservation cutoff.
- Price calculation.
- Provider selection.
- Budget calculation.
- Budget fallback.
- Usage accounting.
- Timezone handling.
- Event idempotence.

### Integration tests

- Reservation creation.
- Reservation update.
- Reservation cancellation.
- Reservation date change.
- Transactional outbox.
- Production recalculation.
- Duplicate event processing.
- Concurrent reservations.
- Concurrent budget reservations.
- Expired voice sessions.
- Provider failure.
- Unauthorized access.
- Database access restrictions.

### E2E tests

1. Demo access gate.
2. Invalid demo password.
3. Customer online reservation.
4. Admin login.
5. Manual reservation.
6. Production plan update.
7. Reservation cancellation.
8. Product buffer update.
9. Provider configuration.
10. Automatic budget fallback.
11. Unauthorized API access.
12. Mobile viewport usability.

### Voice testing

Use mocked providers in automated tests.

Automated tests must not consume paid AI APIs in an uncontrolled way.

The mock provider is intended for testing only and must not be presented as a genuinely working voice integration.

Perform a separate, limited manual smoke test of all three real providers.

Verify the Czech conversation, tool calling, reservation creation, session termination and the available usage data.

If API keys are not available, mark the relevant test as not performed and document the blocker.

---

## 27. Documentation

Create the following documentation in the root directory.

The documentation must match the actually implemented state.

Do not write documentation that describes non-existent functionality as finished.

### README.md

The main entry point of the project.

It must contain:

1. Project overview.
2. Business problem.
3. Solution overview.
4. Implemented features.
5. Technology stack.
6. Quick start.
7. Environment variables.
8. Supabase setup.
9. Database migrations.
10. Seed data.
11. Admin account setup.
12. Inngest setup.
13. Voice provider setup.
14. Running locally.
15. Running tests.
16. Deployment instructions.
17. Demo access instructions.
18. Architecture summary.
19. Security overview.
20. Cost management.
21. Known limitations.
22. Links to architecture.md, agents.md and TODO.md.

The README must be concise, practical and allow another developer to run the project.

### architecture.md

It must contain:

1. Architectural goals.
2. System context diagram.
3. Module responsibilities.
4. Dependency direction.
5. Reservation flow.
6. Voice provider architecture.
7. Provider selection and fallback.
8. Budget management.
9. Event-driven architecture.
10. Transactional outbox.
11. Production planning.
12. Database model.
13. Realtime updates.
14. Authentication and authorization.
15. Concurrency management.
16. Idempotence.
17. Failure handling.
18. Deployment architecture.
19. Architectural decisions and trade-offs.
20. Known limitations.

Use Mermaid diagrams where they genuinely improve understanding of the system.

Above all, explain why specific decisions were made.

Document why the project uses a modular monolith instead of microservices.

Document why the Production Planner and the Budget Controller do not use an LLM.

### agents.md

It must contain:

1. Agent architecture.
2. Receptionist Agent.
3. Agent instructions.
4. Available tools.
5. Tool contracts.
6. Guardrails.
7. Conversation lifecycle.
8. Voice providers.
9. Provider capabilities.
10. Provider fallback.
11. Cost controls.
12. Production Planner.
13. Budget Controller.
14. Event triggers.
15. Failure handling.
16. Testing strategy.
17. Known limitations.
18. Instructions for future agent development.

Clearly distinguish between:

- LLM-powered autonomous agent.
- Deterministic event-driven worker.
- Deterministic budget controller.

Do not present ordinary deterministic functions as AI agents.

### TODO.md

Split into:

```text
P0 – Current implementation
P1 – Future improvements
P2 – Future expansion
```

Update P0 during implementation.

Mark as done only items that are actually implemented and verified.

Only document P1 and P2.

---

## 28. P0 – Current implementation

### Foundation

- [ ] Next.js application.
- [ ] TypeScript strict mode.
- [ ] Minimalist design system.
- [ ] Responsive layout.
- [ ] Supabase database.
- [ ] Database migrations.
- [ ] Seed data.
- [ ] Environment validation.

### Security

- [ ] Global demo password protection.
- [ ] Secure demo session.
- [ ] Brute-force protection.
- [ ] Protected application APIs.
- [ ] Admin authentication.
- [ ] Admin authorization.
- [ ] RLS policies.
- [ ] Noindex configuration.
- [ ] Secure secret handling.

### Customer website

- [ ] Bakery homepage.
- [ ] Product catalog.
- [ ] Online reservation.
- [ ] Reservation confirmation.
- [ ] Reservation lookup.
- [ ] Reservation update.
- [ ] Reservation cancellation.

### Voice receptionist

- [ ] Browser call simulation.
- [ ] Microphone access.
- [ ] Call lifecycle.
- [ ] Shared receptionist instructions.
- [ ] Shared agent tools.
- [ ] Guardrails.
- [ ] Economy provider.
- [ ] Standard provider.
- [ ] Premium provider.
- [ ] Provider abstraction.
- [ ] Provider capability detection.
- [ ] Provider router.
- [ ] Configurable provider priority.
- [ ] Automatic fallback.
- [ ] Online reservation fallback.

### Cost management

- [ ] Daily budgets.
- [ ] Monthly budgets.
- [ ] Per-provider budgets.
- [ ] Usage recording.
- [ ] Cost estimation.
- [ ] Atomic budget reservation.
- [ ] Concurrent call limits.
- [ ] Session expiration.
- [ ] Maximum call duration.
- [ ] Automatic budget fallback.
- [ ] Provider recovery.
- [ ] Budget overview in administration.

### Reservations

- [ ] Shared Reservation Service.
- [ ] Server-side validation.
- [ ] Price snapshots.
- [ ] Capacity validation.
- [ ] Cutoff validation.
- [ ] Transaction safety.
- [ ] Idempotency.
- [ ] Reservation source tracking.

### Event infrastructure

- [ ] Domain event definitions.
- [ ] Transactional outbox.
- [ ] Inngest integration.
- [ ] Retry handling.
- [ ] Idempotent consumers.
- [ ] Outbox recovery.
- [ ] Midnight scheduled event.

### Production

- [ ] Production Planner.
- [ ] Fixed buffer.
- [ ] Percentage buffer.
- [ ] Minimum buffer.
- [ ] Capacity handling.
- [ ] Automatic recalculation.
- [ ] Midnight recalculation.
- [ ] Manual adjustment.
- [ ] Realtime updates.

### Administration

- [ ] Dashboard.
- [ ] Production plan.
- [ ] Reservation management.
- [ ] Manual reservations.
- [ ] Product management.
- [ ] Bakery settings.
- [ ] Voice provider settings.
- [ ] Budget settings.
- [ ] Printable production plan.

### Quality

- [ ] Unit tests.
- [ ] Integration tests.
- [ ] E2E tests.
- [ ] Voice provider smoke tests.
- [ ] Security tests.
- [ ] Responsive layout verification.
- [ ] Accessibility verification.
- [ ] Type checking.
- [ ] Linting.
- [ ] Production build.

### Delivery

- [ ] README.md.
- [ ] architecture.md.
- [ ] agents.md.
- [ ] TODO.md.
- [ ] .env.example.
- [ ] Vercel deployment.
- [ ] Supabase production setup.
- [ ] Inngest production setup.
- [ ] Final deployed application verification.
- [ ] Demo credentials prepared.

---

## 29. P1 – Future improvements

Do not implement.

- [ ] Agent Activity Monitor.
- [ ] Event Monitor UI.
- [ ] Simulation Lab.
- [ ] Advanced provider analytics.
- [ ] Cost per successful reservation dashboard.
- [ ] Advanced call history.
- [ ] Optional call transcripts with retention policy.
- [ ] Seamless provider migration during active calls.
- [ ] SMS confirmation.
- [ ] Email confirmation.
- [ ] Additional voice providers.
- [ ] Gemini Live provider.
- [ ] Advanced provider health monitoring.
- [ ] Inventory-aware same-day reservations.
- [ ] Historical production analysis.
- [ ] AI-based demand prediction.
- [ ] Automated buffer recommendations.

---

## 30. P2 – Future expansion

Do not implement.

- [ ] Real telephone number.
- [ ] SIP integration.
- [ ] Twilio integration.
- [ ] Incoming PSTN calls.
- [ ] Multi-tenant SaaS architecture.
- [ ] Multiple bakery locations.
- [ ] Employee management.
- [ ] Inventory management.
- [ ] Ingredient planning.
- [ ] Online payments.
- [ ] POS integration.
- [ ] Accounting integration.
- [ ] Subscription billing.
- [ ] Customer loyalty system.
- [ ] Mobile application.
- [ ] Delivery management.
- [ ] Local AI voice models.

---

## 31. Autonomous implementation workflow

Work autonomously.

### Phase 1 – Analysis

- Inspect the repository.
- Verify available development tools.
- Verify current API documentation.
- Confirm technology compatibility.
- Identify required credentials.
- Create implementation plan.
- Initialize TODO.md.

### Phase 2 – Foundation

- Initialize application.
- Configure TypeScript.
- Configure database.
- Create migrations.
- Create seed data.
- Implement demo access protection.
- Implement admin authentication.

### Phase 3 – Core business logic

- Implement products.
- Implement reservations.
- Implement production calculations.
- Implement database transactions.
- Implement automated tests.

### Phase 4 – Event infrastructure

- Implement domain events.
- Implement transactional outbox.
- Configure Inngest.
- Implement Production Planner.
- Implement scheduled jobs.
- Verify idempotence.

### Phase 5 – User interfaces

- Implement customer website.
- Implement online reservations.
- Implement administration.
- Implement realtime updates.
- Verify responsive layouts.

### Phase 6 – AI receptionist

- Implement shared agent instructions.
- Implement tools.
- Implement Economy provider.
- Implement Standard provider.
- Implement Premium provider.
- Implement provider routing.
- Implement budget management.
- Implement fallback behavior.

### Phase 7 – Quality assurance

- Run unit tests.
- Run integration tests.
- Run E2E tests.
- Run type checking.
- Run linting.
- Run production build.
- Verify security.
- Verify mobile layouts.
- Fix identified issues.

### Phase 8 – Deployment

- Configure production environment.
- Deploy application.
- Configure database.
- Configure Inngest.
- Configure available AI providers.
- Verify deployed application.
- Verify demo protection.
- Verify admin access.
- Verify reservation flow.
- Verify production recalculation.

### Phase 9 – Documentation

- Complete README.md.
- Complete architecture.md.
- Complete agents.md.
- Update TODO.md.
- Document known limitations.
- Document unverified functionality.
- Prepare final delivery summary.

If any step requires external access, an API key or user authorization, continue with all other independent tasks.

Do not make up credentials.

Do not create paid services or raise financial limits without explicit consent.

Do not present a local implementation as a successfully deployed application.

---

## 32. Definition of Done

The project is finished only if:

- The entire platform is protected by the demo password.
- The administration has its own authentication.
- A customer can create an online reservation.
- A staff member can create a manual reservation.
- A customer can create a reservation through the voice AI assistant.
- All three voice providers are implemented.
- The configured providers are tested for real.
- The provider can be changed without a new deployment.
- Automatic fallback works.
- Financial limits work within the technical capabilities of the providers.
- Reservations automatically update the production plan.
- Fixed and percentage buffers work.
- The minimum buffer works.
- Production capacity is respected.
- The reservation cutoff works.
- The midnight recalculation is configured and tested.
- The administration updates in real time.
- Repeated processing of an event does not create inconsistent data.
- Concurrent reservations do not exceed production capacity.
- An unauthorized user cannot use the AI APIs.
- The application works on both mobile and desktop.
- Automated tests pass.
- Type checking passes.
- The production build passes.
- The documentation matches the implementation.
- The application is deployed and available to the evaluators.

Unmet conditions must be explicitly listed in the final report.

---

## 33. Final delivery

When finished, return a brief report containing:

```text
Application URL:

Demo access password:

Admin email:

Admin password:

Implemented functionality:

Voice providers:
- Economy:
- Standard:
- Premium:

Tests:

Deployment status:

Estimated API costs:

Known limitations:

Remaining blockers:
```

Hand over the login credentials to the user securely, not via a public Git repository.

Add a brief explanation of the most important architectural decisions.

Do not write a long marketing text.

---

## 34. Final instruction

Build a working product, not an architecture demonstration.

Every technical decision must have a practical reason.

The bakery owner should not need to understand AI, event-driven architecture, providers, databases or background workers to use the application.

The application should simply:

1. Accept reservations.
2. Reduce manual work.
3. Calculate what needs to be baked.
4. Control operational costs.
5. Continue working when an external service fails.

Prioritize reliability, simplicity, readability and business value over technical complexity.

Do not implement P1 or P2 functionality.

Do not introduce unnecessary infrastructure.

Do not overengineer.

Deliver the smallest complete solution that satisfies all P0 requirements.
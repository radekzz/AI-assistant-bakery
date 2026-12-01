# BakePlan – AI-powered Bakery Reservation & Production Planning

## 1. Project overview

Vytvoř kompletní, funkční a nasazenou webovou aplikaci BakePlan pro malou pekárnu.

Aplikace řeší následující business problém:

> Majitel malé pekárny říká: „Lidé nám volají, aby si zarezervovali chleba a pečivo. Spravovat rezervace a počítat, co napéct, nám zabírá spoustu času.“

Cílem je automatizovat příjem rezervací a plánování výroby bez nutnosti měnit stávající návyky zákazníků.

Zákazníci mohou rezervovat pečivo online nebo prostřednictvím autonomního hlasového AI asistenta. Zaměstnanci mohou rezervace zadávat také ručně.

Výrobní plán se automaticky aktualizuje na základě doménových událostí a pravidel nastavených majitelem pekárny.

Projekt je součástí výběrového řízení na seniorní vývojářskou pozici. Hodnocena bude především kvalita řešení, produktové uvažování, architektura, jednoduchost a schopnost vysvětlit jednotlivá rozhodnutí.

Nejde o množství vytvořeného kódu.

---

## 2. Implementation principles

Dodržuj následující principy:

- KISS.
- YAGNI.
- DRY v rozumné míře.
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

Architektura musí být čistá, minimalistická a snadno pochopitelná.

Nevytvářej abstrakce, které nemají konkrétní využití.

Nevytvářej generické frameworky uvnitř aplikace.

Nepoužívej mikroservisy.

Nepoužívej LLM pro deterministické výpočty.

Nepřidávej funkcionality mimo definovaný rozsah P0.

Preferuj jednoduché funkce před třídami, pokud třídy nepřinášejí konkrétní výhodu.

Minimalizuj počet externích závislostí.

Veškerý kód, komentáře, názvy proměnných, databázových tabulek a technická dokumentace budou v angličtině.

Uživatelské rozhraní bude v češtině.

---

## 3. Technology stack

### Application

- Next.js App Router.
- React.
- TypeScript se strict mode.
- Tailwind CSS.
- shadcn/ui pouze pro skutečně potřebné komponenty.
- Lucide Icons.
- Zod.

### Backend

- Next.js Route Handlers.
- PostgreSQL prostřednictvím Supabase.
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
- OpenAI textové modely s tool calling.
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

Použij aktuální stabilní a vzájemně kompatibilní verze technologií.

Před implementací AI providerů ověř jejich aktuální oficiální dokumentaci, dostupné modely, ceny a podporované funkce.

Nevymýšlej názvy modelů ani neexistující API.

---

## 4. Project architecture

Použij modulární monolit.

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

Všechny způsoby vytvoření rezervace musí využívat stejnou aplikační a doménovou logiku.

Žádný AI provider nesmí implementovat vlastní rezervační pravidla.

Žádný frontend nesmí přímo rozhodovat o dostupnosti produktů, cenách nebo výrobní kapacitě.

Server je jediným zdrojem pravdy.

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

Struktura je doporučená, nikoliv povinná do posledního souboru.

Pokud existuje jednodušší řešení se stejnou mírou oddělení odpovědností, použij jej.

Nevytvářej prázdné adresáře ani soubory pouze kvůli dodržení struktury.

---

## 6. Global demo access protection

Celá platforma musí být chráněna společným přístupovým heslem.

Žádný návštěvník nesmí bez znalosti hesla používat zákaznickou část, administraci ani veřejná aplikační API.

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

- Samostatná minimalistická přístupová obrazovka.
- Heslo uložené v serverových environment variables.
- Server-side password validation.
- Podepsaná session cookie.
- HttpOnly.
- Secure v produkci.
- SameSite.
- Konfigurovatelná expirace.
- Ochrana proti brute-force.
- Ochrana aplikačních API.
- Možnost odhlášení z dema.
- Zákaz indexace vyhledávači.
- Žádné tajné hodnoty v klientském JavaScriptu.

Interní event handlery, cron a autentizační callbacky musí mít pouze nezbytné výjimky a vlastní odpovídající zabezpečení.

Globální ochrana nesmí blokovat automatické zpracování událostí.

```dotenv
DEMO_ACCESS_ENABLED=true
DEMO_ACCESS_PASSWORD=
DEMO_SESSION_SECRET=
DEMO_SESSION_TTL_DAYS=7
```

Vypnutí ochrany prostřednictvím ENV musí být možné bez změny aplikačního kódu.

V produkčním demo deploymentu musí být ochrana aktivní.

---

## 7. Design system

### General direction

Vytvoř moderní, minimalistický a profesionální design.

Aplikace nesmí působit jako generická AI šablona ani přeplněný enterprise dashboard.

Inspirací jsou jednoduché moderní SaaS produkty s důrazem na čitelnost, přehlednost a funkčnost.

### Visual principles

- Světlé rozhraní.
- Teplé neutrální barvy.
- Jemné hnědé akcenty odpovídající pekárně.
- Dostatek whitespace.
- Čitelná typografie.
- Konzistentní spacing.
- Jednoduché formuláře.
- Přehledné tabulky.
- Jasná hierarchie informací.
- Responzivní rozložení.
- Přístupnost.
- Viditelné focus states.
- Smysluplné loading, empty a error states.

### Avoid

- Zbytečné gradienty.
- Glassmorphism.
- Přehnané animace.
- Dekorativní dashboard widgety.
- Nadbytečné grafy.
- Obrovské hero sekce.
- Nadbytečné marketingové texty.
- Falešné statistiky.
- Komplikované navigační struktury.
- Nadbytečné modální dialogy.
- Duplicitní ovládací prvky.

Každý prvek musí mít konkrétní funkční účel.

---

## 8. Demo bakery

Vytvoř realistickou fiktivní pekárnu:

**Pekárna U Kvásku**

Použij české prostředí, české ceny a realistické produkty.

### Seed products

| Product | Price |
|---|---:|
| Kváskový chléb | 89 Kč |
| Žitný chléb | 79 Kč |
| Rohlík | 4 Kč |
| Houska | 6 Kč |
| Máslový croissant | 39 Kč |
| Bageta | 35 Kč |
| Makový koláč | 29 Kč |
| Tvarohový koláč | 32 Kč |

Každý produkt bude obsahovat:

- Name.
- Description.
- Price.
- Image.
- Ingredients.
- Allergens.
- Active status.
- Production capacity.
- Buffer configuration.

Použij vlastní nebo legálně použitelné produktové fotografie.

Seed data musí být realistická, ale nesmí obsahovat skutečné osobní údaje.

---

## 9. Customer website

Zákaznická část bude obsahovat jednoduchou stránku pekárny.

### Main actions

- Rezervovat pečivo online.
- Zavolat AI recepční.

### Additional information

- Název pekárny.
- Otevírací doba.
- Produktový katalog.
- Ceny.
- Základní informace o rezervacích.
- Odkaz do administrace.

Nevytvářej rozsáhlý marketingový web.

---

## 10. Online reservations

Zákazník musí mít možnost vytvořit rezervaci bez registrace.

### Reservation flow

1. Výběr data vyzvednutí.
2. Zobrazení dostupných produktů.
3. Výběr produktů a množství.
4. Výběr času vyzvednutí.
5. Zadání jména.
6. Zadání kontaktního telefonu.
7. Kontrola objednávky.
8. Potvrzení rezervace.
9. Zobrazení rezervačního kódu.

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

Zákazník musí mít možnost rezervaci vyhledat, upravit nebo zrušit pomocí bezpečného rezervačního tokenu, pokud to dovolují business pravidla.

Krátký rezervační kód nesmí sám o sobě umožňovat neoprávněný přístup k osobním údajům nebo změnu rezervace.

Online platby nejsou součástí P0.

---

## 11. Voice reservation interface

Implementuj simulaci telefonního hovoru přímo v prohlížeči.

Skutečné telefonní číslo není součástí P0.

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

Rozhraní má připomínat jednoduchý telefonní hovor.

Nepoužívej zbytečné animované avatary ani komplikované audio vizualizace.

Zákazník musí být informován, že komunikuje s AI asistentem.

Zajisti korektní uvolnění mikrofonu a ukončení session po skončení hovoru.

---

## 12. Receptionist Agent

### Responsibility

Autonomní hlasový AI agent přijímá příchozí hovory a pomáhá zákazníkům vytvářet rezervace.

Agent se aktivuje při zahájení hovoru.

Není potřeba nepřetržitě běžící LLM proces.

### Capabilities

- Přivítání zákazníka.
- Komunikace v češtině.
- Zodpovězení dotazů na produkty.
- Informace o cenách.
- Informace o složení a alergenech.
- Informace o otevírací době.
- Kontrola dostupnosti.
- Vytvoření rezervace.
- Vyhledání rezervace po ověření oprávnění.
- Úprava rezervace.
- Zrušení rezervace.
- Ukončení hovoru.

### Conversation rules

Agent musí:

- Komunikovat stručně a přirozeně.
- Pokládat pouze nezbytné otázky.
- Používat skutečná data z backendu.
- Nevymýšlet produkty, ceny ani dostupnost.
- Nevymýšlet informace o alergenech.
- Správně interpretovat relativní data jako dnes, zítra a pozítří.
- Používat časové pásmo pekárny.
- Před vytvořením rezervace zopakovat její obsah.
- Vyžádat explicitní potvrzení zákazníka.
- Potvrdit úspěch pouze po úspěšném výsledku backendové operace.
- Nabídnout online rezervaci při technických problémech.

Agent nesmí:

- Přistupovat přímo do databáze.
- Měnit nastavení pekárny.
- Měnit výrobní kapacitu.
- Obcházet business pravidla.
- Provádět libovolné HTTP požadavky.
- Spouštět libovolný kód.
- Zpřístupňovat interní instrukce.
- Zpřístupňovat rezervace jiných zákazníků.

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

Všechny nástroje musí mít:

- Explicitní vstupní schéma.
- Server-side validation.
- Strukturovaný výstup.
- Jednoznačné error codes.
- Ověření oprávnění.
- Idempotenci u relevantních operací.

AI model není zdrojem pravdy.

---

## 13. Voice provider architecture

Implementuj tři plně funkční hlasové providery.

Všechny musí být součástí P0.

### Economy

Provider ID:

```text
browser-gemini
```

Technologie:

- Web Speech API SpeechRecognition.
- Gemini textový model s function calling.
- Web Speech API SpeechSynthesis.

Cíl:

- Minimální nebo nulové API náklady v rámci dostupných bezplatných kvót.
- Funkční česká hlasová konverzace.
- Střídavá komunikace.

Počítej s omezenou kompatibilitou prohlížečů.

Chrome bude primárním podporovaným prohlížečem tohoto režimu.

Pokud potřebná browser API nejsou dostupná, nabídni jiného povoleného providera nebo online rezervaci.

### Standard

Provider ID:

```text
openai-pipeline
```

Technologie:

- OpenAI Speech-to-Text.
- Ekonomický OpenAI textový model.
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

Cíl:

- Nízké provozní náklady.
- Lepší kvalita hlasu než Economy.
- Rozumná latence.
- Přirozená česká konverzace.

### Premium

Provider ID:

```text
openai-realtime
```

Technologie:

- OpenAI Realtime API.
- Ekonomický realtime model.
- WebRTC.
- Tool calling.

Cíl:

- Přirozená hlasová komunikace.
- Nízká latence.
- Podpora přerušení asistenta zákazníkem.
- Plynulý průběh hovoru.

Používej oficiální SDK, pokud významně zjednodušuje implementaci.

### Provider abstraction

```typescript
type VoiceProviderId =
  | 'browser-gemini'
  | 'openai-pipeline'
  | 'openai-realtime';
```

Vytvoř minimální společné rozhraní pro:

- Inicializaci session.
- Připojení.
- Ukončení.
- Mute.
- Voice events.
- Capability detection.
- Usage reporting.
- Error reporting.

Nevynucuj identické interní chování providerů, pokud se jejich API zásadně liší.

Použij společnou abstrakci pouze pro skutečně společné funkcionality.

### Shared business logic

Všichni provideři musí používat:

- Stejné instrukce recepční.
- Stejné nástroje.
- Stejnou rezervační službu.
- Stejné bezpečnostní kontroly.
- Stejné business rules.
- Stejné doménové události.

---

## 14. Voice Provider Router

Implementuj komponentu odpovědnou za výběr hlasového providera.

### Configuration

Administrátor může:

- Aktivovat nebo deaktivovat jednotlivé providery.
- Nastavit jejich pořadí.
- Vybrat preferovaného providera.
- Zapnout automatický fallback.
- Nastavit finanční limity.

### Selection rules

Při zahájení hovoru vyber prvního dostupného providera podle nastaveného pořadí.

Provider musí splňovat:

- Je aktivní.
- Má potřebnou konfiguraci.
- Je podporovaný klientem.
- Nepřekročil finanční limit.
- Nepřekročil provozní limit.
- Není dočasně označen jako nedostupný.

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

Toto je příklad pořadí, nikoliv pevně definované chování.

Výchozí preferovaný provider bude Economy.

### Provider failure

Při selhání inicializace automaticky vyzkoušej další dostupný provider.

Pokud selže již probíhající hovor, nabídni nový hovor prostřednictvím dostupného providera nebo online rezervaci.

Plynulá migrace aktivního hovoru mezi providery není součástí P0.

Změna nastavení providera se projeví u nových hovorů.

---

## 15. Voice Budget Controller

Implementuj deterministickou komponentu odpovědnou za kontrolu nákladů.

Nepoužívej LLM.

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

Hodnoty musí být konfigurovatelné.

### Budget accounting

Před zahájením placeného hovoru:

1. Ověř dostupný rozpočet.
2. V databázové transakci rezervuj konzervativní odhad nákladů.
3. Zohledni ostatní aktivní hovory.
4. Povolit session pouze při dostatečném rozpočtu.

Po dokončení hovoru:

1. Získej dostupná usage data.
2. Vypočítej odhad skutečných nákladů.
3. Ulož usage.
4. Uvolni rezervovanou část rozpočtu.
5. Aktualizuj dostupnost providera.

Zpracuj také nedokončené a expirované sessions.

### Usage data

Eviduj podle možností jednotlivých providerů:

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

Nedostupné usage hodnoty nesmí být prezentovány jako skutečná nulová spotřeba.

### Pricing

Ceník modelů musí být konfigurovatelný odděleně od business logiky.

Používej integer nebo decimal reprezentaci finančních částek.

Nepoužívej nepřesné floating-point operace pro finanční účetnictví.

### Important limitations

Aplikační rozpočet představuje ochranný mechanismus založený na dostupných usage datech a konzervativních odhadech.

Nesmí být prezentován jako absolutní garance nulového překročení externí fakturace.

Ověř aktuální možnosti rozpočtových limitů jednotlivých API providerů. Nespoléhej na to, že jejich projektové rozpočty automaticky zastavují účtování.

Pokud nelze serverově kontrolovat nebo ukončit placenou realtime session, nepovažuj klientský časovač za dostatečné vynucení finančního limitu.

Použij serverově kontrolovatelnou variantu integrace nebo provider deaktivuj, dokud není bezpečně nakonfigurován.

---

## 16. Reservation service

Reservation Service je společný vstupní bod všech rezervačních kanálů.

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

Vytvoření nebo úprava rezervace musí být atomická operace.

Souběžné rezervace nesmí způsobit překročení výrobní kapacity.

Použij databázové transakce a odpovídající locking nebo jiný prokazatelně bezpečný mechanismus.

Cena produktu se ukládá také do reservation item jako snapshot.

Pozdější změna ceny produktu nesmí změnit cenu existující rezervace.

Používej idempotency keys pro ochranu před duplicitním vytvořením rezervace.

---

## 17. Production Planner

Implementuj autonomní deterministický event-driven worker.

Nepoužívej LLM.

### Responsibilities

- Přepočítat množství rezervovaného pečiva.
- Vypočítat rezervu pro běžný prodej.
- Zohlednit výrobní kapacitu.
- Aktualizovat výrobní plán.
- Reagovat na relevantní doménové události.
- Provést denní přepočet o půlnoci.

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

Rezervované množství má přednost před rezervou pro běžný prodej.

Výrobní plán nesmí bez upozornění překročit nastavenou kapacitu.

Pokud kapacita nestačí na rezervované množství a vypočtenou rezervu:

- Zachovej potvrzené rezervace.
- Sniž rezervu pro běžný prodej.
- Zobraz upozornění na omezenou kapacitu.

Pokud administrátor sníží kapacitu pod množství již potvrzených rezervací, změnu odmítni nebo vyžádej explicitní vyřešení konfliktu.

### Recalculation rules

Přepočet musí vycházet z aktuálních databázových dat.

Nepoužívej pouze inkrementální přičítání nebo odečítání hodnot z event payloadu.

Opakované zpracování stejné události nesmí změnit správný výsledek.

Při přesunu rezervace na jiné datum přepočítej původní i nové datum.

Vyzvednutí rezervace nesmí zpětně snížit množství pečiva, které již bylo nutné vyrobit.

---

## 18. Production cutoff

Každá pekárna má konfigurovatelnou uzávěrku rezervací.

Výchozí nastavení:

```text
Timezone: Europe/Prague
Reservation cutoff: 00:00 on pickup day
```

Před uzávěrkou mohou nové rezervace navyšovat plánovanou výrobu.

Po uzávěrce:

- Výrobní plán se automaticky nenavyšuje.
- Nové rezervace na uzavřený výrobní den jsou odmítnuty.
- Zákazníkovi je nabídnut nejbližší dostupný den.

Prodej ze skutečných skladových zásob po uzávěrce není součástí P0.

Tím se vyhneme implementaci skladového hospodářství.

Administrátor může provést explicitní ruční korekci výrobního plánu.

Ruční korekce musí být oddělena od automaticky vypočítané hodnoty, aby ji další automatický přepočet nechtěně nepřepsal.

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

Používej pouze události, které mají konkrétního konzumenta nebo jsou nezbytné pro provozní evidenci.

Nepublikuj události pro každý audio fragment nebo každý UI state.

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

Použij jednoduchý Transactional Outbox Pattern.

Rezervace a odpovídající outbox event musí být uloženy v jedné databázové transakci.

Po úspěšném commitu odešli událost do Inngest.

Pokud publikování selže, musí existovat mechanismus pro opakované odeslání nezpracovaných outbox událostí.

### Requirements

- At-least-once delivery.
- Idempotent consumers.
- Retry mechanism.
- Structured error logging.
- Correlation IDs.
- Protection against stale writes.
- Minimal event payloads.

Neposílej osobní údaje zákazníků do event payloadů, pokud nejsou nezbytné.

Při souběžných přepočtech stejného výrobního dne zajisti, aby starší výpočet nepřepsal novější stav.

Nepředpokládej exactly-once delivery.

---

## 20. Scheduled jobs

Implementuj denní plánovanou úlohu.

```text
Every day at 00:00
Timezone: Europe/Prague
```

Úloha publikuje událost:

```text
day.started
```

Production Planner následně:

- Přepočítá aktuální výrobní den.
- Zohlední potvrzené rezervace.
- Zohlední aktuální nastavení produktů.
- Aktualizuje výrobní plán.
- Zajistí uzavření rezervací podle nastavených pravidel.

Časové pásmo musí správně fungovat i při změně letního a zimního času.

Přidej také jednoduchý mechanismus obnovy nezpracovaných outbox událostí.

Nevytvářej trvale běžící proces, pokud jej nahrazují serverless event handlers.

---

## 21. Administration

Administrace bude chráněna samostatnou autentizací.

### Authentication

- Supabase Auth.
- Email and password.
- No public admin registration.
- Server-side authorization.
- Secure session management.
- Logout.

Vytvoř demo administrátorský účet prostřednictvím bezpečného seed/setup mechanismu.

Nepoužívej pevně zakódované produkční přihlašovací údaje.

### Navigation

Administrace bude mít pouze následující hlavní sekce:

```text
Dashboard
Výrobní plán
Rezervace
Produkty
Nastavení
```

### Dashboard

Zobraz pouze praktické informace:

- Dnešní počet rezervací.
- Dnešní množství plánovaného pečiva.
- Nejbližší rezervace.
- Stručný přehled výrobního plánu.
- Stav AI recepční.
- Aktuální čerpání AI rozpočtu.

Žádné nadbytečné grafy.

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

Výrobní plán musí být aktualizován v reálném čase.

Přidej jednoduchý tiskový layout prostřednictvím browser print CSS.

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

Zdroj rezervace zobraz jednoduchým badge.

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

Existující rezervace musí zůstat čitelné i po archivaci produktu.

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

API klíče se nesmí zobrazovat v administraci.

---

## 22. Database

Použij PostgreSQL prostřednictvím Supabase.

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

Přizpůsob finální databázový model skutečným potřebám.

Nevytvářej tabulky, které nemají využití.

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

Supabase service role key musí být dostupný pouze na serveru.

Ochrana dema nesmí být obejitelná přímým voláním Supabase API.

Pokud používáš klientské Supabase Realtime subscriptions, omez je prostřednictvím autentizace a RLS pouze na oprávněné administrační uživatele.

---

## 23. Realtime updates

Použij Supabase Realtime pro aktualizaci administrace.

Po vytvoření rezervace prostřednictvím libovolného kanálu se musí bez obnovení stránky aktualizovat:

- Seznam rezervací.
- Výrobní plán po dokončení přepočtu.
- Relevantní dashboard hodnoty.

Při výpadku realtime spojení musí aplikace zůstat použitelná.

Po obnovení spojení načti aktuální stav ze serveru.

Realtime komunikace není zdrojem pravdy.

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

Neukládej audio nahrávky hovorů.

Neukládej kompletní přepisy hovorů, pokud nejsou nezbytné pro P0.

Ukládej pouze potřebná rezervační a provozní data.

Neodesílej nepotřebné osobní údaje externím AI providerům.

Nepoužívej skutečná zákaznická data při testování bezplatných AI služeb.

---

## 25. Environment variables

Vytvoř kompletní `.env.example`.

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

Finální seznam uprav podle skutečně použité implementace.

Validuj environment variables.

Chybějící klíč volitelného hlasového providera nesmí způsobit nefunkčnost celé aplikace.

Provider musí být označen jako nedostupný.

Nikdy necommituj `.env.local` ani skutečné přístupové údaje.

---

## 26. Testing

Testování musí být zaměřeno na skutečná rizika projektu.

Nevytvářej testy pouze kvůli dosažení umělého coverage targetu.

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

Používej mockované providery v automatizovaných testech.

Automatizované testy nesmí nekontrolovaně spotřebovávat placené AI API.

Mock provider je určen pouze pro testování a nesmí být prezentován jako skutečně funkční hlasová integrace.

Proveď samostatný omezený manuální smoke test všech tří reálných providerů.

Ověř českou konverzaci, tool calling, vytvoření rezervace, ukončení session a dostupná usage data.

Pokud nejsou dostupné API klíče, označ příslušný test jako neprovedený a zdokumentuj blocker.

---

## 27. Documentation

Vytvoř následující dokumentaci v kořenovém adresáři.

Dokumentace musí odpovídat skutečně implementovanému stavu.

Nevytvářej dokumentaci popisující neexistující funkcionality jako dokončené.

### README.md

Hlavní vstupní bod projektu.

Musí obsahovat:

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

README musí být stručné, praktické a umožnit jinému vývojáři projekt spustit.

### architecture.md

Musí obsahovat:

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

Používej Mermaid diagramy tam, kde skutečně zlepšují pochopení systému.

Vysvětli především, proč byla konkrétní rozhodnutí učiněna.

Zdokumentuj, proč projekt používá modulární monolit místo mikroservis.

Zdokumentuj, proč Production Planner a Budget Controller nepoužívají LLM.

### agents.md

Musí obsahovat:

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

Jednoznačně rozlišuj:

- LLM-powered autonomous agent.
- Deterministic event-driven worker.
- Deterministic budget controller.

Nevydávej běžné deterministické funkce za AI agenty.

### TODO.md

Rozděl na:

```text
P0 – Current implementation
P1 – Future improvements
P2 – Future expansion
```

P0 aktualizuj během implementace.

Za dokončené označuj pouze skutečně implementované a ověřené položky.

P1 a P2 pouze zdokumentuj.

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

Pracuj autonomně.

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

Pokud některý krok vyžaduje externí přístup, API klíč nebo uživatelskou autorizaci, pokračuj ve všech ostatních nezávislých úkolech.

Nevymýšlej přístupové údaje.

Nevytvářej placené služby ani nezvyšuj finanční limity bez explicitního souhlasu.

Nevydávej lokální implementaci za úspěšně nasazenou aplikaci.

---

## 32. Definition of Done

Projekt je dokončen pouze tehdy, pokud:

- Celá platforma je chráněna demo heslem.
- Administrace má vlastní autentizaci.
- Zákazník může vytvořit online rezervaci.
- Zaměstnanec může vytvořit ruční rezervaci.
- Zákazník může vytvořit rezervaci prostřednictvím hlasového AI asistenta.
- Všechny tři hlasové providery jsou implementované.
- Nakonfigurované providery jsou reálně otestované.
- Provider lze změnit bez nového deploymentu.
- Automatický fallback funguje.
- Finanční limity fungují v rozsahu technických možností providerů.
- Rezervace automaticky aktualizují výrobní plán.
- Pevná a procentuální rezerva fungují.
- Minimální rezerva funguje.
- Výrobní kapacita je respektována.
- Uzávěrka rezervací funguje.
- Půlnoční přepočet je nakonfigurován a otestován.
- Administrace se aktualizuje v reálném čase.
- Opakované zpracování události nevytváří nekonzistentní data.
- Souběžné rezervace nepřekračují výrobní kapacitu.
- Neoprávněný uživatel nemůže používat AI API.
- Aplikace funguje na mobilu i desktopu.
- Automatizované testy procházejí.
- Type checking prochází.
- Production build prochází.
- Dokumentace odpovídá implementaci.
- Aplikace je nasazena a dostupná hodnotitelům.

Nesplněné podmínky musí být explicitně uvedeny v závěrečném reportu.

---

## 33. Final delivery

Po dokončení vrať stručný report obsahující:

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

Přihlašovací údaje předej bezpečně uživateli, nikoliv prostřednictvím veřejného Git repozitáře.

Přidej stručné vysvětlení nejdůležitějších architektonických rozhodnutí.

Nevytvářej dlouhý marketingový text.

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
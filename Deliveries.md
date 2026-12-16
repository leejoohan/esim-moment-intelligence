# eSIM Product & Order Management — Deliverables

**Assignment:** [documents/README.md](documents/README.md) · **Provider API:** [documents/provider-api.md](documents/provider-api.md) · **Implementation:** [README.md](README.md)

This document responds to each of the six items under **Deliverables** in the assignment. It also provides a practical demonstration sequence for catalogue management, pricing, order fulfilment, refunds, profit and reporting.

The system is a local demo for Website, Shopee MY and Lazada MY. All three application services are implemented in **TypeScript 5.9.3**, with strict type checking enabled. Next.js uses `.tsx` for React pages and components, and `.ts` for configuration and typed modules. The backend API, business rules, Prisma seed scripts, database readiness checks, smoke script and automated tests are written in `.ts`. The supplied 570-product catalogue is used in full. Provider issuance, marketplace orders, marketplace finance, price pushes and payments are simulated; no production credentials are required.

## 1. Why these frameworks, database and libraries?

### Architecture

```mermaid
flowchart LR
    A[Admin portal<br/>Next.js + TypeScript :3001] --> B[Node.js + TypeScript<br/>REST API :4000]
    C[Client e-store<br/>Next.js + TypeScript :3000] --> B
    B --> D[Prisma ORM]
    D --> E[(MySQL 8)]
    B --> F[Provider adapter<br/>Catalogue and eSIM issuance mock]
    B --> G[Shopee MY adapter<br/>Orders, finance and prices mock]
    B --> H[Lazada MY adapter<br/>Orders, finance and prices mock]
    F -. Signed asynchronous callback .-> B
```

| Component | Selection | Reason |
|---|---|---|
| Admin and client | Next.js 15 / React 19 / TypeScript 5.9.3 | Separate customer and administrator experiences; reusable UI components, routing and server deployment; each application can evolve independently. |
| Backend | Node.js 22 (Docker), native HTTP, TypeScript 5.9.3 (NodeNext ESM) | A shared REST API for both portals, asynchronous provider callbacks and channel adapters, without unnecessary framework dependencies for the assignment. |
| Type safety | TypeScript strict mode | Explicit request/response models, typed React props and state, Prisma-generated model/client types, and compile-time checks across application code and tests. |
| ORM | Prisma 6 | Meets the mandatory ORM requirement; declarative relationships, typed generated data-access client, migrations and transaction support. |
| Database | MySQL 8 | Orders, unit fulfilment, channel variations and refunds are relational. Unique constraints, foreign keys, decimal money types and transactions protect consistency. |
| Testing | Node.js built-in `node:test` on compiled TypeScript tests | Fast, low-dependency automated tests for grouping, pricing, operations and API contracts. |
| Deployment | Docker Compose | Reproducible local services with persistent database volume, health checks, automatic migration and seeding. |
| QR rendering | `qrcode.react` | Renders the stored LPA activation string as a scannable QR on authorized demo detail views. |

**Code structure (application root):**

```text
app/
├── admin/                        Admin Next.js + TypeScript portal
│   ├── app/                      App Router (.tsx), global styles
│   │   ├── layout.tsx
│   │   ├── page.tsx
│   │   └── [...slug]/page.tsx
│   ├── components/               Typed React components and API models
│   │   ├── Admin.tsx
│   │   ├── Catalogue.tsx
│   │   ├── Dashboard.tsx
│   │   ├── Operations.tsx
│   │   ├── ui.tsx
│   │   ├── icons.ts
│   │   ├── types.ts
│   │   └── operations-types.ts
│   ├── next.config.ts
│   ├── next-env.d.ts
│   ├── tsconfig.json
│   ├── package.json
│   └── Dockerfile
├── client/                       Client Next.js + TypeScript e-store
│   ├── app/                      App Router (.tsx), global styles
│   │   ├── layout.tsx
│   │   └── [[...slug]]/page.tsx
│   ├── components/
│   │   ├── Store.tsx
│   │   ├── Icon.tsx
│   │   └── types.ts
│   ├── next.config.ts
│   ├── next-env.d.ts
│   ├── tsconfig.json
│   ├── package.json
│   └── Dockerfile
├── backends/                     TypeScript REST API + Prisma ORM
│   ├── src/
│   │   ├── server.ts             Entry point, HTTP server and routes
│   │   ├── db.ts                 Prisma client
│   │   ├── catalogue.ts          Catalogue, pricing and listing API
│   │   ├── grouping.ts           Channel grouping and validation
│   │   ├── operations.ts         Orders, fulfilment and refunds
│   │   ├── operations-logic.ts   Order rules and mock provider logic
│   │   └── system.ts             Reporting and integrations
│   ├── prisma/
│   │   ├── schema.prisma
│   │   ├── migrations/           MySQL SQL migrations
│   │   ├── seed.ts
│   │   ├── seed-catalogue.ts
│   │   └── seed-orders.ts
│   ├── test/                     Automated *.test.ts tests
│   ├── scripts/
│   │   ├── wait-for-db.ts
│   │   ├── smoke.ts
│   │   ├── start.sh              Container startup orchestration
│   │   └── dev.sh                Development watch mode
│   ├── tsconfig.json
│   ├── package.json
│   ├── package-lock.json
│   └── Dockerfile
├── documents/                    Assignment and canonical provider catalogue
│   ├── README.md                 Original assignment
│   ├── provider-api.md           Provider API specification
│   ├── provider-products.json    Canonical source for backend catalogue and seed
│   └── provider-products.csv     Readable catalogue copy
├── compose.yaml                  MySQL and three application services
├── .env.example                  Local configuration template
├── .dockerignore                 Backend build-context exclusions
├── README.md                     Application setup and usage
├── Deliveries.md                 Assignment deliverables and reviewer walkthrough
├── CONTRACT.md                   API contract
└── VERIFICATION.md               Test and build verification
```

The tree lists the principal source and configuration files; static assets, generated files and installed dependencies are omitted for clarity. `app/` is the self-contained application and submission root. The backend loads the canonical JSON from `documents/`; its Docker build uses the `app/` context and includes the catalogue at the same relative path. The separate mockup gallery outside `app/` is an optional visual reference, not a runtime dependency.

### TypeScript compilation and type safety

| Concern | Admin and client | Backend |
|---|---|---|
| Source | `.tsx` pages/components, `.ts` modules/config | `.ts` API, business logic, seeds, scripts and tests |
| Compiler configuration | `tsconfig.json`: strict, `allowJs: false`, `noEmit`, bundler module resolution | `tsconfig.json`: strict, `NodeNext` module/module resolution, ES2022, `noEmitOnError` |
| Type check | `npm run typecheck` runs Next.js route type generation and the TypeScript compiler | `npm run typecheck` runs TypeScript with no emit |
| Production build | `npm run build` compiles Next.js standalone output | `npm run build` compiles TypeScript to `dist/` |
| Runtime | Next.js standalone server | `npm start` executes the compiled server |

The application source is TypeScript, not handwritten JavaScript. Next.js emits JavaScript in `.next/` and the backend compiler emits JavaScript in `dist/` for execution by Node.js. The backend uses `.js` import specifiers in TypeScript where required by NodeNext ESM so those imports resolve correctly after compilation. CSS, JSON fixtures, Prisma schema, SQL migrations and Docker/shell configuration retain their appropriate formats. No runtime database schema changes are required for the TypeScript conversion.

See the [API contract](CONTRACT.md). The [implementation review gallery](../mockups/implementation-review/index.html) is available when the enclosing project workspace is included.

## 2. Database structure and design reasoning

### Entity relationship diagram

```mermaid
erDiagram
    ProviderProduct ||--o{ Variation : maps_to
    Listing ||--o{ Variation : contains
    Order ||--o{ EsimUnit : contains
    ProviderProduct ||--o{ EsimUnit : purchased_as
    Variation o|--o{ EsimUnit : ordered_from
    EsimUnit ||--o| Refund : has
    Order ||--o{ Refund : contains
    Order o|--o{ WebhookEvent : audited_by
    Settings {
        string id PK
        decimal fxRate
        decimal markup
    }
    ProviderProduct {
        string id PK
        string code UK
        string countryCode
        string type
        string allowance
        int days
        decimal costUsd
    }
    Listing {
        string id PK
        string groupKey UK
        string channel
        string countryCode
        string type
        string status
    }
    Variation {
        string id PK
        string listingId FK
        string productId FK
        string channel
        decimal priceMyr
        decimal overridePrice
        string syncStatus
    }
    Order {
        string id PK
        string externalId
        string channel
        decimal grossMyr
        decimal feesMyr
        string financeSource
        string status
    }
    EsimUnit {
        string id PK
        string orderId FK
        string productId FK
        string variationId FK
        int ordinal
        string idempotencyKey UK
        string providerOrderNo UK
        decimal priceMyr
        decimal costUsd
        decimal fxRate
        string status
        string activation
        string qrCode
        string deliveryStatus
    }
    Refund {
        string id PK
        string orderId FK
        string unitId FK
        decimal buyerRefundMyr
        decimal providerCreditUsd
        decimal providerCreditMyr
        decimal fxRate
        string status
    }
    WebhookEvent {
        string id PK
        string orderId FK
        string eventKey UK
        string source
        string type
        string status
        json payload
    }
```

### Key design decisions

| Entity | Purpose and reason |
|---|---|
| `ProviderProduct` | Canonical upstream SKU and USD cost; unique `code`. Separating upstream products from channel listings avoids duplicating the source catalogue. |
| `Listing` | Country/type-specific product group for one sales channel. Unique deterministic `groupKey` makes the same proposal reproducible on seed or sync. |
| `Variation` | A selectable Data × Days option mapped to exactly one provider SKU; unique `(channel, productId)` prevents duplicate sales mappings within a channel. A selling-price override and sync status belong to this channel-specific row. |
| `Settings` | Configurable USD/MYR FX and default markup. Applied to non-overridden variation prices. |
| `Order` | One incoming platform order, identified by unique `(channel, externalId)`. Gross revenue, fees and finance source are recorded separately. |
| `EsimUnit` | One actual eSIM purchase per paid quantity. Unique `(orderId, ordinal)` and `idempotencyKey`; price, USD cost and FX are snapshots. QR, provider reference, activation and delivery status belong to the individual unit. |
| `Refund` | Unique `unitId` ensures one current refund record per unit. Stores buyer refund in MYR and independent manual provider credit in USD/MYR, with activation state at request and status. |
| `WebhookEvent` | Unique event key, source, event type, reference, outcome and sanitized payload make duplicate handling and troubleshooting traceable. |

For example, a single 3-quantity checkout produces one `Order` with three separate `EsimUnit` rows. A refund against the third row changes only that eSIM; the other two remain unchanged. Historical order profit is not recalculated using today's product prices or FX.

**Evidence:** [Prisma schema](backends/prisma/schema.prisma) and [initial MySQL migration](backends/prisma/migrations/20261216090000_init/migration.sql).

## 3. Catalogue grouping, variations and marketplace limits

This is the main design priority of the assignment.

### 3.1 Grouping process

```mermaid
flowchart TD
    A[570 provider SKUs] --> B[Normalize country, type, data, days and cost]
    B --> C[Partition by country and plan type]
    C --> D[Website: one listing per partition]
    C --> E[Shopee: divide by allowance and duration bands]
    C --> F[Lazada: split groups only when over 60 SKUs]
    E --> G{SKUs <= 50 and max/min price <= 7x?}
    G -- No --> H[Split duration or allowance band]
    H --> G
    G -- Yes --> I[Build listing and Data x Days variations]
    F --> I
    D --> I
    I --> J[Check rectangular matrix, unique provider mapping and full coverage]
    J --> K[Persist stable listings and channel variations]
```

- **Website:** group by destination and plan type. There is no assignment-imposed variation cap or price ratio constraint.
- **Shopee:** separate ordinary 1/2/3GB daily allowances from special high/unlimited allowances. Use day bands (1–3, 4–12, 13–30 for ordinary allowances; 1–2, 3–20, 21–30 for special allowances). Split standard plans into 1–5GB and 10–50GB. Further split a whole duration or data band if the SKU count or price ratio fails. This maintains valid combinations and prevents a cheap short-duration variant from being grouped with an excessively expensive long-duration one.
- **Lazada:** use the same natural country/type partitions; split only where the 60-variation cap requires it. No 7× constraint applies.
- Both marketplace channels use at most two variation tiers: **Data allowance** and **Days**. A singleton tier may be displayed as a fixed value. Every group is a complete rectangle, with no missing combinations.
- The grouping uses exact default MYR price rounding and checks coverage per channel. It creates no duplicate or omitted provider SKU.

### 3.2 Verified grouping results

Generated from the real source catalogue using the current [grouping algorithm](backends/src/grouping.ts).

| Destination | Provider SKUs | Website listings | Shopee listings | Lazada listings |
|---|---:|---:|---:|---:|
| China | 102 | 2 | 8 | 2 |
| Thailand | 102 | 2 | 8 | 2 |
| Singapore | 102 | 2 | 8 | 2 |
| Vietnam | 102 | 2 | 8 | 2 |
| Hong Kong & Macau | 162 | 2 | 9 | 3 |
| **Total** | **570** | **10** | **41** | **11** |

| Channel | Total listings | Mapped variations | Largest listing | Allowed SKU cap | Largest price ratio* | Allowed ratio | Result |
|---|---:|---:|---:|---|---:|---|---|
| Website | 10 | 570 | 120 | No cap | 79.78× | No cap | Pass |
| Shopee MY | 41 | 570 | 27 | 50 | 6.59× | 7× | Pass |
| Lazada MY | 11 | 570 | 60 | 60 | 79.78× | No cap | Pass |
| **All channels** | **62** | **1,710** | — | — | — | — | **100% coverage** |

\* Ratios in this table are generated using the default pricing policy (USD × 4.00 × 1.50), before optional example price overrides. The seed also validates the effective stored prices including overrides. A change that violates a cap or price ratio is rejected, not automatically regrouped.

### 3.3 Worked example — China on Shopee

| Listing | Data tier | Days tier | SKUs | Price range (MYR) | Ratio |
|---|---|---|---:|---:|---:|
| Daily 1–3GB, 1–3 days | 1/2/3GB | 1, 2, 3 | 9 | 6.60–29.64 | 4.49× |
| Daily 1–3GB, 4–12 days | 1/2/3GB | 4, 5, 6, 7, 8, 9, 10, 12 | 24 | 17.28–113.88 | 6.59× |
| Daily 1–3GB, 15–30 days | 1/2/3GB | 15, 20, 25, 30 | 12 | 58.20–276.00 | 4.74× |
| Unlimited, 1–2 days | Unlimited | 1, 2 | 2 | 20.52–38.04 | 1.85× |
| Unlimited, 3–20 days | Unlimited | 3–10, 12, 15, 20 | 11 | 54.84–351.00 | 6.40× |
| Unlimited, 25–30 days | Unlimited | 25, 30 | 2 | 453.36–526.56 | 1.16× |
| Data plan 1–5GB, 3–30 days | 1/3/5GB | 3, 5, 7, 10, 15, 30 | 18 | 7.32–31.44 | 4.30× |
| Data plan 10–50GB, 3–30 days | 10/20/30/50GB | 3, 5, 7, 10, 15, 30 | 24 | 43.92–230.40 | 5.25× |
| **Total** | | | **102** | | |

Website and Lazada can each use just two China listings (60 daily variants + 42 total-data variants). Hong Kong & Macau is the Lazada edge case: its 120 daily options are split into days 1–15 and 16–30, each with 4 data allowances (1/2/3/100GB) × 15 days = 60 SKUs, plus a 42-SKU standard data listing.

### 3.4 Print every listing and variation

From the application root (`app/`), no database or live credentials are necessary for this standalone algorithm:

```sh
cd backends
npm run grouping
npm run grouping -- --json
```

The first command prints all **62 listings** including country, type, SKU count, minimum/maximum price and ratio. The second additionally prints data/day tiers and each mapped provider product code. To generate a clean machine-readable JSON file instead of mixed terminal output:

```sh
npm run build
node --input-type=module -e 'import {generateGroups} from "./dist/src/grouping.js"; console.log(JSON.stringify(generateGroups(), null, 2))' > grouping-report.json
```

For the seeded database in Docker, `GET /api/grouping` reports actual listing counts, coverage and validation; `GET /api/listings?channel=SHOPEE` (or `LAZADA`, `WEB`) returns groups, and `GET /api/listings/:id` returns mapped variations. The Admin **Channel listings → Grouping review** and **Listing builder** screens visualize these relationships.

**Important:** `Sync catalogue` currently reimports missing local fixture rows and validates coverage; it does not call the real provider or overwrite existing costs. `Regroup` validates the existing proposed listings non-destructively, preserving ids referenced by previous orders. Actual marketplace listing creation/publishing is simulated as local listing status; one sample Shopee listing is seeded as `DRAFT` for review.

## 4. How to start from a clean machine

### Requirements

- Docker Desktop (Mac/Windows) or Docker Engine with Compose v2 (Linux), running.
- Internet access for the first image build; no paid API credentials.
- Available local ports 3000, 3001, 4000 and 3307 (configurable).
- Node.js 20+ only if executing scripts directly on the host; the Docker images use Node.js 22.

### Startup flow

```mermaid
flowchart TD
    Z[Build images: TypeScript compilation and Prisma client generation] --> A[Docker Compose starts containers]
    A --> B[MySQL starts and initializes persistent volume]
    B --> C[Authenticated TCP query succeeds]
    C --> D[Run compiled database readiness check]
    D --> E[Prisma migrate deploy]
    E --> F[Run compiled catalogue and order seed]
    F --> G[Start compiled TypeScript REST API and worker]
    G --> H[Backend health endpoint succeeds]
    H --> I[Start Admin and Client apps]
```

1. Unpack the project or clone the submission repository, then enter `app/` (the application root).
2. Run:

```sh
# Run from the app/ directory.
cp .env.example .env          # First startup only; preserve it if already configured.
docker compose up --build -d
docker compose ps
docker compose logs -f backend
```

| Environment variable | Local demo default | Purpose |
|---|---|---|
| `MYSQL_DATABASE` | `esim` | Database name |
| `MYSQL_USER` | `esim` | Application DB user |
| `MYSQL_PASSWORD` | See `.env.example` | Local demo DB password |
| `MYSQL_ROOT_PASSWORD` | See `.env.example` | Local demo root password |
| `MYSQL_PORT` | `3307` | Host MySQL port |
| `BACKEND_PORT` | `4000` | Host backend port |
| `ADMIN_PORT` | `3001` | Host admin port |
| `CLIENT_PORT` | `3000` | Host storefront port |
| `PROVIDER_MOCK_SECRET` | See `.env.example` | Used to sign/verify simulated provider callbacks |

Compose constructs the backend `DATABASE_URL` using the internal service hostname `mysql:3306`. Choose URL-safe values for the local demo. All published ports bind to localhost; do not deploy these demonstration credentials publicly.

3. Verify:

| Service | URL |
|---|---|
| Client | http://localhost:3000 |
| Admin | http://localhost:3001 |
| Backend health | http://localhost:4000/api/health |

4. Inspect the migration state, seed again if necessary, or print listing output:

```sh
docker compose exec backend npx prisma migrate status
docker compose exec backend npm run seed
docker compose exec backend npm run grouping
```

The backend Docker image generates the Prisma client and compiles the TypeScript source at build time. Its startup script runs the compiled readiness check, applies the migration, executes the compiled seed for products/listings/sample orders, and starts the compiled API. Both Next.js Docker images compile TypeScript into standalone production builds. Seeding is idempotent for existing records. `docker compose down` stops the services without deleting MySQL data. Do not use `down -v` unless intentionally discarding the demo database.

**DB startup troubleshooting:** the initial startup encountered `P1001` while connecting to `mysql:3306`. The Compose probe was changed to verify TCP, the application user and target DB, and the backend now retries connection-readiness failures before migration. If startup fails, inspect `docker compose logs --tail=150 backend mysql` rather than deleting the volume.

## 5. How to run the tests and demonstrate requirements

### 5.1 TypeScript checks and automated tests

For local development verification, run these commands from `app/` with Node.js installed. Each service is independently buildable:

```sh
# Admin and client: install dependencies, generate route types, check and build.
(cd admin && npm install && npm run typecheck && npm run build)
(cd client && npm install && npm run typecheck && npm run build)

# Backend: install dependencies, generate Prisma types, check and build.
(cd backends && npm ci && npm run prisma:generate && npm run typecheck && npm run build)
```

The backend test runner compiles the TypeScript tests before executing them. Run from `app/` (Docker stack running):

```sh
docker compose exec backend npm test
```

Or from `app/backends/` with Node.js installed:

```sh
npm ci
npm run prisma:generate
npm run typecheck
npm test
```

The last locally rerun suite returned **26 total tests: 25 passed, 0 failed and 1 skipped** (the opt-in live MySQL lifecycle test). After the TypeScript conversion, both Next.js production builds, all three strict type checks, Prisma client generation/schema validation and Docker Compose configuration also passed. See [VERIFICATION.md](VERIFICATION.md) for scope and startup follow-up.

| Test file | Coverage |
|---|---|
| [`catalogue.test.ts`](backends/test/catalogue.test.ts) | Exactly 570 source SKUs; unique full coverage on every channel; grouping counts; rectangle completeness; SKU and 7× caps; China worked example; precise rounding; deterministic grouping. |
| [`operations-service.test.ts`](backends/test/operations-service.test.ts) | Service-level order intake, one unit per purchased quantity, identical order retries, ignores browser-supplied fees, rejects invalid provider signature before database access. |
| [`operations.test.ts`](backends/test/operations.test.ts) | Per-unit status, successful/failed purchase costs, buyer and provider refund separation, zero credit, profit, QR visibility and trusted callback signature/acceptance. |
| [`system.test.ts`](backends/test/system.test.ts) | Report reconciliation by channel/day/destination, Malaysia-time date filters, redaction, integration logging, router and frontend route registrations. |
| [`startup.test.ts`](backends/test/startup.test.ts) | Database readiness retries, fail-fast invalid credentials and bounded retry count. |
| [`operations-mysql.test.ts`](backends/test/operations-mysql.test.ts) | Optional real MySQL (demo) test: concurrent idempotent intake; distinct unit keys; provider failure/retry; duplicate callbacks; invalid signature; partial refund; explicit zero provider credit; late callback cannot expose refunded QR. |

For the optional DB test, use a dedicated seeded local demo database with no concurrent fulfilment worker processing that test's order (the test directly drives callback timing). From `app/`:

```sh
docker compose stop admin client backend
docker compose run --rm --no-deps -e RUN_DB_TESTS=1 backend npm test
docker compose up -d
```

This assumes MySQL remains started and the schema/catalogue have already been migrated and seeded. The test creates a uniquely named demo order and removes its own related rows afterwards.

For a live HTTP walkthrough with all services running, from `app/`:

```sh
docker compose exec backend npm run smoke
```

This creates an actual demo order/refund in the local database, checks catalogue constraints, exercises async fulfilment, repeats order intake and marketplace sync, and checks that refunded units lose QR access. It is not intended for production data. The optional live DB test and HTTP smoke script have not been executed from the restricted workspace; run them on the host for end-to-end acceptance.

### 5.2 Reviewer walkthrough — business requirements 1 and 2: catalogue and pricing

1. Open **Admin → Provider catalogue** and inspect the 570 products (360 day pass, 210 data plan), five destinations and USD costs.
2. Click **Sync catalogue** to revalidate/import missing fixture rows. The actual provider endpoint would be paginated `POST /eSIMApi/v2/products/list`; production reconciliation is a future integration task.
3. Open **Channel listings → Grouping review** to check Web 10, Shopee 41, Lazada 11, all fully mapped.
4. Open a listing to inspect its Data × Days matrix and select a variation.
5. In **Pricing**, inspect the default price (USD cost × FX × markup) and override one channel's variation. Try a Shopee override that would exceed the 7× ratio; it must be rejected. Website price changes are local, and marketplace price changes become `PENDING`.
6. Use the price-push action; the demo emits mock price push events and marks the pending updates synchronized. This is a manual mock dispatch, not a real marketplace API call. The production requirement to automatically push changes should be connected to a durable asynchronous outbox/worker.

Key endpoints: `GET /api/products`, `GET /api/grouping`, `GET /api/listings/:id`, `PATCH /api/variations/:id`, `PATCH /api/settings`, `POST /api/pricing/push`.

### 5.3 Reviewer walkthrough — business requirement 3: incoming orders and delivery

```mermaid
sequenceDiagram
    participant C as Website / marketplace
    participant B as Backend
    participant D as MySQL
    participant P as Provider (mock)
    C->>B: Paid demo order with external ID and quantity 3
    B->>D: Transaction: upsert/deduplicate order and create 3 eSIM units
    B-->>C: One order ID, three queued units
    loop Each eSIM unit
        B->>P: Simulated order/create with unique stable idempotency key
        P-->>B: Accept provider order reference
        B->>D: PROCESSING
        P-->>B: Signed eventType=1 callback (success/failure)
        B->>D: Deduplicate callback and update only matching unit
        alt Successful issuance
            B->>D: Store ICCID and LPA; ISSUED / DELIVERED
        else Failure
            B->>D: FAILED; retry uses the original idempotency key
        end
    end
    C->>B: Request order details
    B-->>C: Eligible unit QR / LPA from customer portal
```

- **Website:** open the storefront, select a plan, choose quantity 3, add to cart and complete simulated checkout. The backend creates one order and three independent eSIM units. Review the order in Admin and then open **My eSIMs** using the same buyer email.
- **Shopee/Lazada:** Admin **Integrations → Sync** imports deterministic mock marketplace orders (polling on demand). Repeating sync does not create another set of orders. A seeded failed provider unit demonstrates the Retry action in **eSIM fulfilment**.
- The worker processes durable queued/processing rows. Signatures, unique intake references, per-unit purchase keys, unique callback events and conditional updates protect against duplicate purchase/delivery. Provider cost is realized on issuance in this demo.
- Delivery is a customer-portal stub, not outbound email/SMS. Only eligible issued units expose their QR/LPA; the buyer listing suppresses QR credentials until the eligible detail is opened.

Key endpoints: `POST /api/orders`, `POST /api/integrations/SHOPEE/sync`, `POST /api/integrations/LAZADA/sync`, `POST /api/provider/webhook`, `POST /api/fulfilment/:id/retry`, `GET /api/store/orders/:id?email=...`.

### 5.4 Reviewer walkthrough — business requirement 4: refunds

```mermaid
flowchart TD
    A[Buyer request or marketplace refund callback] --> B[Refund record PENDING, linked to one eSIM unit]
    B --> C{Admin assessment}
    C -- Rejected --> D[REJECTED; unit unchanged]
    C -- Approved --> E[Record buyer MYR refund separately]
    E --> F[Block only refunded unit QR / delivery]
    F --> G[Request provider credit manually outside system]
    G --> H[Record USD provider credit, including zero]
    H --> I[COMPLETED; reconcile order profit]
```

The admin may also complete the buyer refund and provider reconciliation together. In either case, provider credit must be explicitly supplied to complete the refund (zero is valid). No provider refund API is called. Approval blocks the selected eSIM from being recommended/delivered further, including handling a late provider callback without exposing QR again; it does not remotely disable a previously installed profile.

| Scenario | Demonstration / expected state |
|---|---|
| Cancellation before activation | Seeded Shopee order `SHP-261216-8622`: inspect cancellation and full manual provider credit. |
| Refund after use | Seeded Lazada order `LZD-261216-4810`: inspect activation at request, buyer partial reimbursement and provider credit zero. |
| Partial refund of an order | Sign in as `mei.tan@example.com`; seeded website order `WEB-261216-1008` has 3 units, one refunded. Confirm the two other units remain issued. |
| Pending request | Review seeded Lazada order `LZD-261216-4812`, which includes a pending refund. Record buyer refund and provider credit separately in Admin **Refunds**. |

All channels use the same per-unit refund model. The website uses `POST /api/store/refunds` with buyer email; the simulated marketplace callback uses `POST /api/marketplaces/:channel/refunds` with the external order ref, unit ordinal, reason and optional buyer MYR amount. Admin uses `PATCH /api/refunds/:id` to approve/complete or reject. All financial transactions shown are mock records.

### 5.5 Reviewer walkthrough — business requirements 5 and 6: profit and reports

The profit measure is based on channel proceeds (gross MYR less channel fees) less realized provider costs plus signed refund adjustment:

```text
Profit (MYR) = Gross order amount - channel fees
             - sum(issued provider cost USD × recorded unit FX)
             - settled buyer refunds (MYR)
             + recorded provider credits (USD × refund FX)
```

| Financial input | Production source | Demo source |
|---|---|---|
| Website proceeds | Payment gateway settlement | Simulated checkout receipt |
| Shopee proceeds | Shopee escrow/settlement | Mock gross and settlement fees |
| Lazada proceeds | Lazada finance transactions | Mock gross and settlement fees |
| Provider cost | Provider purchase cost USD | Stored catalogue USD cost at order intake; realized when issued |
| Buyer refund | Channel refund settlement | Admin-recorded buyer amount in MYR |
| Provider credit | Manually confirmed upstream credit | Admin-recorded USD credit, separately converted to MYR |

Worked example (three Thailand 1GB/day, 7-day eSIMs: USD 3.90 each; FX 4.00, markup 1.50; website fee zero):

| Calculation | Before refund | After 1-unit full buyer refund and USD 2 provider credit |
|---|---:|---:|
| Gross sales | RM 70.20 | RM 70.20 |
| Provider costs (3 × USD 3.90 × 4.00) | RM 46.80 | RM 46.80 |
| Buyer refund | RM 0.00 | RM 23.40 |
| Provider credit | RM 0.00 | RM 8.00 |
| **Order profit** | **RM 23.40** | **RM 8.00** |

The admin **Order details** shows the individual calculation; **Reports** groups profit by order date (Malaysia time), sales channel and destination with reconciliation at the cent level. Profit by channel/destination is useful because different marketplace fees and provider costs make high gross sales an unreliable measure of profitability. The report also exposes fulfilment unit counts and refund adjustments so losses can be traced. `GET /api/dashboard` and `GET /api/reports` support date/channel filters and populate the live data-driven screens. Historic report dates follow the original order date, not the refund posting date; cash-flow reporting would need a settlement ledger.

## 6. Assumptions and what I would do next

### Assumptions made for the assignment

- Source data is the provided catalogue snapshot. All 570 products remain mapped, so no drop justification is needed. The proposed grouping is deterministic and non-destructive; existing orders retain their referenced SKU.
- The supplied marketplace tier, SKU and ratio rules are the assignment's rules, not a substitute for seller-category acceptance testing against real platforms.
- Default retail policy is a configurable multiplier of 1.50 and FX 4.00 MYR/USD. Actual price overrides are channel-specific. Marketplace updates are staged then pushed using an explicit demo action.
- Payment and provider/marketplace traffic are mock only. In production, paid orders must be confirmed and channel settlement details reconciled before treating revenue as earned. Mock provider charges only on successful issuance.
- Demo sign-in uses email without real identity verification. Admin APIs are local demo APIs, not externally safe authentication/authorization. QR detail privacy by buyer email is functional demonstration, not sufficient security.
- Provider refunds are manual. Blocking QR access does not terminate an already-installed eSIM or erase previously copied QR information.
- The initial MySQL readiness issue was corrected; the workspace lacks Docker socket permission. User browser screenshots show the local portal running, but full live acceptance tests have not been independently verified from the workspace.

### Next steps (prioritized)

| Priority | Improvement | Why |
|---|---|---|
| 1 | Integrate paginated provider catalogue polling, product updates and discontinued-product handling with sync run records | Preserve current listing/order associations while keeping actual availability and USD cost accurate. |
| 1 | Implement real provider purchase adapter with signed callbacks, reconciliation and durable retry/backoff | Correct auditable per-unit purchasing, including uncertain provider outcomes and duplicates. |
| 1 | Real payment confirmation, marketplace order polling/webhooks, finance and refund adapters | Replace demo data with trusted platform transactions and actual net proceeds; validate platform signatures. |
| 1 | Production authentication, RBAC, secret storage, rate limits and secure QR access | Protect buyer identities and activation credentials. |
| 2 | Durable price-push outbox and automatic dispatch, sandbox listing publication and SKU review tooling | Ensure price changes reach Shopee/Lazada reliably without breaking marketplace constraints. |
| 2 | Expand live database/API integration and concurrency tests; CI build/lint/test pipelines | Catch deployment and race regressions before release. Generate platform-complete frontend package locks in a network-enabled environment. |
| 2 | Settlement ledger, provider invoice reconciliation and currency/fee audit history | Improve accounting and profit over time, especially refunds posted after sale. |
| 3 | Production observability: scheduled polling, alerts, queue metrics and retry/dead-letter workflows | Make operational exceptions visible and recoverable. |

## Submission checklist

The code, source catalogue, migration, seed scripts, tests, original assignment and this walkthrough are present in the project. The application root [README.md](README.md) links to the setup guide and this document. A Git repository URL or a submission ZIP is not created by this documentation task; package the project for HR after the live acceptance steps are verified. Exclude `node_modules`, `.next`, local `.env`, Docker database volume data and other generated local caches; retain source, `package.json`, available lock files, Prisma migrations, `.env.example`, `documents/` (including the canonical catalogue JSON), `Deliveries.md` and tests. No real credentials or customer data should be included.

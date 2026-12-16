# eSIM commerce — local implementation

The application is written in TypeScript and split into three independently buildable services and a MySQL 8 database. The root of the application project is `app/`. It implements the selected **Admin A** / **Client E-store A** styles; the original mockup layouts and destination imagery under `../mockups/source/` are optional references, not runtime dependencies. See [Deliveries.md](Deliveries.md) for the assignment deliverables and reviewer walkthrough.

## Quick start (Docker Compose)

Prerequisites: Docker Desktop or Docker Engine with Compose v2, running; internet access to pull images and npm dependencies during the first build.

```sh
# Run from the app/ directory.
cp .env.example .env
docker compose up --build -d
docker compose logs -f backend
```

| Service | Address |
|---|---|
| Customer e-store | http://localhost:3000 |
| Admin portal | http://localhost:3001 |
| Backend API | http://localhost:4000/api |
| MySQL development port | 127.0.0.1:3307 |

The backend Docker image compiles TypeScript to JavaScript in `backends/dist/` before startup; both Next.js applications compile their TS/TSX sources during build. Backend startup waits for an authenticated MySQL TCP connection, executes **Prisma migrate deploy**, seeds the provider catalogue and demo records, and starts the API. The MySQL volume survives restarts. The defaults are local demonstration credentials, not production secrets. The Compose services are bound to localhost.

```sh
docker compose ps
docker compose exec backend npx prisma migrate status
docker compose exec backend npm run seed       # idempotent seed
docker compose exec backend npm run grouping   # grouping report
docker compose exec backend npm test
docker compose exec backend npm run smoke      # creates/changes demo orders
```

Stop: `docker compose down`. To deliberately reset all data in this local demo only, remove its database volume using `docker compose down -v`; this deletes all stored records.

## Architecture
```
Next.js admin (3001) ─┐
                      ├─ same-origin /api proxy ─ Node.js (4000) ─ Prisma ─ MySQL
Next.js e-store (3000)┘                              │
                                                    ├─ Mock provider purchase/callback
                                                    ├─ Mock Shopee MY adapter
                                                    └─ Mock Lazada MY adapter
```

Next.js and TypeScript are used for both portals, typed React components for reusable screens, a TypeScript Node.js HTTP API for a small dependency footprint, and Prisma + MySQL for relational integrity, migrations and transactional writes. APIs are JSON. See [CONTRACT.md](CONTRACT.md); actual route implementation is under `backends/src`. The source specifications are in [documents/README.md](documents/README.md) and [documents/provider-api.md](documents/provider-api.md). The backend reads [documents/provider-products.json](documents/provider-products.json) directly and the backend Docker build copies this file from the application root into the image, preserving the same relative path. No files outside `app/` are required to run the applications.

### Database model
- `ProviderProduct`: immutable upstream code, country/type, data allowance, duration, validity, USD cost.
- `Listing` → `Variation` → `ProviderProduct`: distinct groups for each channel; a unique channel/product mapping and channel-specific selling price/override.
- `Settings`: current FX and markup rules. Historical eSIM unit price, USD cost and FX are snapshots.
- `Order` → `EsimUnit`: one physical provider purchase per paid unit, with a persisted unique idempotency key; source channel and order reference are unique together.
- `Refund`: one record per unit with independent MYR buyer refund and USD provider credit, its recorded FX and unit activation state. Refunded units are excluded from QR delivery/display.
- `WebhookEvent`: unique event key, result, redacted/mock payload, order reference, supporting duplicate protection and operational traceability.

### Listing grouping strategy
The 570 catalogue products are grouped by country and plan type. The website has no SKU cap, so one group per destination and type. Lazada splits only groups that exceed 60 SKUs. Shopee separates finite data bands and day ranges and recursively splits groups if the count or maximum/minimum price ratio exceeds the platform limit. Each group is a complete rectangular variation matrix. The default retail price is USD cost × 4.00 MYR/USD × 1.50; override checks use the *effective* selling prices.

| Channel | Proposed groups | Catalogue coverage |
|---|---:|---:|
| Website | 10 | 570 |
| Shopee | 41 | 570 |
| Lazada | 11 | 570 |

Run the grouping command for the detailed output. Products are not dropped. Group count is a proposal; an actual marketplace may require additional metadata/rules.

### Order and refund flow
A demo website checkout or marketplace sync (polling by admin action) receives a paid order. The simulated marketplace refund callback is `POST /api/marketplaces/:channel/refunds` with `{externalId, ordinal, reason, buyerRefundMyr?}`; the website uses `POST /api/store/refunds` with buyer email. The backend creates exactly one unit per quantity, then runs the mocked provider purchase and asynchronous result flow. Order references and callbacks are de-duplicated. The stored per-unit QR/LPA is only exposed to an eligible, issued unit. The provider has no refund API: an admin can record the credit confirmed manually (including zero), separately from the buyer refund. Only the selected eSIM is blocked.

Net profit = source-channel proceeds (gross less channel/payment fees) − provider purchase costs converted at recorded FX − buyer refunds + provider credits converted at recorded FX. The admin reports by day/channel/destination to make channel profitability and refund impact visible. In the demo the settlement amounts and external events are simulated.

## Local development without Docker
Start a MySQL 8 database and create its schema/user. From `backends`:
```sh
npm install
export DATABASE_URL='mysql://esim:esim_dev_password@127.0.0.1:3307/esim'
npx prisma generate
npx prisma migrate deploy
npm run seed
npm run dev
```
In separate terminals, from `admin` run `npm install && npm run dev`; from `client`, run `npm install && npm run dev`. Each service supports `npm run typecheck`; `npm run build` compiles its TypeScript and validates types. Their default API target is `http://localhost:4000`; override `BACKEND_URL` when needed.

To change the schema during development, edit `backends/prisma/schema.prisma`, run `npx prisma migrate dev --name <change>`, regenerate the Prisma client, and update the tests.

## Seeded sample account

Use `mei.tan@example.com` on the client demo sign-in to see an order of three eSIMs with mixed activation/refund states. No password or payment details are needed.

## Demo assumptions and next steps
- Roamly and TripSignal are provisional brand names; payments and provider/marketplace traffic are mocked. Do not use this local demo for real payments or customers.
- The client email sign-in and admin surfaces are demo-only, **not production auth**. Before external exposure add session authentication, RBAC, secret management, ownership checks through authenticated identity, rate limits, validated marketplace signatures and secure QR delivery.
- Real Shopee/Lazada integrations require seller credentials, API onboarding, mock-to-real adapter replacement, reconciliation of settlement and cancellation/refund rules, and channel acceptance testing.
- Provider-side cancellation/refunds are manual; blocking QR display does not erase a QR already sent or disable an installed profile.
- The code and mockups are a take-home project scaffold; no live credentials are used.

## Verification
See [VERIFICATION.md](VERIFICATION.md) for implementation, visual comparison and regression results, and [implementation screenshots](../mockups/implementation-review/index.html) for offline visual review. The smoke script requires a running stack.

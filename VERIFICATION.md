# Implementation and verification

## Development passes

Six parallel implementation agents worked on the admin core, admin operations, storefront, Prisma/catalogue, order lifecycle, and backend/router/integrations. They coordinated against the API contract and provider specifications.

1. **Implementation:** shared layouts based on the selected Admin A and Client A source/mockups; linked React controls to API endpoints; defined Prisma schema, SQL migration, deterministic grouping, idempotent catalogue/order seeds, simulated marketplace/provider operations and reporting.
2. **Design and contract review:** compared implemented layout/CSS with reference PNGs, checked desktop and mobile structure, used explicit fixture responses to render actual React components offline with the original destination imagery, checked API shape/status names. Admin initial review included the dashboard, catalogue, listings, grouping review, listing builder, pricing, and nine operational/system routes. Client tested all eleven core page types with a fixture render and visually reviewed home, destinations, product and mobile core flows.
3. **Refinement and regression:** aligned spacing, colours, dropdown/table density, selection states, mobile sticky controls and mobile checkout/wallet; fixed backend data mapping, signed refund adjustment, deterministic currency rounding, transaction/deduplication safeguards and QR privacy. Rebuilt Next apps, reran backend tests, validated Prisma and Compose. The final images are in `../mockups/implementation-review`, using fixture data rather than the running API. Some admin operation snapshots precede a proposed minor density tweak (not applied); sample record numbers, statuses, copy and totals naturally differ from illustrative reference mockups. The workflow functionality is not inferred from screenshots; see tests below.

## Verified checks

| Check | Result |
| --- | --- |
| Next.js admin production build (15.5.29, React 19.1.0), final third build | Passed |
| Next.js client production build (15.5.29, React 19.1.0), final refinements | Passed |
| Backend `npm test` | 22 passed, 0 failed, 1 skipped (optional live MySQL lifecycle test) |
| Prisma 6.19.3 client generation and schema validation | Passed |
| Prisma SQL migration generation (initial MySQL schema) | Passed |
| Grouping CLI | 570 source products; Web 10, Shopee 41, Lazada 11 listings; 570 unique mappings per channel, 1,710 variations overall |
| Seed pricing overrides manually validated against group constraints | Passed |
| Backend route contract registration, including encoded Hong Kong & Macau and buyer refund request | Passed |
| Docker Compose configuration (`docker compose config --quiet`) | Passed |
| Real MySQL migrations, seed, HTTP lifecycle, Docker image startup | Not run: Docker daemon not running, sandbox denies local port binding |

Backend coverage includes catalogue completeness, rectangular variations, marketplace caps and ratios, exact price rounding, idempotent quantity expansion, signed callbacks, order status derivation, refund/reconciled profit and QR privacy, destination/channel/day report totals, mock integration logging and router contract. The smoke script `backends/scripts/smoke.mjs` is for follow-up verification against an operational local stack; it creates demo orders/refunds. It was syntax-checked, not executed against a live stack.

The backend has a package lock. The two frontends pin direct dependencies; the Mac-only temporary lock generated offline was removed to avoid omitting Linux optional SWC binaries during a Docker build. The Dockerfiles install the appropriate platform dependencies from the registry when no lock exists. First build requires Internet access.

## Run on a machine with Docker running

```sh
# Run from app/ (application root).
cp .env.example .env
docker compose up --build -d
docker compose ps
docker compose exec backend npx prisma migrate status
docker compose exec backend npm test
node backends/scripts/smoke.mjs
```

Live browser interaction, actual MySQL migration application, payment/provider APIs and external marketplace credentials are not asserted to have been verified. All integrations are local mocks and the demo access controls are not production security.

## Docker startup follow-up

The user reported Prisma P1001 (`mysql:3306`) on the initial Docker startup. The MySQL health probe now requires authenticated TCP and the target database, avoiding the temporary socket-only initialization server; the backend startup script additionally retries transient database connection errors before deploying migrations. Backend tests: 25 passed, 1 live MySQL test skipped; Compose config and startup script syntax passed. Live restart could not be verified from the workspace because access to the Docker socket is denied.

## Application-root relocation

The source catalogue is now `documents/provider-products.json` relative to `app/`. The backend Docker build uses the application root context and copies the catalogue beside the backend directory, matching the local path. The backend test suite passed again (25 passed, 1 optional DB test skipped), grouping returned 570 products and 62 listings (10 Website, 41 Shopee, 11 Lazada), the relocated source-only layout worked without `backends/data`, and Compose configuration validated. Docker build/start remained unverified from the workspace because Docker socket access was denied.

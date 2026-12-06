# Flowshopper — Web

## 1. Presentation

This folder holds the Web team's part of Flowshopper, Tom Nook's online grocery store:

- **The store** (`src-web/src`): a React site where villagers sign in, state their preferences and consents, search the catalog, get suggestions with a reason, fill their cart and see or erase their data. It works on computer and smartphone.
- **The back-office** (`src-web/src/backoffice`, under `/staff`): staff sign-in with roles, and four views (sales and stock, villager data, data flow, recommendations and usage).
- **The web backend** (`src-web/Backend`): a FastAPI server holding accounts, preferences, consents, orders and the actions recorded for the recommendation system.
- **The tests** (`test/web`): Vitest unit tests, and Playwright end-to-end and accessibility tests.

In the integrated product, the browser only talks to the web backend (under `/api`), and the web backend talks to the AI team's recommendation service (`src-ai`). The site also has a **mock mode** that runs entirely in the browser from the provided CSV files, so it can be developed and tested without any server. The interface between the teams is described in [CONTRACT.md](../CONTRACT.md).

## 2. Prerequisites

| Tool | Version | Used for |
|---|---|---|
| Git | any recent | cloning the repository |
| Node.js | 20.11 or later (the CI uses 22) | the store, the back-office and the tests |
| npm | comes with Node.js | installing the store's dependencies |
| Python | 3.14 for the web backend (it relies on Python 3.14's lazily evaluated annotations); 3.12 or later for the recommendation service | the web backend and the recommendation service |
| Chromium | installed by Playwright | end-to-end tests only |

Minimum machine: any computer that runs a recent browser, 2 CPU cores and 4 GB of RAM. The store builds and runs in mock mode with about 200 MB of disk for `node_modules`.

## 3. Installation

From a fresh clone:

```bash
git clone https://github.com/EpitechBachelorPromo2028/B-SPE-313-REN-3-1-flowshopper-1.git
cd B-SPE-313-REN-3-1-flowshopper-1/src-web
cp .env.example .env
npm install
npm run mock:data
```

`npm run mock:data` reads the provided CSV files in `../assets` and writes the mock catalog, villagers and purchase histories to `public/mock/` (not committed). `npm run dev` and `npm run build` also run it when the data is missing or out of date.

For the web backend:

```bash
cd src-web/Backend
python3.14 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
```

The backend reads one JSON file per villager in `src-web/Backend/Data/Users/` and one per order in `src-web/Backend/Data/Orders/`. They are generated from the CSV files by `test/web/utils/ConvertUsers.py` and `test/web/utils/ConvertOrders.py`, run from the repository root. It reads the catalog from `src-web/Backend/Data/Catalog.csv`, a copy of the provided catalog file.

For the recommendation service (AI team, details in `src-ai/README.md`):

```bash
cd src-ai
pip install -r requirements.txt
```

It reads the provided CSV files from `flowshopper_resources/` at the repository root (`flowshopper_catalog.csv`, `flowshopper_orders.csv`, `flowshopper_users.csv`) and trains its models when it starts.

## 4. Configuration

The store reads `src-web/.env` (copied from [`.env.example`](.env.example)). The backend reads its environment variables when it starts. No secret is committed: only test values appear here.

| Variable | Part | Role | Example |
|---|---|---|---|
| `VITE_API_MODE` | store | `mock` (in-browser mock from the CSV files) or `http` (web backend) | `mock` |
| `VITE_API_URL` | store | Web backend address in `http` mode; empty to go through the dev proxy or NGINX on the same origin | (empty) |
| `API_PROXY` | store (dev and preview servers) | Where `/api/...` requests are forwarded | `http://localhost:8000` |
| `VITE_CATALOG_FILE` | store | Catalog file used while the backend has no `/v1/articles` route; `none` to turn it off | `/mock/catalog.json` |
| `VITE_RECO_TIMEOUT_MS` | store | Time after which a suggestion row is dropped | `500` |
| `VITE_RERANK_TIMEOUT_MS` | store | Time after which search keeps its own order | `200` |
| `VITE_EVENT_BATCH_SIZE` | store | Events per batch | `20` |
| `VITE_EVENT_FLUSH_MS` | store | Time between two batches | `10000` |
| `VITE_MOCK_RECO_DELAY_MS` | store (mock) | Delay added to mock suggestions, to test the timeouts | `0` |
| `VITE_MOCK_RECO_DOWN` | store (mock) | Simulates a recommendation service that is down | `false` |
| `WEB_PORT` | store | Dev server port | `5173` |
| `MOCK_DATA_DIR` | store | Folder holding the provided CSV files (searched two folders deep) | `../assets` |
| `PW_CHROMIUM_PATH` | tests | Chromium to use instead of the one installed by Playwright | `/usr/bin/chromium` |
| `ROOT_PATH` | backend | Path prefix the backend is served under | `/api` |
| `RECO_DOCKER` | backend | Address of the recommendation service | `localhost:8001` |
| `RECO_TIMEOUT` | backend | Time limit of each call to the recommendation service, in seconds | `0.5` |
| `RECO_LIMIT` | backend | Number of products asked for each suggestion list | `10` |
| `STRIPE_KEY` | backend | Stripe test secret key (`sk_test_...`), never committed | `sk_test_...` |
| `STRIPE_WEBHOOK` | backend | Stripe webhook signing secret (`whsec_...`), never committed | `whsec_...` |
| `RECO_API_PORT` | recommendation service | Port of the recommendation service | `8001` |
| `JWT_SECRET` | backend | Key that signs the sign-in tokens. **Must be set**: without it the backend uses a default key | `change-me-locally` |
| `JWT_EXPIRE` | backend | Token lifetime, in minutes | `60` |

## 5. Launch

| Part | Command | URL or port |
|---|---|---|
| Store, mock mode | `cd src-web && npm run dev` | http://localhost:5173 |
| Back-office, mock mode | same server as the store | http://localhost:5173/staff |
| Recommendation service (AI team) | `cd src-ai && pip install -r requirements.txt && RECO_API_PORT=8001 python3 serve.py` (ready after about 20 s: `GET /health`) | http://localhost:8001 |
| Web backend | `cd src-web/Backend && ROOT_PATH=/api JWT_SECRET=change-me-locally RECO_DOCKER=localhost:8001 python -m uvicorn Common:API --port 8000` | http://localhost:8000/api |
| Store with the web backend | `cd src-web && VITE_API_MODE=http npm run dev` (with the backend and the recommendation service running) | http://localhost:5173 |
| Mock of the AI team | `RECO_MOCK_PORT=8001 python3 reco-service/mock/mock_server.py` | http://localhost:8001 |
| Traffic simulator | not built yet | — |
| Webhook forwarding (payment) | not set up yet: online payment is not built | — |

In mock mode, test villagers are `V-0042` (42 orders), `V-0026` (avoids gluten and nuts), `V-0014` (vegan) and `V-0035` (1 order); "Create a new account" makes a villager with no history. Test staff accounts are `nook` (manager), `timmy` (stock), `isabelle` (support) and `blathers` (analyst). To see the store without the recommendation service, run `localStorage.setItem("fs.mock.recoDown", "true")` in the browser console and reload.

In `http` mode, the dev server forwards every `/api/...` request to `API_PROXY`, so the browser only talks to one origin, as with NGINX. The web backend calls the recommendation service at `RECO_DOCKER`. If the recommendation service is down, the store keeps working without suggestions.

## 6. Tests

```bash
cd src-web
npm run typecheck
npm test
npm run test:coverage
npx playwright install chromium
npm run test:e2e
```

`npm run test:e2e` builds the site in mock mode, serves it on port 4173 and runs every journey on a desktop and a phone-sized screen, with axe accessibility checks. Details are in [TESTING.md](../docs/TESTING.md).

## 7. Documentation

| Document | What it covers |
|---|---|
| [CONTRACT.md](../CONTRACT.md) | Interface between the Web and AI teams, with its change history |
| [DECISIONS.md](../DECISIONS.md) | Decisions and disagreements between the two teams |
| [ARCHITECTURE.md](../docs/ARCHITECTURE.md) | Components, data flows, data model, technical choices, performance |
| [ACCESSIBILITY.md](../docs/ACCESSIBILITY.md) | Conventions followed, checks, screen reader tests, known limits |
| [PRIVACY.md](../docs/PRIVACY.md) | Data register, consents, pseudonymization, villagers' rights |
| [INSTRUMENTATION.md](../docs/INSTRUMENTATION.md) | Events, collection, back-office indicators, decisions from the data |
| [TESTING.md](../docs/TESTING.md) | Test strategy, coverage, continuous integration, manual checks |
| PAYMENT.md | Not written yet: online payment is not built |
| SIMULATOR.md | Not written yet: the traffic simulator is not built |

## 8. Team

| Member | Team | Main parts |
|---|---|---|
| André Gendrop Vargas | Web | Store and back-office (frontend), mock mode, frontend tests and CI, connection to the web backend |
| Ascellayn | Web | Web backend (FastAPI), backend routes of the contract, data conversion scripts, reviews |
| Julia El Amrani/Christophe Rajaonarivony | AI | Recommendation service |

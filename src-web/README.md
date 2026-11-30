# Flowshopper web (storefront)

React + TypeScript + Vite. The storefront runs on its own with a mock built from the provided CSV files, or against the web backend.

## Run it

```bash
cd src-web
cp .env.example .env
npm install
npm run dev
```

Open http://localhost:5173. `npm run dev` builds the mock data from `../flowshopper_resources` the first time (`public/mock/`, not committed). Run `npm run mock:data` to rebuild it, then restart the dev server.

Example villagers in mock mode: `V-0042` (42 orders), `V-0026` (avoids gluten and nuts), `V-0014` (vegan), `V-0035` (1 order). "Create a new account" makes a `V-N0001`-style villager with no history.

To see the store without the recommendation service, run `localStorage.setItem("fs.mock.recoDown", "true")` in the browser console and reload (or set `VITE_MOCK_RECO_DOWN=true`).

## Configuration

| Variable | Role | Example |
|---|---|---|
| `VITE_API_MODE` | `mock` (in-browser mock from the CSV files) or `http` (web backend) | `mock` |
| `VITE_API_URL` | Web backend URL, used in `http` mode | `http://localhost:8080` |
| `VITE_RECO_TIMEOUT_MS` | Time after which a suggestion block is dropped | `500` |
| `VITE_RERANK_TIMEOUT_MS` | Time after which search keeps its own order | `200` |
| `VITE_EVENT_BATCH_SIZE` | Events per batch | `20` |
| `VITE_EVENT_FLUSH_MS` | Time between two batches | `10000` |
| `VITE_MOCK_RECO_DELAY_MS` | Delay added to mock suggestions, to test timeouts | `0` |
| `VITE_MOCK_RECO_DOWN` | Mock recommendation service is down | `false` |
| `WEB_PORT` | Dev server port | `5173` |
| `MOCK_DATA_DIR` | Folder holding the provided CSV files | `../flowshopper_resources` |

## Tests

Tests live in `../test/web` (`unit/` for Vitest, `e2e/` for Playwright and axe).

```bash
npm test
npm run test:coverage
npx playwright install chromium
npm run test:e2e
```

`npm run test:e2e` builds the site, serves it on port 4173 and runs every journey on a desktop and a phone-sized screen. To use an installed Chrome instead of the Playwright one, set `PW_CHROMIUM_PATH=/usr/bin/google-chrome`.

## Backend endpoints expected in `http` mode

The browser only talks to the web backend, which calls the recommendation service, checks consent and logs events for the back-office.

| Method | Path | Returns |
|---|---|---|
| GET | `/api/catalog` | products |
| POST | `/api/session` `{ villager_id }` | villager |
| POST | `/api/villagers` | new villager |
| PUT | `/api/villagers/{id}/profile` | villager (preferences sent to the recommendation service before answering) |
| GET | `/api/recommendations/{popular,usual,buy-it-again,similar,for-you}?limit&product_id&context` | contract response |
| POST | `/api/recommendations/rerank` `{ product_ids }` | contract response |
| POST | `/api/checkout` `{ lines }` | order |
| GET | `/api/villagers/{id}/data` | profile, orders, sent events |
| POST | `/api/events` | batch in the contract envelope, plus `channel` (`reco` or `analytics`) |
| DELETE | `/api/villagers/{id}` | 204 |

# Flowshopper web (storefront)

React + TypeScript + Vite. The storefront runs on its own with a mock built from the provided CSV files, or against the web backend.

## Run it

```bash
cd src-web
cp .env.example .env
npm install
npm run dev
```

Open http://localhost:5173. `npm run dev` builds the mock data from the CSV files in `../assets` the first time (`public/mock/`, not committed). Run `npm run mock:data` to rebuild it, then restart the dev server.

Example villagers in mock mode: `V-0042` (42 orders), `V-0026` (avoids gluten and nuts), `V-0014` (vegan), `V-0035` (1 order). "Create a new account" makes a `V-N0001`-style villager with no history.

To see the store without the recommendation service, run `localStorage.setItem("fs.mock.recoDown", "true")` in the browser console and reload (or set `VITE_MOCK_RECO_DOWN=true`).

## Run it with the backend

Start the backend on port 8000 (Python 3.14, from `src-web/Backend`, with the user files of `src-web/Backend/Data` generated):

```bash
cd src-web/Backend
pip install -r requirements.txt
ROOT_PATH=/api python -m uvicorn Common:API --port 8000
```

Then start the site in `http` mode, in another terminal:

```bash
cd src-web
VITE_API_MODE=http npm run dev
```

The dev server sends every `/api/...` request to `API_PROXY` (`http://localhost:8000` by default), so the browser only talks to one origin, as with NGINX in Docker. Leave `VITE_API_URL` empty for that.

Until the backend serves `/v1/articles`, the catalog is read from `public/mock/catalog.json` (built from the CSV files). Lists whose route does not exist yet stay hidden, and checkout tells the villager that ordering is not open yet.

## Configuration

| Variable | Role | Example |
|---|---|---|
| `VITE_API_MODE` | `mock` (in-browser mock from the CSV files) or `http` (web backend) | `mock` |
| `VITE_API_URL` | Web backend URL, used in `http` mode (the site calls `<url>/api/v1/...`); empty to go through the dev proxy or NGINX | (empty) |
| `API_PROXY` | Where the dev and preview servers send `/api/...` | `http://localhost:8000` |
| `VITE_CATALOG_FILE` | Catalog file used while `/v1/articles` does not exist; `none` to turn it off | `/mock/catalog.json` |
| `VITE_RECO_TIMEOUT_MS` | Time after which a suggestion block is dropped | `500` |
| `VITE_RERANK_TIMEOUT_MS` | Time after which search keeps its own order | `200` |
| `VITE_EVENT_BATCH_SIZE` | Events per batch | `20` |
| `VITE_EVENT_FLUSH_MS` | Time between two batches | `10000` |
| `VITE_MOCK_RECO_DELAY_MS` | Delay added to mock suggestions, to test timeouts | `0` |
| `VITE_MOCK_RECO_DOWN` | Mock recommendation service is down | `false` |
| `WEB_PORT` | Dev server port | `5173` |
| `MOCK_DATA_DIR` | Folder holding the provided CSV files (searched two folders deep) | `../assets` |

## Tests

Tests live in `../test/web` (`unit/` for Vitest, `e2e/` for Playwright and axe).

```bash
npm test
npm run test:coverage
npx playwright install chromium
npm run test:e2e
```

`npm run test:e2e` builds the site, serves it on port 4173 and runs every journey on a desktop and a phone-sized screen. To use an installed Chrome instead of the Playwright one, set `PW_CHROMIUM_PATH=/usr/bin/google-chrome`.

## Backend API

In `http` mode the site uses the routes of section 11 of [CONTRACT.md](../CONTRACT.md) (Web Backend Routes). The JWT returned by `/v1/user/login` and `/v1/user/register` is sent as is in the `Authorization` header; when it expires the site signs in again. Display settings (text size, fewer suggestions) stay on the device.

Events go to `POST /v1/telemetry`, one at a time and never two at once, in the backend's vocabulary (`CART_ADD`, `CART_REMOVE`, `SEARCH`, `CLICK_RECOMMEND`, `CLICK_ARTICLE`, `DISMISS`). Events of a page being closed are kept in local storage and sent at the next sign-in if they could not leave in time.

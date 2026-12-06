# Flowshopper — Architecture (Web)

## 1. Overview

```mermaid
flowchart LR
	V["Villager<br>(browser, computer or phone)"] -->|HTTPS| N["NGINX<br>static site + /api proxy"]
	S["Staff<br>(browser)"] -->|HTTPS| N
	N -->|"/ (built files)"| F["Store and back-office<br>React + TypeScript"]
	N -->|"/api/v1/..."| B["Web backend<br>FastAPI, Python 3.14"]
	B -->|"JSON files"| D[("Data/Users<br>Data/Orders")]
	B -->|"recommendations, preferences,<br>events, erasure (CONTRACT.md 4-6)"| R["Recommendation service<br>src-ai (AI team)"]
	C[("Provided CSV files<br>assets/")] -->|"conversion scripts"| D
	C -->|"training"| R
	C -->|"npm run mock:data"| M["Mock data<br>public/mock"]
	M -.->|"mock mode only"| F
```

Villagers and staff use the same web application, served as static files: villagers get the store, staff get the back-office under `/staff`. Every call to a server goes to the web backend under `/api`, on the same origin, so the browser never talks to the recommendation service directly (DECISIONS.md D-002). The web backend keeps one JSON file per villager and per order, generated from the provided CSV files, and is the only part allowed to call the AI team's recommendation service. For development and tests, the site can also run in mock mode: an in-browser imitation of the backend and of the recommendation service, built from the same CSV files.

## 2. Components

| Component | Role | Technology | Owner |
|---|---|---|---|
| Store | Sign-in, first visit (preferences and consents), home suggestions, search, product pages, cart, comparison, profile, "My data" | React 19, TypeScript, Vite, React Router | André (Web) |
| Back-office | Staff sign-in with roles; sales and stock, villager data, data flow, recommendations and usage views | Same application, under `/staff` | André (Web) |
| Mock mode | In-browser stores (`MockStore`, `MockBackOffice`) and mock recommendations, from the CSV files | TypeScript, `localStorage` | André (Web) |
| HTTP client | Calls the web backend routes of CONTRACT.md section 11, batches events, keeps unsent events | TypeScript (`src/api/httpStore.ts`) | André (Web) |
| Web backend | Accounts, preferences, consents, orders, recorded actions, sign-in tokens | FastAPI, PyJWT, TSN_Abstracter, Python 3.14 | Ascellayn (Web) |
| Data conversion | CSV files to backend JSON files | Python scripts (`test/web/utils`) | Ascellayn (Web) |
| Reverse proxy | Serves the built site and forwards `/api` to the backend | NGINX | Ascellayn (Web) |
| Recommendation service | Suggestions with a reason, search reordering, events, erasure | Python (`src-ai/serve.py`) | AI team |
| Tests and CI | Unit, end-to-end and accessibility tests, coverage gate | Vitest, Playwright, axe, GitHub Actions | André (Web) |

## 3. Data flows

**Browsing and recommendations.** At start-up the store loads the whole catalog once (`GET /api/v1/articles`, page by page) and searches it in the browser, so a search answers at once, without another request. The home page asks `GET /api/v1/recommendations` once and fills its four rows from the answer ("Your usual products", "Don't forget…", "Popular on the island", "Picked for you"); a product page reads the `Similar` list of `GET /api/v1/article/{id}` for "You might also like" and "Replace with…". Every suggestion is shown with its reason. Each row has its own time limit (500 ms): a row that does not answer in time, answers with an error or comes back empty is simply not shown, and the rest of the page keeps working. A villager who refused personalization gets non-personalized suggestions (popular products, still filtered by their declared allergens). Behind these routes, the web backend asks the recommendation service (CONTRACT.md section 5): `/v1/articles` is reordered with the service's search reordering, `/v1/recommendations` gathers its popular, usual, buy-it-again and for-you lists, and `Similar` comes from its similar products. When the service does not answer, the backend returns the lists empty and the store shows nothing for them.

**Events.** The store records what the villager does (cart, search, product views, clicks and dismissals on suggestions) only once the matching consent is given (INSTRUMENTATION.md). Events wait in memory and leave in batches of 20 or every 10 seconds, never blocking browsing. In `http` mode each event is sent to `POST /api/v1/telemetry`, one at a time; events of a page being closed are kept in the browser and sent at the next sign-in. The backend keeps each event in the villager's file and forwards it to the recommendation service's `POST /events` when the villager agreed to personalized suggestions. It also declares each villager to the service at sign-up and sign-in, sends their preferences and consent when they change, and asks the service to erase them when they erase their account. A batch that fails three times is kept on the device (at most 50 per villager) and listed in the back-office data flow; it is deleted when the villager erases their data.

**Payment.** Not built yet. The store sends the cart to `POST /api/v1/checkout` as `{ "Articles": { "<article id>": <quantity> } }`; the contract still has to define the answer (a Stripe test-mode payment page, then a webhook that confirms the order). Until then the store tells the villager that ordering online is not open yet, and keeps the cart.

**Real time.** Not built yet: CONTRACT.md section 7 (WebSocket channels) is still to be written. The back-office has a "Refresh" button on each view, and announces the update to screen readers.

## 4. Data model

```mermaid
erDiagram
	VILLAGER ||--o{ ORDER : places
	VILLAGER ||--|| PREFERENCES : declares
	VILLAGER ||--|| CONSENTS : gives
	VILLAGER ||--o{ RECORDED_ACTION : "is recorded"
	ORDER }o--|{ ARTICLE : contains
	ARTICLE ||--o{ RECO_EVENT : "is suggested as"
	STAFF }o--|| ROLE : has
	VILLAGER {
		string ID "V-0001 to V-1000, or a new account id"
		list Orders "order ids"
	}
	PREFERENCES {
		list Diets "vegetarian, vegan, gluten_free"
		list Allergies "13 allergens of the catalog"
		list Categories "favorite aisles"
	}
	CONSENTS {
		bool Consent_Personalization
		bool Consent_Analytics
	}
	ORDER {
		string ID "O-000001"
		string Date "YYYY-MM-DD"
		map Articles "article id to quantity"
	}
	ARTICLE {
		string ID "FS-0001 to FS-0896"
		string Name
		string Subcategory "aisle"
		int Price "bells"
		list Allergens
		int Stock
	}
	RECORDED_ACTION {
		string Event "CART_ADD, SEARCH, CLICK_RECOMMEND..."
		string Data "article id or search text"
		string Feature "suggestion list, if any"
	}
	RECO_EVENT {
		string Data "article id"
		string Reason "shown to the villager"
		string Feature
	}
	STAFF {
		string ID
		string Name
	}
	ROLE {
		string name "manager, stock, support, analyst"
	}
```

On the device only: the cart, the comparison list, the display settings (text size, fewer suggestions), whether the first visit was done, events not sent yet, and the signed-in villager or staff identifier. Everything else lives on the web backend.

## 5. Technical choices

| Choice | Alternatives considered | Why this one | Limits |
|---|---|---|---|
| **Sign-in by villager identifier, without a password** | Password; email link; identifier plus a PIN | The subject asks for villagers of the provided history to keep their identifiers, and testers must be able to sign in as any of the 1,000 villagers. A password or an email would require data we do not have and do not want to collect (no names, no emails). The backend still issues a signed token (JWT) valid 60 minutes, so every later request is authenticated. | Anyone who knows an identifier can sign in as that villager. Acceptable for a demonstration store, not for a real one. |
| React, TypeScript and Vite for the store | Plain HTML and JavaScript; Vue; server-rendered pages | Types catch contract mismatches early; React's model fits a page made of independent suggestion rows; Vite builds in under a second | Needs JavaScript to run |
| One application for the store and the back-office | Two applications | Shares the catalog, the components and the accessibility work | Staff and villagers download the same code |
| Mock mode in the browser | Waiting for the backend; a mock server | The store and its tests could be built before the backend and the models existed, and the CI needs no server | Must be kept in line with the contract by hand |
| Same origin for the site and the API (NGINX in production, the Vite proxy in development) | Cross-origin calls with CORS | No CORS configuration, no third-party origin, cookies and tokens stay on one site | Needs a proxy in every environment |
| Self-hosted fonts and no third-party script | Fonts and libraries from a CDN | Nook cares about sovereignty and privacy: the villager's browser contacts no other company | Larger first download (about 100 kB of compressed JavaScript and the font files) |
| Catalog loaded once and searched in the browser | Server-side search on every keystroke | 896 products fit in memory; search is instant and works for every query, not only prefixes | Would not scale to a very large catalog |
| Events in batches, sent one at a time to the backend | One request per event; a batch route | Never blocks browsing; one at a time because the backend rewrites the villager's file on every event | Up to 10 seconds of delay before an action reaches the backend |
| One JSON file per villager and per order on the backend | A database (SQLite, PostgreSQL) | Simple, readable, generated straight from the CSV files | No locking: two requests on the same villager at once can lose data (section 7) |
| No animations | Transitions on hover and on suggestions | Calm, predictable screens for villagers who are not at ease with computers | None |

## 6. Performance

**Download size** (the same on every machine, from `npm run build`):

| What | Compressed size |
|---|---|
| Store, first download | 104 kB of JavaScript, plus 7 kB of CSS |
| Store, code for one mode | 4 kB (mock or HTTP client, loaded on demand) |

**Response times.** The web backend's routes are measured with `node src-web/scripts/measure-api.mjs http://localhost:8000 V-0042 200`, with the backend and the recommendation service running on the same machine: it signs in as `V-0042`, calls each route 200 times and prints the median and the 95th percentile. The recommendation service's own times are measured by the AI team (CONTRACT.md section 5: 2.1 to 6.3 ms median, 12.8 ms at most at the 95th percentile, on 2026-12-03).

| Route | André's machine (median / p95) | Ascellayn's machine (median / p95) | AI team machine (median / p95) |
|---|---|---|---|
| `POST /api/v1/user/login` | To fill in | To fill in | To fill in |
| `GET /api/v1/user/info` | To fill in | To fill in | To fill in |
| `GET /api/v1/user/data` | To fill in | To fill in | To fill in |
| `GET /api/v1/articles?page=0`, signed in | To fill in | To fill in | To fill in |
| `GET /api/v1/article/FS-0001`, signed in | To fill in | To fill in | To fill in |
| `GET /api/v1/recommendations` | To fill in | To fill in | To fill in |
| `POST /api/v1/telemetry` | To fill in | To fill in | To fill in |

Each machine is described by its processor and memory next to its figures.

Optimizations made: the home page asks for its four suggestion rows in one request instead of four, and search no longer waits for a reordering request (the articles route returns them already ordered for the villager). The mock and HTTP clients are only downloaded in the mode that uses them.

**To fill in:** the home page load time before and after the single recommendations request.

## 7. Known limits

- Anyone who knows a villager identifier can sign in as that villager (section 5).
- The backend uses a default signing key when `JWT_SECRET` is not set: it must always be set outside a developer's machine.
- The backend has no locking on its JSON files: two requests on the same villager at the same time can lose an update. The store sends its own events one at a time, which does not protect against two tabs or two devices.
- The backend reads the catalog CSV file on every `/v1/articles` and `/v1/article/{id}` request; a larger catalog would need it kept in memory.
- Online payment and real-time updates (WebSockets) are not built.
- The traffic simulator is not built; the mock back-office generates its own simulated sessions in the meantime.
- Recorded actions have no time on the backend.

# Flowshopper — Interface contract

> Shared between the AI team (recommendation service) and the Web team (site, back-office, simulator).
> Any change goes through a new version, a changelog line, and an entry in [DECISIONS.md](DECISIONS.md).
> Lines marked **TODO (Web)** or **TODO (both)** are still to be agreed.

## 1. Version

- **Current version:** 0.5.0 (draft)
- **Date:** 2026-12-03
- **Status:** draft for the mid-term review, open for discussion. Nothing is frozen before version 1.0.0.

Versioning rule: `MAJOR.MINOR.PATCH`. MAJOR = a change that breaks the other team's code (renamed field, removed endpoint). MINOR = an addition that does not break anything (new optional field, new endpoint). PATCH = wording or clarification only.  
(This is called [Semantic Versioning](https://semver.org/), see link for more information.)

## 2. Changelog

| Version | Date | Change | DECISIONS.md entry |
|---|---|---|---|
| 0.5.0 | 2026-12-03 | Real recommendation service (`src-ai/serve.py`) replaces the mock: `context` replaces `reason` on "Replace with…", any unique identifier for new villagers, empty allergen field = unknown, `POST /villagers` idempotent (200/201), `internal_error` (500), `GET /health`, measured response times. (0.4.0 is the Web team's version, PR #10.) | D-001, D-002, D-003, D-004 |
| 0.4.0 | 2026-12-01 | Early REST API route definitions and expected returns; privacy routes (consents in user info, "My data", account erasure) and their link to the recommendation service |
| 0.3.3 | 2026-11-30 | Specify format for naming PRs according to Git Karma and our different teams |
| 0.3.2 | 2026-11-25 | Work from AI / Web team should be in their independent "main" branch unless necessary. |
| 0.3.1 | 2026-11-25 | Add missing changelog inside the `CONTRACT.md` file |
| 0.3.0 | 2026-11-25 | Project file structure |
| 0.2.0 | 2026-11-24 | Code Style and Commit Guideline section |
| 0.1.1 | 2026-11-24 | Precise the use of Semantic Versioning |
| 0.1.0 | 2026-11-23 | First draft, aligned with the provided CSV files (identifiers, allergen and diet vocabulary): user profiles, event list, recommendation API for the five features and search reordering, villager identifiers, empty allergen field, mocks. | D-001, D-002, D-003, D-004 |

## 3. User profiles

The profiles both teams design for. Recommendations and display adapt to what the villager **states**, never to what we could guess.

| Profile | Who | Needs | What it changes |
|---|---|---|---|
| **Tortimer** — wary beginner | Old tortoise, has never trusted a computer | Few steps, simple words, understand why something is suggested, ignore it easily | Short lists (3 products), one-sentence reason in plain words, a visible "Not for me" on every suggestion |
| **Gulliver** — forgetful regular | Seagull who forgets everything | Get his usual cart back without remembering it | "Your usual products" and "Don't forget…" first on the home page, one action to add them |
| **Resetti** — in a hurry | Mole, always rushed | One look, done | "Buy it again" only, no browsing needed, the service stays quiet when unsure rather than padding the list |

**TODO (both):** confirm the profiles we keep (at least two are required), and add the accessibility needs stated by the villager (e.g. "I can't see well" → fewer, larger suggestions: the `limit` parameter of the API).

## 4. Events sent by the site

Events feed the recommendation service. They are sent **in batches**, never block browsing, and are only sent once the matching consent is given.

Common envelope (one batch = one POST to `/events`):

```json
{
  "batch_id": "b-2026-11-23-0001",
  "sent_at": "2026-11-23T14:00:00Z",
  "simulated": false,
  "events": [
    {
      "event_id": "e-8f3a…",
      "type": "add_to_cart",
      "villager_id": "V-0042",
      "timestamp": "2026-11-23T13:59:12Z",
      "payload": { "product_id": "FS-0001", "quantity": 1, "source": "buy_it_again" }
    }
  ]
}
```

- `event_id` is unique: an event received twice is processed once.
- `simulated: true` for events from the traffic simulator, so they can be filtered out.
- `source` tells which recommendation feature (if any) the action comes from: `popular`, `usual`, `buy_it_again`, `similar`, `replace`, `for_you`, `cold_start`, `search`, or `none`.

| Event | Trigger | Payload | Consent |
|---|---|---|---|
| `order_paid` | Payment webhook confirmed by the site | `order_id`, `items: [{product_id, quantity, unit_price}]` | None (needed to process the order) **TODO (Web): confirm legal basis** |
| `product_view` | Product page opened | `product_id`, `source` | Personalization |
| `add_to_cart` | Product added to the cart | `product_id`, `quantity`, `source` | Personalization |
| `remove_from_cart` | Product removed from the cart | `product_id`, `quantity` | Personalization |
| `search` | Search submitted | `query`, `result_product_ids` (first 20) | Personalization |
| `reco_shown` | A recommendation list is displayed | `feature`, `request_id`, `product_ids` | Personalization |
| `reco_clicked` | A suggested product is opened | `feature`, `request_id`, `product_id`, `rank` | Personalization |
| `reco_dismissed` | "Not for me" on a suggestion | `feature`, `request_id`, `product_id` | Personalization |
| `preferences_updated` | First visit or profile page saved | see section 6 (declared preferences) | None (stated by the villager) **TODO (both)** |
| `stock_changed` | Stock reaches 0 or comes back | `product_id`, `in_stock: bool` | None (not personal data) |

Response of `/events`: `202 Accepted` with `{ "accepted": n, "rejected": [{ "event_id", "reason" }] }`. Rejected events (contract not respected) are listed with their reason, for the back-office "Data flow" view.

**TODO (Web):** product analytics events (features used, discovered, never used) go to the Web team's own analytics, not to the recommendation service — list them in INSTRUMENTATION.md.

## 5. Recommendation API

Base URL: configured on the site side by an environment variable (e.g. `RECO_API_URL=http://localhost:8000`). Format: JSON over HTTP.

### Common rules

- Every request may take `limit` (1 to 10): lists stay short. Without `limit`, the service uses the villager's `max_suggestions` (section 6) if declared, else **5**.
- Every recommended product comes with a `reason` meant to be shown to the villager as is, in plain words.
- The service **never** returns a product that contains an allergen declared by the villager. A product whose allergen field is unknown (empty in the catalog, see section 6) is treated as unsafe and is not returned to a villager who has declared allergies.
- Recommendation lists never contain an out-of-stock product (`rerank` only reorders the products it receives).
- Allergens and stock are filtered **before** the list is cut at `limit`, so a list is only shorter than `limit` when not enough products pass the filters.
- Every response carries a `request_id`, sent back by the site in the `reco_*` events.
- When the service has nothing reliable to say, it returns an **empty list with a `status` explaining why** — the site then simply shows nothing.

### Common response

```json
{
  "request_id": "r-5c1e…",
  "feature": "buy_it_again",
  "villager_id": "V-0042",
  "status": "ok",
  "items": [
    {
      "product_id": "FS-0001",
      "score": 0.87,
      "reason": "You bought it in 8 of your last 10 orders"
    }
  ],
  "model_version": "buy_it_again-0.1"
}
```

`status` is one of: `ok`, `empty_not_enough_history`, `empty_low_confidence`, `fallback_popular` (the villager refused personalization or is new).

### Common errors

All errors have the same shape: `{ "error": "<code>", "message": "<human-readable reason>" }`. Never a silent or generic error.

| HTTP | `error` | When |
|---|---|---|
| 400 | `invalid_parameter` | Missing or invalid parameter (e.g. `limit` = 0) |
| 404 | `unknown_villager` | The `villager_id` was never created, or was erased |
| 404 | `unknown_product` | The `product_id` is not in the catalog |
| 404 | `unknown_endpoint` | The path is not an endpoint of this contract version |
| 500 | `internal_error` | Unexpected bug in the service (still in this format, never a generic error page) |
| 503 | `model_not_loaded` | The service is starting (models load in about 15 s) or loading failed |

`GET /health` → `{ "status": "loading" | "ready" | "error", "load_seconds", "error" }`, to know when the service can answer.

If the service does not answer within the timeout, the site shows no suggestion and keeps working.

### Endpoints

| Feature | Request | Reason example | Measured time (median / p95) |
|---|---|---|---|
| Popular on the island | `GET /recommendations/popular?villager_id=V-0042&limit=5` (`villager_id` optional, used only for the allergen filter) | "Bought by 34 villagers in the last 30 days" | 2.4 / 2.9 ms |
| Your usual products | `GET /recommendations/usual?villager_id=V-0042&limit=5` | "In 8 of your last 10 orders" | 2.4 / 3.0 ms |
| Buy it again ("Don't forget…") | `GET /recommendations/buy-it-again?villager_id=V-0042&limit=5` | "You usually buy it every 14 days, last time was 11 days ago" | 3.8 / 8.3 ms |
| Similar products | `GET /recommendations/similar?product_id=FS-0001&villager_id=V-0042&limit=5` (`villager_id` optional, used for the allergen and diet filter: every product carries the villager's declared diets, a vegan product also counts as vegetarian) | "Similar name and description" | 5.6 / 12.8 ms |
| Replace with… | `GET /recommendations/similar?product_id=FS-0001&villager_id=V-0042&context=out_of_stock` (`context` = `out_of_stock` or `allergen`; the response has `feature: "replace"`). The old name `reason` is still accepted until 1.0.0. | "Similar name and description" | same as similar |
| Picked for you | `GET /recommendations/for-you?villager_id=V-0042&limit=5` | "Often bought with products in your past orders" | 6.3 / 11.8 ms |
| Cold start | Same endpoints: the service switches by itself according to the villager's history and sets `status` (`fallback_popular`, …) | "Popular with other villagers" | same as the endpoint |
| Search reordering | `POST /recommendations/rerank` with `{ "villager_id": "V-0042", "product_ids": ["FS-0001", "FS-0002", …] }` → `{ request_id, feature: "search", villager_id, status, product_ids }`: the same products, reordered, none added or removed (allergen products are not removed from search, only the site decides how to show them). An unknown product id → `404 unknown_product`. | (no reason shown) | 2.1 / 2.6 ms |

Response times are measured by `python3 src-ai/run_api_benchmark.py` (200 calls per route on the full data, inside the service, without network), on an AI team machine on 2026-12-03. The method is described in `src-ai/api/README.md`. **TODO (Web):** measure from the site's backend.

Score: `buy_it_again` returns the predicted probability and `similar` the similarity; the other features only rank products, so their score is 1 for the first product, then evenly down.

## 6. Villager data

### Identifiers

- A villager of the provided purchase history keeps **the same identifier** on the site: `villager_id` = column `user_id` of `flowshopper_users.csv` and `flowshopper_orders.csv` (format `V-0001` … `V-1000`, 1000 villagers). The subject requires it ("Villager accounts are the villagers of the provided purchase history, with the same identifiers"): with another identifier, the service cannot find their past orders.
- A **new** villager can have any unique identifier chosen by the site (for example the site's account UUID): a non-empty string of at most 64 characters, without `/`. The site keeps any mapping between its own account ids and `villager_id` on its side.
- Products are identified by the column `id` of `flowshopper_catalog.csv` (format `FS-0001`, 896 products), called `product_id` in the API and in `flowshopper_orders.csv`.
- The declared preferences of the 1000 existing villagers are those of `flowshopper_users.csv` (`declared_diets`, `declared_allergens`, `favorite_categories`).

### New villager

`POST /villagers` with `{ "villager_id": "<new id generated by the site>" }` → `201 Created` with `{ "villager_id", "created": true }`, or `200 OK` with `"created": false` if the villager already exists (so the site can declare villagers again after a service restart). A new villager has no history: `usual` and `for-you` answer with cold-start strategies (`fallback_popular`), `buy-it-again` answers `empty_not_enough_history`. Orders of a new villager are used at the next retraining.

### Declared preferences

`PUT /villagers/{villager_id}/preferences`

```json
{
  "diets": ["vegetarian"],
  "allergens": ["gluten", "peanuts"],
  "favorite_categories": ["Fruits & Vegetables", "Bakery"],
  "personalization_consent": true,
  "max_suggestions": 3
}
```

- Only what the villager states is sent. The site never sends something it guessed.
- The body replaces all the preferences: a missing field goes back to its default (no diet, no allergen, no favorite category, consent `true`, `max_suggestions` 5). The response echoes the saved preferences.
- `max_suggestions` (1 to 10) is optional: the site may also send `limit` on every request (D-003); `limit` always wins.
- Allowed values (vocabulary of the provided CSV files; in the CSV, multiple values are separated by `|`, in the API they are JSON arrays):
  - `allergens`: `celery`, `crustaceans`, `eggs`, `fish`, `gluten`, `milk`, `molluscs`, `mustard`, `nuts`, `peanuts`, `sesame`, `soy`, `sulphites`.
  - `diets`: `vegetarian`, `vegan`, `gluten_free` (matched against the catalog `labels`).
  - `favorite_categories`: the catalog `subcategory` values: `Baby`, `Bakery`, `Cleaning`, `Dairy & Eggs`, `Frozen`, `Fruits & Vegetables`, `Hair & Body`, `Hygiene`, `Juices & Smoothies`, `Meat & Fish`, `Oral Care`, `Pantry`, `Paper & Kitchen`, `Pet`, `Snacks & Sweets`, `Water & Soft Drinks`.
- An unknown value is rejected with `400 invalid_parameter`.
- **Empty allergen field (DECISIONS.md D-004):** 603 of the 896 catalog products have an empty `allergens` field, with no separate "unknown" marker. The service treats an empty field as **unknown, so not safe**: those products are not recommended to the 137 villagers who declared allergens, and are recommended normally to the others. Reasons never say "safe for you", only what the catalog says. Measured cost on the evaluation protocol: Precision@5 drops by at most 0.018.
- `personalization_consent: false` → the service only returns non-personalized suggestions (popular products, still filtered by declared allergens).

### Live stock

The site sends `stock_changed` events (section 4). An out-of-stock product is never recommended, except by "Replace with…" as the product to replace.

### Erasure

`DELETE /v1/user` → `204 No Content`. The service deletes the villager's preferences and any per-villager data at once: every later recommendation or preferences request for them answers `404 unknown_villager`, and their events are rejected in the `/events` response. If the same identifier is declared again, it starts with no history. Their past orders still count in the global statistics (popularity, collaborative filtering) until the next retraining, but the orders' data will be already immediately erased. **TODO (AI):** keep the list of erased villagers on disk so that retraining excludes their orders.

## 7. Real-time messages

**TODO (Web):** WebSocket channels (back-office, stock, suggestions), message formats, reconnection strategy.

What the AI side needs to know: when the service receives `stock_changed` or new orders, recommendations are recomputed on the next request; the service does not push messages itself in version 0.1.

## 8. Mocks

| Mock | Owner | Where | How it stays in line with the contract |
|---|---|---|---|
| Real recommendation service (replaces the mock) | AI team | `src-ai/serve.py`. Run: `pip install -r src-ai/requirements.txt` then `python3 src-ai/serve.py`, port 8000 or `RECO_API_PORT`; documentation of every route on `/docs` | Implements sections 4 to 6 of this version, tested by `test/ai/test_api.py`. |
| Mock of the recommendation API (used by the Web team) | AI team | `reco-service/mock/mock_server.py` in this repository. Run: `python3 reco-service/mock/mock_server.py` (Python 3.8+, no install), port 8000 or `RECO_MOCK_PORT` | Serves every endpoint of sections 4 to 6 with one fixed answer each, in the response format of section 5, using real catalog identifiers. It declares `mock-0.1.0` in `model_version`. Since 0.5.0 the real service is the reference; the mock is kept for tests without the models and is no longer updated. |
| Mock of the site events (used by the AI team) | Web team / simulator | **TODO:** repository and folder | Generates events in the envelope of section 4 |

**TODO (both):** move the JSON examples of this document to a shared `contract/` folder used by both mocks and by tests.

The mock is deliberately minimal: it does not check parameters and only returns the `unknown_endpoint` error (no `invalid_parameter`, `unknown_villager`, `unknown_product` or `model_not_loaded`), nor slow answers. The site's error and timeout handling is to be tested by stopping the mock.

## 9. Code Style / Commit Guidelines
- The Web Team's members has historically been using [TSNCS](https://sirio-network.com/guideline/code_style), considering the project will primarily be written in Python, **the TSNCS will be followed** for the Web Team primarily. The AI Team can follow TSNCS but may not be as relevant depending on their tasks.  
- The Web Team has also historically been using the accompanied [TSN Commit Guideline](https://sirio-network.com/guideline/commit), **however** to avoid confusing the AI team, **the more standardized [Git Karma](https://karma-runner.github.io/6.4/dev/git-commit-msg.html) will be used.** At the bare minimum, the AI team should follow the different types of casing used and the usage of `TAB` characters instead of spaces (whenever possible, certain file types such as `.yaml` do not allow `TAB` characters.).
- Changes made to this repository that affects code should be **inside a pull request**, however **documentation changes** may be freely pushed to main.
- The `main` branch should have code from either the AI or Web Team be rarely pushed / merged to it. The AI Team should act as if `main-ai` is their main branch, and the Web Team should consider `main-web` their main branch.  
  This means that every code contribution **must follow the following route**: [New PR] → `main-ai` / `main-web` → `main`.  
  To avoid confusion between which branch belongs to who, **the `ai-` / `web-` prefix MUST be added to the sub-branch's name**. (For example: `web-route_login`)
- Pull request titles must follow Git Karma with the team concerned at the start, for example, the addition of a back-end route would be like:  
  `Web | feat(route): User login routes` 

## 10. Project file structure
- The AI Team's project folder should be under `/src-ai`
- The Web Team's project folder should be under `/src-web`
- Documents should be under `/docs`
- Shared assets should be under `/assets`
- Tests should be under `/test/["ai" / "web"]/*`


## 11. Web Backend Routes
These are the routes planned for the Backend of Flowshopper, note that due to the API being reverse proxied in NGINX, every route will have a `/api/` prefix inside the final application, however in the code of the API itself, this won't be present as this will be handled by the `root_path` option inside FastAPI.  
Adding items to a cart is done entirely client-sided and is NOT saved in the Backend.  
The JWT token contains a `uid` key which has a string containing the user's ID.  

- #### User Account Routes
	- #### [GET] `/v1/user/info`
		Get user information.  
		##### HEADERS:
			`Authorization`: `[JWT String]`
		##### RESPONSE:
		```python
		class Response:
			class User(TypedDict):
				ID: str; # Format V-XXXX but anything works since it looks up for a corresponding JSON file of that name
				Diets: list[DIET];
				Allergies: list[ALLERGEN];
				Categories: list[CATEGORY | SUBCATEGORY];
				Orders: list[str]; # Orders are in the format O-XXXXXX but anything works since it looks up for a corresponding JSON file of that name
				Consent_Personalization: bool; # personalized suggestions + events sent to the recommendation service
				Consent_Analytics: bool; # product analytics
		```
	- #### [PUT] `/v1/user/info`
		Edit user information (most specifically their preferences and consents), at any time. The backend forwards the preferences and `Consent_Personalization` to the recommendation service (`PUT /villagers/{villager_id}/preferences`, field `personalization_consent`, section 6): when it is `false`, the service only returns non-personalized suggestions (popular products, still filtered by declared allergens).  
		##### HEADERS:
			`Authorization`: `[JWT String]`
		##### BODY:
		```python
		class Response:
			class User(TypedDict):
				Diets: list[DIET];
				Allergies: list[ALLERGEN];
				Categories: list[CATEGORY | SUBCATEGORY];
				Consent_Personalization: bool;
				Consent_Analytics: bool;
		```
	- #### [POST] `/v1/user/login`
		Get a JWT to access more features.  
		##### BODY:
		```python
		class Request:
			class User_Login(TypedDict):
				ID: str;
		```
		##### RESPONSE:
		```python
			class String(Base):
				data: str; # JWT
		```
	- #### [POST] `/v1/user/register`
		Create a new account.  
		##### RESPONSE:
		```python
		class Response:
			class String(Base):
				data: str; # JWT
		```

- #### Privacy Routes (GDPR)
	Two separate consents, stored with the user (`Consent_Personalization` and `Consent_Analytics` in `/v1/user/info`). No tracking event is sent before the matching consent. The data needed to process an order (account, cart, order, payment) does not depend on consent.
	- #### [GET] `/v1/user/data`
		"My data" page: everything the site keeps about the user, and what the recommendation system receives about them.  
		##### HEADERS:
			`Authorization`: `[JWT String]`
		##### RESPONSE:
		```python
		class Response:
			class User(TypedDict):
				ID: str;
				Diets: list[DIET];
				Allergies: list[ALLERGEN];
				Categories: list[CATEGORY | SUBCATEGORY];
				Orders: list[str];
				Consent_Personalization: bool;
				Consent_Analytics: bool;
				Telemetry: Telemetry; # See Extra Data Types
		```
	- #### [DELETE] `/v1/user`
		Erase the account. The backend calls `DELETE /villagers/{villager_id}` on the recommendation service (section 6, `204 No Content`), which erases the villager's preferences and per-villager data; their events are no longer accepted. **TODO (Web):** what is kept for orders already paid, and its legal basis.  
		##### HEADERS:
			`Authorization`: `[JWT String]`
		##### RESPONSE:
		`204 No Content`

- #### Article Fetching
	Note, most results will be paginated, articles are fetched in pages of 50 articles.
	- #### [GET] `/v1/articles?page=[X]&search=[y]`
		Acquire 50 articles from [X] page, filtered by [Y], articles are ALWAYS sorted by most recommended first if a Token is provided.
		##### HEADERS:
			`Authorization`: `[JWT String]` // Optional, if provided, get by-account recommendations, might be required 
		##### QUERY:
			`page`: `[int]` // Optional, defaults to a value of 0
			`search`: `[str]` // Optional, defaults to nothing, returns articles that start with `[str]` (`^` regex)
		##### RESPONSE:
		```python
		class Response:
			class Articles(Response.Paginated):
				page: int;
				page_total: int; # To fetch the last page using this, do `-1` to this number.
				results: int;
				info: list[Data.Article];
		```
	Note, most results will be paginated, articles are fetched in pages of 50 articles.
	- #### [GET] `/v1/article/{id}`
		Get more precise information about a specific article.
		##### QUERY:
			`id`: `[str]`
		##### RESPONSE:
		```python
		class Data:
			class Article(TypedDict): # Note: Item data is stored under `/assets/catalogue.csv`
				ID: str;
				Name: str;
				Brand: str;
				Category: CATEGORY;
				Subcategory: SUBCATEGORY;
				Description: str;
				Size: int;
				Unit: str;
				Price: int;
				Price_Unit: float;
				Labels: list[str]; # NOTE: CSV has it stored separated by `|`
				Allergens: list[ALLERGEN]; # Ditto
				Stock: int;
				Energy: float | None; # KCAL
				Fat: float | None; # Grams
				Saturated: float | None; # Grams
				Sugars: float | None; # Grams
				Salt: float | None; # Grams
				Protein: float | None; # Grams
				Fiber: float | None; # Grams
				Nutriscore: NUTRISCORE;
				Similar: list[RecoEvent]; # Other articles, received from reco system.
		```

- #### Other Routes
	- #### [POST] `/v1/checkout`
		Buy articles
		##### HEADERS:
			`Authorization`: `[JWT String]`
		##### BODY:
		```python
		class Request:
			class Checkout(TypedDict):
				Articles: dict[str, int]; # Key Name correspond to article ID, Key Value corresponds to quantity.
		```
		##### RESPONSE:
		== TO BE DONE ==  
		Stripe sandbox & testing documentation needs to be read, the response will likely be an URL that is redirecting the user, after the payment is done it should be redirecting to a specific OAUTH2 endpoint on the Backend server that ***HAS NOT BE DEFINED IN THIS FILE YET*** which will then dictate whenever the purchase was successful or not.
	- #### [GET] `/v1/stripe`
		TO BE DONE, SEE ABOVE
	- #### [GET] `/v1/order/{ID}`
		Get user information.  
		##### HEADERS:
			`Authorization`: `[JWT String]`
		##### QUERY:
			`ID`: `[str]` // "O-XXXXXX" format
		##### RESPONSE:
		```python
		class Data:
			class Order(TypedDict):
				ID: str; # "O-XXXXXX"
				UID: str; # "U-XXXX"
				Date: str; # "YYYY-MM-DD"
				Articles: dict[str, int]; # Key Name correspond to article ID, Key Value corresponds to quantity.
		```
	- #### [POST] `/v1/telemetry`
		Add a new telemetry event for the user
		##### HEADERS:
			`Authorization`: `[JWT String]`
		##### BODY:
		```python
		class Request:
			class Telemetry(TypedDict):
				Event: Literal["CART_ADD", "CART_REMOVE", "SEARCH", "CLICK_RECOMMEND", "CLICK_ARTICLE", "DISMISS"];
				Data: str; # Either article id, or search query depending on value of Event.
				Feature: Literal["POPULAR", "USUAL", "BUY_IT_AGAIN", "FOR_YOU", "SIMILAR"] | None
		```
	- #### [GET] `/v1/recommendations`
		All user-specific recommendations
		##### HEADERS:
			`Authorization`: `[JWT String]`
		##### RESPONSE:
		```python
		class Response:
			class Recommendations(TypedDict):
				MOST_BOUGHT_ISLAND: list[RecoEvent];
				MOST_BOUGHT_VILLAGER: list[RecoEvent];
				BUY_IT_AGAIN: list[RecoEvent];
				FOR_YOU: list[RecoEvent];
		```

- #### Extra Data Types Classes used:
	These are primarily data Literals for strings that you should be expecting.
	- #### User Diet
		```python
		DIET = Literal["gluten_free", "vegan", "vegetarian"];
		```
	- #### Article Category
		```python
		CATEGORY = Literal["Beverages", "Personal Care", "Pet", "Baby", "Food", "Household"];
		```
	- #### Article Subcategory
		```python
		SUBCATEGORY = Literal["Hair & Body", "Hygiene", "Bakery", "Fruits & Vegetables", "Juices & Smoothies", "Cleaning", "Baby", "Pet", "Oral Care", "Water & Soft Drinks", "Dairy & Eggs", "Pantry", "Paper & Kitchen", "Frozen", "Snacks & Sweets", "Meat & Fish"];
		```
	- #### Article Allergen
		```python
		ALLERGEN = Literal["molluscs", "peanuts", "soy", "milk", "mustard", "sesame", "sulphites", "crustaceans", "celery", "eggs", "gluten", "fish", "nuts"];
		```
	- #### Article Nutriscore
		```python
		NUTRISCORE = Literal["A", "B", "C", "D", "E", None];
		```
	- #### User Telemetry for Recommendation System
		```python
		class Telemetry(TypedDict):
			CART_ADD: list[RecoEvent]; 
			CART_REMOVE: list[RecoEvent];
			SEARCH: list[RecoEvent];
			CLICK_RECOMMEND: list[RecoEvent];
			CLICK_ARTICLE: list[RecoEvent];
			DISMISS: list[RecoEvent];
		```
	- #### Telemetry for Recommendation System
		```python
		class RecoEvent(TypedDict):
			Data: str; # Either article id, or search query depending on value of Event.
			Reason: str | None;
			Feature: Literal["POPULAR", "USUAL", "BUY_IT_AGAIN", "FOR_YOU", "SIMILAR"] | None;
		```
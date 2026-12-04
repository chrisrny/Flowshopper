# Flowshopper — Decisions and disagreements

> One entry per decision, newest first. Shared between the AI team and the Web team.
> Lines marked **TODO** must be completed (or the entry deleted) with the Web team before the review: an entry must reflect what was really discussed.

---

## D-004 — 2026-11-23 — Meaning of an empty allergen field

### Context
The allergen filter is the strictest rule of the subject ("an unknown allergen field is never treated as safe"). While exploring the catalog, the AI team found that 603 of the 896 products have an empty `allergens` field, with no separate "unknown" value. The filter cannot be written before knowing what empty means.

### Positions
- **AI team:** the products with an empty field look consistent with "no allergen" (fruits, frozen vegetables, gluten-free bread, cleaning products), so empty is read as "no allergen declared by the manufacturer". Treating it as unknown would hide two thirds of the catalog from the 137 villagers who declared allergens. The question is sent to the staff to be sure.
- **Web team:** agrees with the provisional reading for Food and Beverages: all 345 food and drink products with an empty field carry the `gluten_free` label, which is consistent with "no allergen". For Household, Personal Care and Pet products, empty rather means "not applicable": the filter should state which categories it covers (e.g. "Fish food flakes", FS-0874, has an empty field). The product page shows "No allergen listed in the catalog", never "allergen-free" or "safe for you", and "Replace with…" for an allergen is only offered when the product lists a declared allergen.

### Decision
Provisional, until the staff answer: empty = "no allergen declared"; reasons never say "safe for you", only what the catalog says. Decided by the AI team (**TODO: names**), to be confirmed by the Web team.

### Update 2026-12-03
No answer from the staff. The subject says an unknown allergen field is never treated as safe, and the CSV cannot tell "no allergen" from "unknown", so the AI team switched to the strict reading: **empty = unknown**. Those products are not recommended to the 137 villagers who declared allergens, and are recommended normally to the others. Measured cost: Precision@5 drops by at most 0.018 on the evaluation protocol, and 0 unsafe recommendation remains on 7 models (`src-ai/run_allergen_check.py`). The wording rule of the Web team is kept ("No allergen listed in the catalog", never "safe for you"). Decided by Julia (AI team).

### Impact
- AI: allergen filter written with one switch, so it can move to "empty = unknown" without other changes; test cases cover both readings.
- Web: the product page shows "No allergen listed" rather than nothing.

### Contract change
Version 0.1.0 (section 6, declared preferences); strict reading in version 0.5.0 (sections 5 and 6).

---

## D-003 — 2026-11-23 — Short lists and a reason for every recommendation

### Context
The subject requires short recommendation lists with an understandable reason. We had to fix the default size of a list and who writes the reason text, before the API format could be written.

### Positions
- **AI team:** the service returns at most 5 products by default (10 max) and writes the reason itself, because it is the only side that knows why a product was chosen.
- **Web team:** agrees with short lists and with the service writing the reason. The site sends `limit` itself on every request (3 on smartphone and for villagers who asked for fewer suggestions), so the number of products is decided in one place: `max_suggestions` is stored by the site as a display preference and leaves the preferences body sent to the service. Asks for a maximum reason length (proposal: 80 characters) so a reason fits on a smartphone without being cut.

### Decision
Default `limit` of 5, maximum 10; the villager's stated preference (`max_suggestions`) can lower it. The `reason` is written by the service in plain words and shown as is by the site. Decided by **TODO (names)**.

### Update 2026-12-03
Both ways work with the real service: the site can send `limit` on every request (it always wins), and `max_suggestions` stays an optional field of the preferences, used as the default `limit` when the site sends none. Decided by Julia (AI team).

### Impact
- AI: every feature must produce a reason; evaluation is done at k = 5.
- Web: no wording logic on the site side; the display must handle an empty list.

### Contract change
Version 0.1.0 (section 5, common rules).

---

## D-002 — 2026-11-23 — Format of the recommendation API

### Context
The Web team needs to display suggestions before the models exist. We had to agree on the shape of requests and responses so that each side can work with a mock.

### Positions
- **AI team:** one REST endpoint per feature, the same response shape for all, an explicit `status` when the list is empty (not enough history, low confidence) and explicit errors.
- **Web team:** agrees with one endpoint per feature. The recommendation service is only called by the site's backend, never by the browser: the backend checks consent, logs what is sent for the back-office "Data flow" view, and applies the timeouts. Timeouts: 500 ms for recommendations, 200 ms for search reordering (on timeout, results keep their original order). Asks for:
  - a table mapping the `feature` and `source` values to the five features of the back-office (which `feature` "Replace with…" returns, and whether a `fallback_popular` answer counts as cold start);
  - `request_id` in the `add_to_cart` and `product_view` payloads, to count "added to cart" per feature;
  - the query parameter `reason` of "Replace with…" renamed `context`, as it is easily confused with the `reason` of each item;
  - a mock that includes `villager_id` in its responses, honors `limit`, and can return an empty `status` and a slow answer, so the site's fallbacks and timeouts can be tested.

### Decision
REST over HTTP with JSON, one endpoint per feature, common response `{request_id, feature, status, items[{product_id, score, reason}]}`, errors `{error, message}`. If the service does not answer, the site shows no suggestion and keeps working. Decided by **TODO (names)**.

### Update 2026-12-03
Following the Web team's request, the parameter of "Replace with…" is renamed `context` (`out_of_stock` or `allergen`); the old name `reason` is still accepted until 1.0.0 so the site does not break. The real service also adds `GET /health` and the `internal_error` (500) error. Decided by Julia (AI team), as asked by the Web team.

### Impact
- AI: build a mock returning the examples of the contract first, then plug the real models in behind the same endpoints.
- Web: can integrate the five features now with the mock.

### Contract change
Version 0.1.0 (section 5); `context` in version 0.5.0.

---

## D-001 — 2026-11-23 — Villager identifiers and repositories

### Context
Site accounts must match the villagers of the provided purchase history so that their recommendations rely on their past orders. We also had to decide how the code is split between Git repositories.

### Positions
- **AI team:** keep the `user_id` of the provided CSV files (`V-0001` … `V-1000`) as the site's villager identifier, without any translation table; one repository for the recommendation service.
- **Web team:** agrees to keep the identifiers of the CSV files. Villagers sign in by choosing their villager identifier, without a password (the strength of the sign-in is not assessed, and testers must be able to log in as any villager of the dataset; justified in ARCHITECTURE.md). New villagers get identifiers that can never clash with the dataset (proposal: `V-N0001`, …), with the format written in the contract, and `POST /villagers` returns success when the villager already exists, so the site can declare a villager again after a service restart. Repositories: one repository with a single `docker compose` at its root, so that each team runs the whole product with one command (what only runs on one team's machine is not considered delivered).

### Decision
`villager_id` on the site = identifier of the purchase history. A new villager gets a new identifier generated by the site and is declared to the service with `POST /villagers`. Repositories: **TODO** (one per team, or a single monorepo). Decided by **TODO (names)**.

### Update 2026-12-03
The Web team uses UUIDs for site accounts and asked whether the `V-` format is mandatory. It is not, for new villagers: the service accepts any unique identifier (non-empty string, at most 64 characters, without `/`), so the site can use its UUIDs. The 1000 villagers of the purchase history must keep their `V-xxxx` identifier, because the subject requires it ("Villager accounts are the villagers of the provided purchase history, with the same identifiers") and their past orders are stored under it. `POST /villagers` returns `200` when the villager already exists, as asked by the Web team. Decided by Julia (AI team) with JP (Web team).

### Impact
- AI: no mapping to maintain; the service must accept identifiers it has never seen once they are declared.
- Web: the sign-in must let a tester log in as an existing villager of the dataset.

### Contract change
Version 0.1.0 (section 6); identifiers of new villagers and `200` on `POST /villagers` in version 0.5.0.

---

<!-- Template for new entries (copy above the newest one)

## D-00X — YYYY-MM-DD — Title

### Context
What had to be decided, and why then.

### Positions
- **AI team:**
- **Web team:**

### Decision
What was decided, and by whom.

### Impact
On each team's work and on the planning.

### Contract change
None, or the new contract version.

-->

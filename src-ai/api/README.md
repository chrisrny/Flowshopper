# Recommendation service (API)

FastAPI implementation of CONTRACT.md section 5, replacing the mock. Models are trained on the full history at start-up.

```bash
pip install -r src-ai/requirements.txt
python3 src-ai/serve.py        # http://localhost:8000/docs (RECO_API_PORT / RECO_API_HOST to change)
```

Loading takes about 20 s; until then routes answer `503 model_not_loaded` and `GET /health` says `loading`.

| Route | Model | Without history |
|---|---|---|
| `/recommendations/popular` | Trending, last 30 days | |
| `/recommendations/usual` | Frequency + recency (half-life 60 days) | cold start, `fallback_popular` |
| `/recommendations/buy-it-again` | Gradient boosting, only products with a probability of at least 0.5 (else `empty_low_confidence`) | `empty_not_enough_history` |
| `/recommendations/for-you` | Hybrid item-to-item + content (0.5) | cold start, `fallback_popular` |
| `/recommendations/similar` | Text, category, unit price, labels and nutriscore, without other formats of the same product | |
| `POST /recommendations/rerank` | Usual products first | order unchanged |

Cold start: what villagers with the same declared diets, allergens and favorite categories buy, then popularity (best cold start model, see `src-ai/discovery/README.md`).

Also `POST /villagers` (201, or 200 if it exists), `PUT /villagers/{id}/preferences`, `DELETE /villagers/{id}` (204),
`POST /events` (202) and `GET /health`.

## Rules and choices

- **Every list:** no declared allergen, no product with an empty (unknown) allergen field for allergic villagers,
  no out-of-stock product, no product the villager dismissed ("Not for me"). Filtering happens before cutting at `limit`.
- **Similar / replace:** products must carry the villager's diets (a vegan product also counts as vegetarian).
  `context=out_of_stock|allergen` gives `feature: replace`; the old name `reason` still works (D-002).
- **Consent false:** personalized routes return popular products with `fallback_popular`.
- **`limit`:** 1 to 10; default is the villager's `max_suggestions`, else 5.
- **Scores:** buy again and similar return the model's probability / similarity; ranking-only models get
  1 for the first product, then evenly down.
- **Errors:** `{"error", "message"}` as in the contract; an unexpected bug answers `500 internal_error`.
- **Bodies:** every request and response body is a Pydantic model (`schemas.py`), shown on `/docs`; an invalid body answers `400 invalid_parameter`.
- **Villager ids:** any unique string (e.g. a Web UUID). The 1000 villagers of `users.csv` must keep their
  `V-xxxx` id, otherwise their purchase history is lost.
- **Deleted villagers** disappear at once; their past orders count in global statistics until the next retraining.
- `PUT /preferences` replaces all preferences: a missing field goes back to its default.
- State (new villagers, preferences, stock, dismissed products, paid orders) is in memory: a restart goes back to the CSV data.

## Events (`POST /events`)

Batch envelope and payloads of CONTRACT.md section 4. The answer is always `202` with `{ "accepted", "rejected" }`:
an invalid event is listed in `rejected` with its reason and does not reject the rest of the batch.

- **Checks:** `event_id`, `type`, `timestamp` and `payload` are required; every event except `stock_changed` needs a
  known `villager_id`; every payload field of the contract table is required and checked (known product ids,
  `quantity` and `rank` at least 1, `source` and `feature` from the contract lists, `items` non-empty with a price
  of at least 0). Reasons read `missing payload field <name>` or `invalid payload field <name>`; `preferences_updated`
  gives the same messages as `PUT /preferences`.
- **Applied once:** an `event_id` already received is accepted again but not applied twice.

| Event | Effect |
|---|---|
| `stock_changed` | The product leaves (or comes back to) every list |
| `preferences_updated` | Same as `PUT /villagers/{id}/preferences` |
| `reco_dismissed` | The product is never recommended again to this villager, whatever the feature (`rerank` keeps it: search never removes products) |
| `order_paid` | Kept once per `order_id` for the next retraining; until then a new villager stays on cold start |
| `product_view`, `add_to_cart`, `remove_from_cart`, `search`, `reco_shown`, `reco_clicked` | Checked and accepted, not used by the models yet |

Erasing a villager also removes their dismissed products and paid orders.

## Response times

`python3 src-ai/run_api_benchmark.py` (200 calls per route, no network): median 2.0–6.1 ms, p95 at most 12.2 ms
(for-you and similar are the slowest).

## Tests

`python3 -m pytest test/ai/test_api.py test/ai/test_events.py -v` (models trained on 60 villagers, a few seconds).

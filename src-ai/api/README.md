# Recommendation service (API)

FastAPI implementation of CONTRACT.md section 5, replacing the mock. Models are trained on the full history at start-up.

```bash
pip install -r src-ai/requirements.txt
python3 src-ai/serve.py        # http://localhost:8000/docs (RECO_API_PORT / RECO_API_HOST to change)
```

Loading takes about 15 s; until then routes answer `503 model_not_loaded` and `GET /health` says `loading`.

| Route | Model | Without history |
|---|---|---|
| `/recommendations/popular` | Trending, last 30 days | |
| `/recommendations/usual` | Frequency + recency (half-life 60 days) | cold start, `fallback_popular` |
| `/recommendations/buy-it-again` | Gradient boosting | `empty_not_enough_history` |
| `/recommendations/for-you` | Hybrid item-to-item + content (0.5) | cold start, `fallback_popular` |
| `/recommendations/similar` | TF-IDF on product texts | |
| `POST /recommendations/rerank` | Usual products first | order unchanged |

Also `POST /villagers` (201, or 200 if it exists), `PUT /villagers/{id}/preferences`, `DELETE /villagers/{id}` (204),
`POST /events` (202) and `GET /health`.

## Rules and choices

- **Every list:** no declared allergen, no product with an empty (unknown) allergen field for allergic villagers,
  no out-of-stock product. Filtering happens before cutting at `limit`.
- **Similar / replace:** products must carry the villager's diets (a vegan product also counts as vegetarian).
  `context=out_of_stock|allergen` gives `feature: replace`; the old name `reason` still works (D-002).
- **Consent false:** personalized routes return popular products with `fallback_popular`.
- **`limit`:** 1 to 10; default is the villager's `max_suggestions`, else 5.
- **Scores:** buy again and similar return the model's probability / similarity; ranking-only models get
  1 for the first product, then evenly down.
- **Errors:** `{"error", "message"}` as in the contract; an unexpected bug answers `500 internal_error`.
- **Villager ids:** any unique string (e.g. a Web UUID). The 1000 villagers of `users.csv` must keep their
  `V-xxxx` id, otherwise their purchase history is lost.
- **Deleted villagers** disappear at once; their past orders count in global statistics until the next retraining.
- `PUT /preferences` replaces all preferences: a missing field goes back to its default.
- State (new villagers, preferences, stock) is in memory: a restart goes back to the CSV data.
  `order_paid` events are accepted but only used at the next retraining (a new villager stays on cold start).

## Response times

`python3 src-ai/run_api_benchmark.py` (200 calls per route, no network): median 2.1–6.3 ms, p95 at most 12.8 ms
(for-you and similar are the slowest).

## Tests

`python3 -m pytest test/ai/test_api.py -v` (models trained on 60 villagers, a few seconds).

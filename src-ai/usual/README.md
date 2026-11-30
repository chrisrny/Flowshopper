# Usual products and trending products (person A)

Features: "Your usual products" (`GET /recommendations/usual`) and "Popular on the island" (`GET /recommendations/popular`).
Evaluated with the shared protocol of `src-ai/evaluation/` (same split, same metrics).

## Approaches

| Model | Idea |
|---|---|
| `PopularityRecommender` (baseline) | Products in the most train orders, same list for everyone |
| `TrendingRecommender(30)` | Products in the most orders over the last 30 days, same list for everyone |
| `FrequencyRecommender()` | For each villager, products ranked by the number of their orders that contain them |
| `FrequencyRecommender(half_life_days=h)` | Same, but each purchase is weighted by `0.5 ** (age_in_days / h)`: an old purchase counts less |

Personal lists are completed with the popularity ranking when the villager has bought fewer than k products (cold start included). Ties are broken by global popularity, then by product id.

The half-life is chosen on the **validation split** (inside the train set, cutoff 2026-08-01), never on the test set: the candidate with the best NDCG@5 wins (60 days; 30 days is within 0.001).

## Results (test set, k = 5)

| Model | Precision | Recall | NDCG | HitRate | Coverage |
|---|---|---|---|---|---|
| Popularity (baseline) | 0.1647 | 0.0444 | 0.1732 | 0.5685 | 0.0056 |
| Trending 30 days | 0.1685 | 0.0450 | 0.1758 | 0.5846 | 0.0056 |
| Frequency | 0.7700 | 0.2139 | 0.7828 | 0.9475 | 0.5413 |
| Frequency + recency (60 days) | **0.7919** | **0.2199** | **0.7985** | **0.9486** | 0.5580 |

Precision@5 of both personal models was computed a second time by an independent plain-Python script: identical.

- About 4 of the 5 recommended products are in the villager's next basket, versus fewer than 1 for the baseline: villagers mostly buy the same products again.
- Recency adds a small gain, mostly for villagers with 15+ orders (NDCG 0.821 → 0.844).
- Cold start villagers (52) get the popularity list: no gain, as expected (handled by person B).
- Trending barely beats the baseline; it is meant for "Popular on the island", not for usual products.

## Reasons

`recommend_with_reasons(user_id, k)` returns `(product_id, reason)` pairs, each reason at most 80 characters:
- "In 8 of your last 10 orders" (counted over the villager's last 10 orders)
- "You bought it before" (bought, but not in the last 10 orders)
- "Bought by 34 villagers in the last 30 days" (trending)
- "Popular with other villagers" (popularity fallback)

## Run

```
python3 src-ai/run_usual.py
python3 -m pytest test/ai
```

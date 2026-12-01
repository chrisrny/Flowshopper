# Buy it again (person A)

Feature: "Buy it again" / "Don't forget…" (`GET /recommendations/buy-it-again`).
A **binary classification**: for each product a villager already bought, will it be in their next basket (1) or not (0)? The k most probable products are recommended.

## Without leakage

- Features (`features.py`) are computed only from past orders: number and share of the villager's orders with the product, days since the last purchase, usual interval between two purchases, "overdue" ratio, recency-weighted count, villager activity, product popularity.
- `fit(train)` builds its own labeled examples **inside train**: features before an inner cutoff one month before the end of train (2026-08-01 for the default split), label = the villager's first basket after it. The test set is never used for training.
- Evaluated with the shared protocol of `src-ai/evaluation/` (cutoff 2026-09-01), plus AUC on every (villager, product) pair of the test villagers.

## Results (test set)

| Model | AUC | Avg. precision | Precision@5 | NDCG@5 |
|---|---|---|---|---|
| Frequency (baseline) | 0.8706 | 0.7211 | 0.7700 | 0.7828 |
| Frequency + recency, 60 days (usual products) | 0.8760 | 0.6995 | 0.7919 | 0.7985 |
| Logistic regression | 0.8971 | 0.7613 | 0.7884 | 0.7967 |
| Gradient boosting | **0.9113** | **0.8011** | **0.8041** | **0.8115** |

55,362 test pairs, 29.2% bought again. Precision@5 of gradient boosting was computed a second time by an independent prototype: identical.

- Both classifiers separate bought-again products better than the frequency baseline (AUC 0.897 and 0.911 vs 0.871).
- For the top-5 list, gradient boosting is the best model; logistic regression is on par with frequency + recency.
- A simple "overdue" rule (rank by days since last purchase / usual interval) was tried in the prototype and was clearly worse (Precision@5 0.59): being overdue only helps when combined with how often the product is bought.
- Cold start villagers (52) get the popularity list: no gain (handled by person B).

## Reasons

`recommend_with_reasons(user_id, k)` returns `(product_id, reason)` pairs (at most 80 characters):
- "You usually buy it every 12 days, last time was 13 days ago"
- "You bought it once, 40 days ago"
- "Popular with other villagers" (popularity fallback)

Days are counted up to the day after the last order the model was trained on. The service will have to count them up to the real current date.

## Run

```
pip install -r src-ai/requirements.txt
python3 src-ai/run_buy_again.py      # about 5 seconds
python3 -m pytest test/ai
```

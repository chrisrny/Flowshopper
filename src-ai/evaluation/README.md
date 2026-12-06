# Shared evaluation protocol (AI team)

Every recommendation feature is compared to the baseline with **this same protocol**: same split, same metrics, same villagers. Do not change it for one feature only; any change applies to everyone (and goes into DECISIONS.md).

## Run

From the repository root (Python 3.10+, pandas, numpy; pytest for the tests):

```
python3 src-ai/run_eval.py                 # split on 2026-09-01, k = 5 and 10
python3 src-ai/run_eval.py --cutoff 2026-08-01 --k 5
python3 -m pytest test/ai
```

## Temporal split

- Cutoff date **T = 2026-09-01**.
- **Train**: every order line dated before T (20,117 orders, 333,853 lines).
- **Test**: for each villager who orders on or after T, their **first** order on or after T, i.e. their next basket (934 villagers, 18,410 products). Later orders are not used.
- 52 test villagers have no order before T: they are real cold start cases.
- No model sees data from after T, so there is no leakage.
- **Beware of "current state" columns**: `stock` in the catalog is today's state, so it is later than T. No model may learn from it (only filter with it when serving). Same caution for `favorite_categories` in users.csv until we know whether it is declared or computed from the whole history.
- To tune hyperparameters, **never look at the test set**: split the train set again with `validation_split(split.train)` (cutoff on 2026-08-01).

## Metrics (per villager, then averaged over the test set)

| Metric | Question it answers |
|---|---|
| Precision@k | Out of the k recommended products, what share is in the basket? (always divided by k) |
| Recall@k | What share of the basket is found in the k products? |
| NDCG@k | Are the good products placed near the top of the list? |
| HitRate@k | Is there at least one good product in the k? |
| Coverage | What share of the 896 catalog products appears at least once in the top-k lists? |

k = 5 is the main metric (default API limit, DECISIONS.md D-003); k = 10 is the maximum limit. Training time (`fit_s`) and recommendation time (`reco_ms`) are measured too.

`by_segment()` splits the results by the villager's number of orders in train: `0 (cold start)`, `1-4`, `5-14`, `15+`.

## Plugging in a model

```python
from evaluation import Recommender, PopularityRecommender, compare, load_orders, load_catalog, load_users, temporal_split

class MyModel(Recommender):
	name = "my_model"

	def fit(self, train, catalog, users):
		# train: DataFrame of the orders before T (order_id, user_id, order_number, order_date, product_id, quantity)
		...
		return self

	def recommend(self, user_id, k):
		# at most k distinct catalog product_id, best first
		# user_id may be unknown in train (cold start)
		return [...]

orders, catalog, users = load_orders(), load_catalog(), load_users()
split = temporal_split(orders)
table, results = compare([PopularityRecommender(), MyModel()], split, catalog, users)
print(table)
print(results[1].by_segment(5))
```

`evaluate()` rejects an invalid output (not a list, more than k products, duplicates, product not in the catalog) with an explicit error. `users_to_eval=[...]` evaluates only a subset of villagers (for example the cold start ones).

## Baseline: popularity

`PopularityRecommender` recommends to everyone the products found in the most train orders (ties broken by id). Results on 2026-11-27:

| k | Precision | Recall | NDCG | HitRate | Coverage |
|---|---|---|---|---|---|
| 5 | 0.1647 | 0.0444 | 0.1732 | 0.5685 | 0.0056 |
| 10 | 0.1441 | 0.0784 | 0.1575 | 0.7944 | 0.0112 |

These numbers were computed a second time by an independent script (plain Python, without this module): identical.

Good to know: 89% of the products in a villager's last basket had already been bought by them before. Approaches based on the villager's own history (usual products, buy it again) should beat this baseline by a wide margin.

## Not covered by this protocol

- The allergen filter (applied by the service, not by the evaluation).
- The binary classification of "Buy it again" (AUC, etc.): to be added if needed, with the same split.
- The subject mentions a protocol "provided in the resources": it was not found (question asked to the supervisors). If it shows up, it replaces this one.

# Flowshopper recommendation system (AI team)

This folder holds the recommendation system of Flowshopper: five features, the shared evaluation protocol,
the allergen filter, and the recommendation service (API) that the website calls.
The interface with the website is described in `CONTRACT.md` (section 5) at the root of the repository.

| Folder | Content | Details |
|---|---|---|
| `evaluation/` | Shared protocol: temporal split, ranking metrics, baseline | [evaluation/README.md](evaluation/README.md) |
| `usual/` | Popular on the island, your usual products | [usual/README.md](usual/README.md) |
| `buy_again/` | Buy it again (binary classification) | [buy_again/README.md](buy_again/README.md) |
| `discovery/` | Similar products, picked for you, cold start | [discovery/README.md](discovery/README.md) |
| `safety/` | Allergen filter | [safety/README.md](safety/README.md) |
| `api/` | Recommendation service (FastAPI) | [api/README.md](api/README.md) |

## Prerequisites

- Python 3.10 or newer (tested with 3.14), about 512 MB of free memory.
- The three data files in `flowshopper_resources/` at the root of the repository
  (`flowshopper_catalog.csv`, `flowshopper_orders.csv`, `flowshopper_users.csv`). Nothing else: no external data and no external AI service.

## Installation

From the root of a fresh clone:

```bash
python3 -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r src-ai/requirements.txt
```

## How to obtain the models

There is no model file to download. Every model is trained from the three CSV files **when the service starts**
(15 to 20 seconds), with fixed seeds, so two machines get the same models. To retrain, restart the service.

## Launch the service

```bash
python3 src-ai/serve.py
```

- URL: `http://localhost:8000` (interactive documentation at `http://localhost:8000/docs`).
- Variables: `RECO_API_PORT` (default `8000`) and `RECO_API_HOST` (default `0.0.0.0`),
  for example `RECO_API_PORT=8001 python3 src-ai/serve.py`.
- `GET /health` answers `loading` while the models are trained, then `ready`.

With Docker, from the repository root (no Python needed on the machine):

```bash
docker compose -f docker-compose.ai.yml up --build
```

The container is marked healthy once `/health` answers `ready`. The Web team can copy the `reco` service of
`docker-compose.ai.yml` into its own compose file; the backend then reaches the service at `http://reco:8000`.

## Reproduce the results

Each script trains the models on the train set and prints the results on the test set (shared protocol).
Most take a few seconds; `run_cold_start.py`, `run_for_you.py` and `run_allergen_check.py` take up to a few minutes.

| Command | What it measures |
|---|---|
| `python3 src-ai/run_eval.py` | Popularity baseline |
| `python3 src-ai/run_usual.py` | Popular and usual products |
| `python3 src-ai/run_buy_again.py` | Buy it again |
| `python3 src-ai/run_similar.py` | Similar products |
| `python3 src-ai/run_for_you.py` | Picked for you |
| `python3 src-ai/run_cold_start.py` | Cold start |
| `python3 src-ai/run_allergen_check.py` | Allergen filter on every model |
| `python3 src-ai/run_api_benchmark.py` | Response time of each API route |

## Tests

```bash
python3 -m pytest test/ai
```

## Evaluation protocol

All features are evaluated the same way (details in [evaluation/README.md](evaluation/README.md)):

- **Temporal split** on 2026-09-01: models learn from the orders before that date, and are tested on the
  **next basket** of each villager after it (934 villagers, 52 of them without any earlier order).
- **Ranking metrics at k = 5** (the default number of suggestions): Precision, Recall, NDCG, HitRate, and
  catalog coverage. k = 10 is also printed.
- Hyperparameters (half-life, hybrid weight) are chosen on a validation split inside the train set, never on the test set.
- The protocol "provided in the resources" was not found, so the AI team wrote this one before any model.

## Results and choices

The baseline is **global popularity** (same 5 products for everyone): Precision@5 **0.165**.
The model in bold is the one used by the service.

| Feature | Approaches compared (Precision@5 on the test set) | Why this choice |
|---|---|---|
| Popular on the island | popularity 0.165, **trending 30 days 0.169** | Same score; trending follows what sells now. |
| Your usual products | popularity 0.165, frequency 0.770, **frequency + recency (60 days) 0.792** | Villagers buy the same products again; recency adds a little. |
| Buy it again | frequency 0.770, logistic regression 0.788, **gradient boosting 0.804** (AUC 0.911 vs 0.871) | Best on both the ranking and the classification metrics; stays quiet below a probability of 0.5. |
| Similar products | same subcategory, TF-IDF on texts, **weighted features** | See below: no purchase history, so other metrics. |
| Picked for you | popular not bought 0.013, content 0.018, item-to-item 0.021, **hybrid 0.024** | Best of the discovery models, almost 2× the fair baseline. |
| Cold start | on all test villagers treated as new: popularity 0.165, favorite categories 0.166, **profile neighbors 0.217** | Best on 934 villagers; on the 52 real new villagers all are equal. |

### Popular and usual products

Details in [usual/README.md](usual/README.md). Popularity counts distinct orders, not quantities, so a product
bought 3 at a time does not count 3 times. A purchase loses half its weight every 60 days in "usual products".

### Buy it again

Details in [buy_again/README.md](buy_again/README.md). Training examples are built inside the train set
(features before an inner cutoff, label = next basket), so no feature sees the future. Classes are imbalanced
(29 % bought again), which is why AUC and average precision are reported next to Precision@5.
The predicted probabilities are calibrated (checked on the validation split), so the service only suggests a
product with a probability of at least 0.5, and returns an empty list (`empty_low_confidence`) when none passes.

### Similar products

Details and examples in [discovery/README.md](discovery/README.md). This feature only uses the catalog, never the purchase history, so it cannot be scored on baskets.
`run_similar.py` checks what matters for the villager, over every product of the catalog:

| Model | Other format of the same product | Same subcategory | Median unit price ratio | Coverage |
|---|---|---|---|---|
| Same subcategory (baseline) | 0.63 % | 100 % | 1.92 | 10.7 % |
| TF-IDF on name and description | 5.83 % | 85.56 % | 1.24 | 99.8 % |
| **Weighted features** (text, subcategory, unit price, labels, Nutri-Score) | **0.00 %** | 99.98 % | **1.17** | 99.7 % |

- The same product in another size is never suggested.
- The weighted model stays in the same kind of product, with a closer price, and uses almost the whole catalog.
- The service also keeps only products that respect the villager's diets and allergens, and are in stock.

### Picked for you

Details in [discovery/README.md](discovery/README.md). Hybrid of a **collaborative** part (item-to-item: products often in the same baskets) and a **content** part
(TF-IDF similarity to the products the villager bought), each scaled to [0, 1] and added with weight 0.5
(chosen on the validation split among 0.25, 0.5, 0.75).

| Model (k = 5) | Precision | NDCG | HitRate | Coverage |
|---|---|---|---|---|
| Popularity | 0.165 | 0.173 | 0.569 | 0.6 % |
| Popularity, products not bought yet | 0.013 | 0.013 | 0.058 | 1.9 % |
| Content (TF-IDF) | 0.018 | 0.019 | 0.084 | 44.3 % |
| Item-to-item | 0.021 | 0.024 | 0.097 | 12.4 % |
| **Hybrid (weight 0.5)** | **0.024** | **0.026** | **0.110** | 25.5 % |

- This feature only suggests products the villager **has never bought**. Plain popularity scores higher because
  it suggests products the villager already buys, which is the job of "usual products". The fair baseline is
  popularity **without the products already bought**: the hybrid almost doubles it.
- Scores are low because 89 % of a basket is made of products bought before: there are few new products to find.
- The hybrid is not just the bestsellers: its lists cover 25.5 % of the catalog, against 1.9 % for the fair baseline.

### Cold start

Details in [discovery/README.md](discovery/README.md). A villager without history gets what villagers with the
**same declared diets, allergens and favorite categories** buy (profile neighbors), then island-wide popularity.
It uses only what the villager declared, never their own history.

| Model (k = 5) | Precision, 52 new villagers | Precision, 934 villagers treated as new | NDCG, 934 villagers |
|---|---|---|---|
| Popularity | 0.058 | 0.165 | 0.173 |
| Favorite categories | 0.062 | 0.166 | 0.185 |
| **Profile neighbors** | 0.058 | **0.217** | **0.228** |

- Only 52 test villagers really have no history: there, the three models are within a few correct products, which is noise.
- Since none of these models reads the villager's history, every test villager can be scored as if new.
  On these 934 villagers, profile neighbors is clearly ahead.
- `buy it again` returns an empty list for new villagers (`empty_not_enough_history`): suggesting nothing is better than guessing.

## Rules applied to every recommendation

- **Allergens:** a product containing a declared allergen is never recommended; an empty allergen field
  counts as unknown, so unsafe for allergic villagers. Checked on every model: 0 unsafe product, for a
  Precision@5 cost of at most 0.018 ([safety/README.md](safety/README.md)).
- **Stock:** out-of-stock products are removed, using the `stock_changed` events of the website.
- **Reasons:** every recommendation has a short reason, at most 80 characters, for example
  "In 8 of your last 10 orders" or "You usually buy it every 12 days, last time was 13 days ago".
- **Consent:** without personalization consent, the villager gets the popular products.
- **Honesty:** products are ranked for the villager only; no model uses margins or what earns Nook more bells.
- **Response time:** median 2 to 6 ms per route, p95 at most 12.2 ms ([api/README.md](api/README.md)).

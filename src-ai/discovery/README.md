# Discovery features (person B)

Features: "Picked for you" (`GET /recommendations/for-you`), cold start (same endpoints, `status: fallback_popular`) and "Similar products" (`GET /recommendations/similar`).
Evaluated with the shared protocol of `src-ai/evaluation/` (same split, same metrics). Every model can be wrapped by `safety.SafeRecommender` for the allergen rule.

## Cold start

Run: `python3 src-ai/run_cold_start.py` (about 1 second).

| Model | Idea |
|---|---|
| `PopularityRecommender` (baseline) | Products in the most train orders, same list for everyone |
| `ColdStartRecommender` | Most bought products of the villager's declared favorite categories, then popularity |
| `ProfileNeighborsRecommender` | What villagers with the same declared diets, allergens and favorite categories buy (Jaccard similarity of profiles, each neighbor weighted by the share of their orders containing the product), then popularity |

None of them reads the villager's own history: only what the villager declared.

### Results (test set, k = 5)

Villagers without any order before the cutoff (52):

| Model | Precision | Recall | NDCG | HitRate | Coverage |
|---|---|---|---|---|---|
| Popularity (baseline) | 0.0577 | 0.0395 | 0.0594 | 0.2308 | 0.0056 |
| Favorite categories | **0.0615** | 0.0408 | **0.0639** | **0.2500** | 0.0446 |
| Profile neighbors | 0.0577 | **0.0416** | 0.0581 | 0.2115 | 0.0257 |

Every test villager treated as new (934), since none of the models uses their history:

| Model | Precision | Recall | NDCG | HitRate | Coverage |
|---|---|---|---|---|---|
| Popularity (baseline) | 0.1647 | 0.0444 | 0.1732 | 0.5685 | 0.0056 |
| Favorite categories | 0.1657 | 0.0442 | 0.1846 | 0.5921 | 0.0502 |
| Profile neighbors | **0.2167** | **0.0590** | **0.2280** | **0.6606** | 0.0714 |

- With only 52 real cold start villagers, the three models are within one or two hits of each other: the difference is noise.
- On the 934 villagers, profile neighbors is clearly ahead (NDCG@5 +0.055 over the baseline): declared diets and allergens say a lot about what a villager buys.
- Both personalized models also cover far more of the catalog than the baseline (5 products for everyone).

### Reasons

- "Popular in your favorite category: Bakery" (favorite categories)
- "Popular with villagers who share your preferences" (profile neighbors)
- "Popular with other villagers" (popularity fallback)

## Picked for you

Run: `python3 src-ai/run_for_you.py` (about 30 seconds).

| Model | Idea |
|---|---|
| `PopularityRecommender` (baseline) | Same list for everyone |
| `ItemToItemRecommender` | Products often bought with the villager's products (normalized co-purchases), never a product they already bought |
| `ContentRecommender` | Products closest to the TF-IDF profile (name and description) of the villager's purchases |
| `HybridForYouRecommender(w)` | `w * item-to-item + (1 - w) * content`, `w` chosen on the validation split (0.5) |

### Results (test set, k = 5)

| Model | NDCG | HitRate |
|---|---|---|
| Popularity (baseline) | **0.173** | **0.57** |
| Item-to-item | 0.024 | 0.10 |
| Content | 0.019 | 0.08 |
| Hybrid (0.5) | 0.026 | 0.11 |

The baseline wins: test baskets are mostly products bought again, while "Picked for you" only suggests products the villager never bought. The protocol rewards repeat purchases, which are covered by "Your usual products" and "Buy it again"; among the discovery models, the hybrid is the best.

# Discovery features (person B)

Features: "Picked for you" (`GET /recommendations/for-you`), cold start (same endpoints, `status: fallback_popular`) and "Similar products" (`GET /recommendations/similar`).
Evaluated with the shared protocol of `src-ai/evaluation/` (same split, same metrics). Every model can be wrapped by `safety.SafeRecommender` for the allergen rule.

## Cold start

Run: `python3 src-ai/run_cold_start.py` (about 20 seconds).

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

### Quality by number of orders

`python3 src-ai/run_cold_start.py` also scores every test villager by their number of train orders (k = 5). `hybrid` is `HybridForYouRecommender(0.5)`, which falls back on popularity without history.

| Orders | Villagers | Model | NDCG | HitRate | Coverage |
|---|---|---|---|---|---|
| 0 | 52 | Popularity | 0.0594 | 0.2308 | 0.0056 |
| 0 | 52 | Favorite categories | 0.0639 | 0.2500 | 0.0446 |
| 0 | 52 | Profile neighbors | 0.0581 | 0.2115 | 0.0257 |
| 0 | 52 | Hybrid (0.5) | 0.0594 | 0.2308 | 0.0056 |
| 1 | 18 | Popularity | 0.1618 | 0.7222 | 0.0056 |
| 1 | 18 | Favorite categories | 0.1311 | 0.5556 | 0.0279 |
| 1 | 18 | Profile neighbors | 0.1737 | 0.6667 | 0.0179 |
| 1 | 18 | Hybrid (0.5) | 0.0711 | 0.2222 | 0.0759 |
| 2 | 11 | Popularity | 0.2295 | 0.7273 | 0.0056 |
| 2 | 11 | Favorite categories | 0.1435 | 0.4545 | 0.0234 |
| 2 | 11 | Profile neighbors | 0.2621 | 0.7273 | 0.0190 |
| 2 | 11 | Hybrid (0.5) | 0.0892 | 0.3636 | 0.0413 |
| 3-4 | 34 | Popularity | 0.1162 | 0.3824 | 0.0056 |
| 3-4 | 34 | Favorite categories | 0.1116 | 0.4118 | 0.0335 |
| 3-4 | 34 | Profile neighbors | 0.1902 | 0.5294 | 0.0335 |
| 3-4 | 34 | Hybrid (0.5) | 0.0749 | 0.2941 | 0.0837 |
| 5-9 | 73 | Popularity | 0.2047 | 0.6986 | 0.0056 |
| 5-9 | 73 | Favorite categories | 0.2004 | 0.6575 | 0.0502 |
| 5-9 | 73 | Profile neighbors | 0.2941 | 0.7808 | 0.0335 |
| 5-9 | 73 | Hybrid (0.5) | 0.0102 | 0.0548 | 0.1272 |
| 10+ | 746 | Popularity | 0.1801 | 0.5818 | 0.0056 |
| 10+ | 746 | Favorite categories | 0.1967 | 0.6206 | 0.0502 |
| 10+ | 746 | Profile neighbors | 0.2359 | 0.6850 | 0.0636 |
| 10+ | 746 | Hybrid (0.5) | 0.0205 | 0.0925 | 0.2121 |

### When to leave cold start

- Declared preferences (profile neighbors) stay ahead of popularity in almost every bucket, so they are the fallback up to the switch.
- The hybrid with no history is the popularity list (same numbers at 0 orders). Once the villager has orders, it recommends other products: its coverage grows with the history (0.04 at 2 orders, 0.08 at 3-4, 0.13 at 5-9, 0.21 at 10+) while profile neighbors stay between 0.02 and 0.06.
- Buckets 1 and 2 hold 18 and 11 villagers: too few to conclude, a few hits move the numbers. From 3 orders the history is usually enough to personalize (the buckets are larger and coverage is at least twice as high).
- Recommendation: fall back on cold start (profile neighbors) up to 2 orders, switch to `for-you` from 3 orders. The service still switches at the first order, as CONTRACT.md says ("cold-start strategies until they have orders"); moving the threshold needs a contract change.
- Caveat: the protocol rewards repeat purchases (see below), so NDCG alone favors the cold start models in every bucket. The threshold is a product choice backed by coverage and sample sizes, not by an NDCG gain.

### Reasons

- "Popular in your favorite category: Bakery" (favorite categories)
- "Popular with villagers who share your preferences" (profile neighbors)
- "Popular with other villagers" (popularity fallback)

## Picked for you

Run: `python3 src-ai/run_for_you.py` (about 1 minute).

| Model | Idea |
|---|---|
| `PopularityRecommender` (baseline) | Same list for everyone |
| `ItemToItemRecommender` | Products often bought with the villager's products (normalized co-purchases), never a product they already bought |
| `ContentRecommender` | Products closest to the TF-IDF profile (name and description) of the villager's purchases |
| `HybridForYouRecommender(w)` | `w * item-to-item + (1 - w) * content`, `w` chosen on the validation split (0.5) |

### User-product matrix

- Rows are villagers, columns are the 896 catalog products; a cell counts the distinct train orders of the villager that contain the product (quantities are ignored, like in the popularity baseline).
- Only orders before the cutoff (2026-09-01) are used: 20,117 orders, 333,853 lines. No model sees the test basket.
- The matrix is sparse and used in two ways: co-purchases between products (item-to-item), and the villager's row as weights over the TF-IDF vectors (content).
- Products already bought are excluded from the recommendations, so the models never repeat the usual products.
- `w` is chosen on a validation split inside train (cutoff 2026-08-01): NDCG@5 is 0.0254 for 0.25, 0.0319 for 0.5 and 0.0290 for 0.75.

### Results (test set, k = 5)

| Model | Precision | Recall | NDCG | HitRate | Coverage | Popularity overlap@5 |
|---|---|---|---|---|---|---|
| Popularity (baseline) | **0.1647** | **0.0444** | **0.1732** | **0.5685** | 0.0056 | 1.0000 |
| Item-to-item | 0.0212 | 0.0069 | 0.0235 | 0.0974 | 0.1239 | 0.4188 |
| Content | 0.0178 | 0.0062 | 0.0187 | 0.0835 | **0.4431** | 0.0591 |
| Hybrid (0.5) | 0.0238 | 0.0081 | 0.0256 | 0.1103 | 0.2545 | 0.2180 |

`Popularity overlap@5` is the mean share of a model's top-5 that is also in the popularity top-5.

The baseline wins: test baskets are mostly products bought again, while "Picked for you" only suggests products the villager never bought. The protocol rewards repeat purchases, which are covered by "Your usual products" and "Buy it again".

Among the discovery models, the hybrid is the best on accuracy, and it is far from the popularity list (22 % overlap) while covering 25 % of the catalog against 0.6 % for the baseline. Content alone covers the most (44 %) and almost never repeats the popular products (6 % overlap), at the cost of accuracy.

## Similar products

Run: `python3 src-ai/run_similar.py` (a few seconds).

| Model | Idea |
|---|---|
| `SimilarProductsBaseline` | Other products of the same subcategory, by id |
| `TfidfSimilarProducts` | Cosine similarity of TF-IDF vectors of name and description |
| `FeatureSimilarProducts` | Weighted mix of text, subcategory, unit price, labels and nutriscore, without the other formats of the same product |

### Features and encoding

Every signal is a similarity in [0, 1], so the score is in [0, 1] too.

| Feature | Encoding | Default weight |
|---|---|---|
| `text` | TF-IDF cosine on the name (brand and size removed) and the description | 0.40 |
| `subcategory` | 1.0 same subcategory, 0.3 same category only, 0.0 otherwise | 0.30 |
| `unit_price` | `exp(-abs(log(p1 / p2)))` on `unit_price_bells`, only if `unit_price_basis` is the same and both prices are positive, else 0.0 | 0.15 |
| `labels` | Jaccard on the `labels`, `vegan` also counting as `vegetarian` (CONTRACT.md); 0.0 if neither product has labels | 0.10 |
| `nutrition` | `1 - abs(a - b) / 4` on the nutriscore (A..E = 0..4), 0.0 if one is missing | 0.05 |

- Weights are validated (positive, all five keys) and normalized to sum to 1; a custom dict can be passed to `FeatureSimilarProducts(weights)`.
- Text and subcategory carry 70 % of the score: they define what the product is. A product from another subcategory can still appear if its text is very close.
- Unit price, labels and nutriscore break ties between close products: they are secondary and available only for part of the catalog (317 products have no nutriscore), hence the small weights. The weights are a judgment, not tuned on orders: the protocol has no ground truth for similarity.

### Format variants

`base_product_key(name, brand)` removes the brand and the trailing size or pack indications (`1 kg`, `500 ml`, `pack of 4`, `4-pack`, `6 x 330 ml`). Two products with the same brand and the same key are the same product in different formats (`Arborio rice 1 kg` and `Arborio rice 2 kg`). `FeatureSimilarProducts` never recommends them: they would fill the list with the product the villager is already looking at. 131 products of the catalog share their key with another format. Other brands, and sizes that change the product (`diapers size 4`, `sunscreen spf 30`), are kept.

### Unit price

`price_bells` is the price of the pack: a 2 kg pack always looks more expensive than a 1 kg one. The comparison uses `unit_price_bells`, and only within the same `unit_price_basis` (`per kg`, `per L`, `per piece`): a price per kg and a price per piece are not comparable, so they contribute 0.

### Results (whole catalog, k = 5)

| Model | Format variants | Same subcategory | Median unit price ratio | Coverage |
|---|---|---|---|---|
| Baseline | 0.63 % | 100.00 % | 1.92 | 10.7 % |
| TF-IDF | 5.83 % | 85.56 % | 1.24 | 99.8 % |
| Features | **0.00 %** | 99.98 % | **1.17** | 99.7 % |

- Format variants: share of recommendations that are another format of the source product.
- Median unit price ratio: max/min of the unit prices on the same basis (1 = same price); lower is closer.
- The baseline is close by construction (same subcategory, by id) but only reaches 10.7 % of the catalog and recommends products of a very different price.
- TF-IDF covers the catalog but recommends other formats in 5.8 % of the cases and leaves the subcategory 14 % of the time.
- The feature model combines both: no other format, almost always the same subcategory, the closest unit prices, and a full coverage.

### Examples

Top-5 of `FeatureSimilarProducts` (the script prints the three models side by side):

| Product | Top-5 |
|---|---|
| FS-0295 Arborio rice 1 kg | Arborio rice 1 kg (other brand), Jasmine rice 1 kg, Basmati rice 1 kg, Long grain rice 1 kg, Jasmine rice 2 kg |
| FS-0001 Baguette 1 piece (bakery) | Baguette 1 piece (other brand), Pita bread, Blueberry muffins, White sliced bread, Tortilla wraps |
| FS-0003 Rusks 300 g (vegan) | Rusks 300 g (other brand), Salted crackers, Sesame crackers, Salted crackers (other brand), Wholegrain crackers |
| FS-0014 Blueberry muffins (out of stock) | Chocolate muffins, Blueberry muffins (other brand), Croissants 4, Chocolate muffins (other brand), Croissants 8 |

For FS-0295, TF-IDF puts the 2 kg pack (FS-0296) first and the baseline lists apricot jam; the feature model returns only rice. Example reasons: "Same category, similar description and similar unit price", "Same category, similar unit price and dietary labels". Stock is not used: an out of stock product is still recommended and the API layer decides what to display.

## Dependencies & tests

- `pandas`, `numpy` and `scikit-learn` (TF-IDF, cosine similarity); versions in `src-ai/requirements.txt`.
- Tests: `python3 -m pytest test/ai -v` from the repository root.

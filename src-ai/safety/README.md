# Allergen filter (AI team)

Rule (subject and CONTRACT.md section 5): the service **never** recommends a product that contains an allergen declared by the villager, and a product whose allergens are **unknown** is treated as unsafe for a villager who declared allergies.

## How it works

- `AllergenFilter(catalog, users)` reads the declared allergens of each villager (`flowshopper_users.csv`) and the allergens of each product (`flowshopper_catalog.csv`). Values are checked against the vocabulary of CONTRACT.md section 6.
- `is_safe(villager_id, product_id)`: a villager without declared allergies can get every product; otherwise the product must have known allergens and none of them may be declared by the villager.
- `SafeRecommender(model)` wraps **any** recommender (usual, buy it again, cold start, for you…): it asks the model for 2k, 4k… products, removes the unsafe ones and keeps the order, until it has k safe products. It never fills the list with an unsafe product: a shorter list is returned instead.
- `set_allergens(villager_id, allergens)` updates a villager (for `PUT /villagers/{id}/preferences`), also available on `SafeRecommender`. A new villager (`POST /villagers`) must be added with `set_allergens(id, [])`.
- A villager unknown to the filter raises an error instead of being treated as "no allergy" (the API answers `unknown_villager`).

## Empty allergen field (DECISIONS.md D-004)

603 of the 896 products have an empty `allergens` field and the CSV has no "unknown" marker. By default (`empty_means_unknown=True`) an empty field is read as **unknown, so unsafe** for the 137 villagers who declared allergies, as the subject asks. This includes household, personal care and pet products. If the staff confirm that empty means "no allergen", use `AllergenFilter(..., empty_means_unknown=False)` / `SafeRecommender(model, empty_means_unknown=False)`.

**To update in CONTRACT.md:** section 6 still says the service treats an empty field as "no allergen declared"; this code follows the stricter rule of the subject.

## Check and cost

`python3 src-ai/run_allergen_check.py` (about 1 minute) runs every model with and without the filter, checks every recommendation (k = 10) of the 137 allergic villagers, and measures the cost on Precision@5 (shared protocol):

| Model | Unsafe recs before | After | Precision@5 | Filtered |
|---|---|---|---|---|
| Popularity | 815 | 0 | 0.1647 | 0.1640 |
| Trending 30 days | 815 | 0 | 0.1685 | 0.1666 |
| Usual (frequency + recency) | 800 | 0 | 0.7919 | 0.7743 |
| Buy it again (boosting) | 806 | 0 | 0.8041 | 0.7880 |
| Cold start | 773 | 0 | 0.1657 | 0.1638 |
| Item-to-item | 908 | 0 | 0.0212 | 0.0210 |
| Hybrid (weight 0.5) | 857 | 0 | 0.0238 | 0.0233 |

- Without the filter, about 60% of the 1,370 products shown to allergic villagers would be unsafe or of unknown composition.
- With the filter, none is, and every allergic villager still gets a full list of 10 (each has between 148 and 289 safe products).
- The cost is small: at most 0.018 of Precision@5, because the filter only changes the lists of the 137 allergic villagers.
- Checked a second time with an independent script that reads the CSV files directly (2,740 recommendations with reasons, 0 unsafe).

## Not covered yet

- Diets (`vegetarian`, `vegan`, `gluten_free`) for "Similar products": the contract asks for a diet filter there too.
- Out-of-stock products (`stock_changed` events): to be filtered in the service.

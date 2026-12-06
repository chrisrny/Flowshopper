"""Checks the allergen filter on every model and measures what it costs.

Usage (from the repository root):
	python3 src-ai/run_allergen_check.py
"""
import pandas as pd

from buy_again import BuyAgainClassifier
from discovery.cold_start import ColdStartRecommender
from discovery.for_you import ItemToItemRecommender
from discovery.hybrid import HybridForYouRecommender
from evaluation import PopularityRecommender, compare, load_catalog, load_orders, load_users, temporal_split
from safety import AllergenFilter, SafeRecommender
from usual import FrequencyRecommender, TrendingRecommender

K = 10


def models():
	return [
		PopularityRecommender(), TrendingRecommender(30), FrequencyRecommender(60), BuyAgainClassifier("boosting"),
		ColdStartRecommender(), ItemToItemRecommender(), HybridForYouRecommender(0.5),
	]


def main():
	orders, catalog, users = load_orders(), load_catalog(), load_users()
	split = temporal_split(orders)
	allergen_filter = AllergenFilter(catalog, users)
	allergic = [u for u, a in allergen_filter.villager_allergens.items() if a]
	print(f"{len(allergic)} villagers declared allergies; products with an unknown (empty) allergen field: "
		f"{sum(v is None for v in allergen_filter.product_allergens.values())} of {len(catalog)}")
	sizes = pd.Series([allergen_filter.safe_catalog_size(u) for u in allergic])
	print(f"Safe products per allergic villager: min {sizes.min()}, median {int(sizes.median())}, max {sizes.max()}")

	rows = []
	for raw, safe in zip(models(), [SafeRecommender(m) for m in models()]):
		raw_table, _ = compare([raw], split, catalog, users, ks=(5,))
		safe_table, _ = compare([safe], split, catalog, users, ks=(5,))
		# Safety check on EVERY allergic villager (not only the test set), at k = 10.
		unsafe_before = sum(len(raw.recommend(u, K)) - len(allergen_filter.filter(u, raw.recommend(u, K))) for u in allergic)
		unsafe_after = sum(len(safe.recommend(u, K)) - len(allergen_filter.filter(u, safe.recommend(u, K))) for u in allergic)
		short_lists = sum(len(safe.recommend(u, K)) < K for u in allergic)
		rows.append({
			"model": raw.name,
			"unsafe_before": unsafe_before,
			"unsafe_after": unsafe_after,
			"short_lists": short_lists,
			"precision@5": raw_table["precision"].iloc[0],
			"precision@5_filtered": safe_table["precision"].iloc[0],
		})

	table = pd.DataFrame(rows)
	with pd.option_context("display.width", 140, "display.float_format", "{:.4f}".format):
		print(f"\nUnsafe products recommended to the {len(allergic)} allergic villagers (k = {K}), and cost of the filter:")
		print(table.to_string(index=False))
	if table["unsafe_after"].sum():
		raise SystemExit("FAILED: the filter let unsafe products through")
	print("\nOK: no unsafe product after the filter.")


if __name__ == "__main__":
	main()

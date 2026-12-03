"""Evaluates the cold start approaches with the shared protocol.

Usage (from the repository root):
	python3 src-ai/run_cold_start.py
"""
import pandas as pd

from discovery.cold_start import ColdStartRecommender, ProfileNeighborsRecommender
from evaluation import PopularityRecommender, compare, load_catalog, load_orders, load_users, temporal_split


def main():
	orders, catalog, users = load_orders(), load_catalog(), load_users()
	split = temporal_split(orders)
	print("Split:", split.describe())

	cold = [u for u in split.test_baskets if split.n_train_orders[u] == 0]
	models = [PopularityRecommender(), ColdStartRecommender(), ProfileNeighborsRecommender()]
	with pd.option_context("display.width", 140, "display.float_format", "{:.4f}".format):
		table, _ = compare(models, split, catalog, users, users_to_eval=cold)
		print(f"\nTest results, villagers without history ({len(cold)}):")
		print(table.to_string(index=False))

		# None of these models reads the villager's own history, so every test
		# villager can be scored as if new: more villagers, steadier numbers.
		table, _ = compare(models, split, catalog, users)
		print(f"\nTest results, every test villager treated as new ({len(split.test_baskets)}):")
		print(table.to_string(index=False))

	example = sorted(cold)[0]
	print(f"\nExample for {example}:")
	for product_id, reason in models[-1].recommend_with_reasons(example, 5):
		print(f"  {product_id}: {reason}")


if __name__ == "__main__":
	main()

"""Evaluates the "usual products" approaches with the shared protocol.

Usage (from the repository root):
	python3 src-ai/run_usual.py
"""
import pandas as pd

from evaluation import PopularityRecommender, compare, load_catalog, load_orders, load_users, temporal_split
from usual import FrequencyRecommender, TrendingRecommender, tune_half_life


def main():
	orders, catalog, users = load_orders(), load_catalog(), load_users()
	split = temporal_split(orders)
	print("Split:", split.describe())

	best, validation = tune_half_life(split.train, catalog, users)
	with pd.option_context("display.width", 140, "display.float_format", "{:.4f}".format):
		print("\nHalf-life tuning (validation split, k = 5):")
		print(validation[["half_life_days", "precision", "recall", "ndcg", "hit_rate"]].to_string(index=False))
		print(f"Chosen half-life: {best} days")

		models = [PopularityRecommender(), TrendingRecommender(30), FrequencyRecommender(), FrequencyRecommender(best)]
		table, results = compare(models, split, catalog, users)
		print("\nTest results:")
		print(table.to_string(index=False))
		for r in results[2:]:
			print(f"\nBy profile ({r.name}, k = 5):")
			print(r.by_segment(5).to_string(index=False))

	example = sorted(split.test_baskets)[0]
	print(f"\nExample for {example}:")
	for product_id, reason in models[3].recommend_with_reasons(example, 5):
		print(f"  {product_id}: {reason}")


if __name__ == "__main__":
	main()

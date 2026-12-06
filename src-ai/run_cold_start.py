"""Evaluates the cold start approaches with the shared protocol.

Usage (from the repository root):
	python3 src-ai/run_cold_start.py
"""
import pandas as pd

from discovery.hybrid import HybridForYouRecommender
from discovery.cold_start import ColdStartRecommender, ProfileNeighborsRecommender
from evaluation import PopularityRecommender, compare, evaluate, load_catalog, load_orders, load_users, temporal_split
from evaluation.metrics import catalog_coverage

K = 5
BUCKETS = [(0, 0, "0"), (1, 1, "1"), (2, 2, "2"), (3, 4, "3-4"), (5, 9, "5-9"), (10, None, "10+")]


def by_order_count(models, split, catalog, users):
	"""NDCG, hit rate and coverage at k by number of train orders of the villager."""
	rows = []
	for model in models:
		result = evaluate(model, split, catalog, users, ks=(K,))
		per_user = result.per_user
		for low, high, label in BUCKETS:
			mask = (per_user["n_train_orders"] >= low) & (per_user["n_train_orders"] <= (high if high is not None else 10 ** 9))
			part = per_user[mask]
			if part.empty:
				continue
			recs = [model.recommend(user_id, K) for user_id in part["user_id"]]
			rows.append({
				"orders": label,
				"villagers": len(part),
				"model": result.name,
				"ndcg": part["ndcg"].mean(),
				"hit_rate": part["hit_rate"].mean(),
				"coverage": catalog_coverage(recs, len(catalog), K),
			})
	return pd.DataFrame(rows)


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

	history_models = models + [HybridForYouRecommender(0.5)]
	table = by_order_count(history_models, split, catalog, users)
	table["orders"] = pd.Categorical(table["orders"], [label for _, _, label in BUCKETS], ordered=True)
	table["model"] = pd.Categorical(table["model"], [m.name for m in history_models], ordered=True)
	table = table.sort_values(["orders", "model"])
	with pd.option_context("display.width", 140, "display.float_format", "{:.4f}".format):
		print(f"\nQuality by number of train orders (k = {K}):")
		print(table.to_string(index=False))

	example = sorted(cold)[0]
	print(f"\nExample for {example}:")
	for product_id, reason in models[-1].recommend_with_reasons(example, 5):
		print(f"  {product_id}: {reason}")


if __name__ == "__main__":
	main()

"""Evaluates the "Chosen for you" approaches with the shared protocol.

Usage (from the repository root):
	python3 src-ai/run_for_you.py
"""
import pandas as pd

from discovery.for_you import ItemToItemRecommender
from discovery.hybrid import ContentRecommender, HybridForYouRecommender, tune_weight
from evaluation import PopularityRecommender, Recommender, compare, load_catalog, load_orders, load_users, temporal_split


class NotBoughtPopularityRecommender(Recommender):
	"""Fair baseline for discovery: the most popular products the villager has never bought."""

	name = "popularity_not_bought"

	def fit(self, train, catalog, users):
		self.popularity = PopularityRecommender().fit(train, catalog, users)
		self.purchases = {user_id: set(products) for user_id, products in train.groupby("user_id")["product_id"]}
		return self

	def recommend(self, user_id, k):
		purchases = self.purchases.get(user_id, set())
		return [product_id for product_id in self.popularity.ranking if product_id not in purchases][:k]


def main():
	orders, catalog, users = load_orders(), load_catalog(), load_users()
	split = temporal_split(orders)
	print("Split:", split.describe())

	best, validation = tune_weight(split.train, catalog, users)
	with pd.option_context("display.width", 140, "display.float_format", "{:.4f}".format):
		print("\nWeight tuning (validation split, k = 5):")
		print(validation[["weight", "precision", "recall", "ndcg", "hit_rate"]].to_string(index=False))
		print(f"Chosen weight: {best}")

		models = [PopularityRecommender(), NotBoughtPopularityRecommender(), ItemToItemRecommender(), ContentRecommender(), HybridForYouRecommender(best)]
		table, results = compare(models, split, catalog, users)
		print("\nTest results:")
		print(table.to_string(index=False))

		popular = set(models[0].recommend(sorted(split.test_baskets)[0], 5))
		overlaps = []
		for model in models:
			shares = [len(popular & set(model.recommend(u, 5))) / 5 for u in split.test_baskets]
			overlaps.append({"model": model.name, "popularity_overlap@5": sum(shares) / len(shares)})
		summary = table[table["k"] == 5][["model", "coverage"]].merge(pd.DataFrame(overlaps), on="model")
		print("\nCatalog coverage and overlap with the popularity top-5 (k = 5):")
		print(summary.to_string(index=False))
		print(f"\nBy profile ({results[-1].name}, k = 5):")
		print(results[-1].by_segment(5).to_string(index=False))

	example = sorted(split.test_baskets)[0]
	print(f"\nExample for {example}:")
	for product_id, reason in models[-1].recommend_with_reasons(example, 5):
		print(f"  {product_id}: {reason}")


if __name__ == "__main__":
	main()

"""Shared baseline: global popularity.

Recommends to everyone the products found in the largest number of train
orders. Same list for every villager: this is the reference every
approach must beat.
"""
from .protocol import Recommender


class PopularityRecommender(Recommender):
	name = "popularity"

	def fit(self, train, catalog, users):
		# Number of distinct orders containing the product (quantity does
		# not count: 3 apples in one order = 1).
		counts = train.drop_duplicates(["order_id", "product_id"]).groupby("product_id").size()
		# Ties broken by product id: deterministic result.
		ranked = counts.reset_index(name="n").sort_values(["n", "product_id"], ascending=[False, True])
		self.ranking = ranked["product_id"].tolist()
		self.counts = counts.to_dict()
		return self

	def recommend(self, user_id, k):
		return self.ranking[:k]

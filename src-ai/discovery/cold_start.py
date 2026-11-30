"""Recommendations for villagers without a purchase history."""
from evaluation import PopularityRecommender, Recommender


class ColdStartRecommender(Recommender):
	"""Falls back to island-wide popularity for a new villager."""

	name = "cold_start_popularity"

	def fit(self, train, catalog, users):
		self.popularity = PopularityRecommender().fit(train, catalog, users)
		return self

	def recommend(self, user_id, k):
		return self.popularity.recommend(user_id, k)

	def reason(self, product_id):
		if product_id not in self.popularity.counts:
			raise ValueError(f"unknown recommended product: {product_id}")
		return "Popular with other villagers"

	def recommend_with_reasons(self, user_id, k):
		return [(product_id, self.reason(product_id)) for product_id in self.recommend(user_id, k)]

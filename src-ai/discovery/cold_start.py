"""Recommendations for villagers without a purchase history."""
from evaluation import PopularityRecommender, Recommender


class ColdStartRecommender(Recommender):
	"""Uses stated favorite categories, then island-wide popularity."""

	name = "cold_start_preferences"

	def fit(self, train, catalog, users):
		self.popularity = PopularityRecommender().fit(train, catalog, users)
		if "favorite_categories" in users:
			self.user_categories = {
				row.user_id: [category for category in str(row.favorite_categories).split("|") if category]
				for row in users[["user_id", "favorite_categories"]].itertuples(index=False)
			}
		else:
			self.user_categories = {}

		self.product_categories = catalog.set_index("id")["subcategory"].to_dict()
		lines = train.drop_duplicates(["order_id", "product_id"])
		counts = (
			lines.merge(catalog[["id", "subcategory"]], left_on="product_id", right_on="id")
			.groupby(["subcategory", "product_id"]).size().reset_index(name="orders")
			.sort_values(["subcategory", "orders", "product_id"], ascending=[True, False, True])
		)
		self.category_rankings = {
			category: group["product_id"].tolist()
			for category, group in counts.groupby("subcategory")
		}
		return self

	def recommend(self, user_id, k):
		recs = []
		for category in self.user_categories.get(user_id, []):
			for product_id in self.category_rankings.get(category, []):
				if product_id not in recs:
					recs.append(product_id)
					if len(recs) == k:
						return recs

		return recs + [product_id for product_id in self.popularity.recommend(user_id, k) if product_id not in recs][:k - len(recs)]

	def reason(self, user_id, product_id):
		if product_id not in self.popularity.counts:
			raise ValueError(f"unknown recommended product: {product_id}")
		if self.product_categories[product_id] in self.user_categories.get(user_id, []):
			return f"Popular in your favorite category: {self.product_categories[product_id]}"
		return "Popular with other villagers"

	def recommend_with_reasons(self, user_id, k):
		return [(product_id, self.reason(user_id, product_id)) for product_id in self.recommend(user_id, k)]

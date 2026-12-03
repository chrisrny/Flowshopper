"""Recommendations for villagers without a purchase history."""
import numpy as np

from evaluation import PopularityRecommender, Recommender

PROFILE_COLUMNS = {"declared_diets": "diet", "declared_allergens": "allergen", "favorite_categories": "category"}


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


class ProfileNeighborsRecommender(Recommender):
	"""Recommends what villagers with the same declared profile buy.

	The profile is the set of declared diets, allergens and favorite
	categories. Neighbors are weighted by Jaccard similarity of profiles and
	each neighbor counts as much as any other, whatever their number of orders.
	"""

	name = "cold_start_profile_neighbors"

	def fit(self, train, catalog, users):
		self.popularity = PopularityRecommender().fit(train, catalog, users)
		self.profiles = {
			row["user_id"]: {
				f"{prefix}:{value}"
				for column, prefix in PROFILE_COLUMNS.items() if column in users
				for value in str(row[column]).split("|") if value
			}
			for _, row in users.iterrows()
		}

		lines = train.drop_duplicates(["order_id", "product_id"])
		share = lines.groupby(["user_id", "product_id"]).size() / lines.groupby("user_id")["order_id"].nunique()
		matrix = share.unstack(fill_value=0.0)
		self.neighbors = {user_id: i for i, user_id in enumerate(matrix.index)}
		self.products = np.array(matrix.columns)
		self.shares = matrix.to_numpy()

		self.tokens = sorted(set().union(*self.profiles.values()))
		self.neighbor_tokens = np.array([self._encode(self.profiles.get(v, set())) for v in self.neighbors], dtype=float).reshape(len(self.neighbors), len(self.tokens))
		return self

	def _encode(self, profile):
		return [token in profile for token in self.tokens]

	def scores(self, user_id):
		"""Score of every product for the villager (all zero without neighbor)."""
		profile = self.profiles.get(user_id, set())
		if not profile:
			return np.zeros(len(self.products))
		common = self.neighbor_tokens @ np.array(self._encode(profile), dtype=float)
		union = self.neighbor_tokens.sum(axis=1) + len(profile) - common
		weights = common / union
		if user_id in self.neighbors:
			# The villager's own history is not a cold start signal.
			weights[self.neighbors[user_id]] = 0.0
		return weights @ self.shares

	def recommend(self, user_id, k):
		scores = self.scores(user_id)
		order = np.lexsort((self.products, -scores))
		recs = [str(self.products[i]) for i in order[:k] if scores[i] > 0]
		return recs + [p for p in self.popularity.ranking if p not in recs][:k - len(recs)]

	def recommend_with_reasons(self, user_id, k):
		scores = dict(zip(self.products, self.scores(user_id)))
		return [
			(p, "Popular with villagers who share your preferences" if scores.get(p, 0) > 0 else "Popular with other villagers")
			for p in self.recommend(user_id, k)
		]

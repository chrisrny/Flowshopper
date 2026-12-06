"""Item-to-item collaborative recommendations for "Chosen for you"."""
from collections import defaultdict
from math import sqrt

from evaluation import PopularityRecommender, Recommender


class ItemToItemRecommender(Recommender):
	"""Suggests products often bought with the villager's past products."""

	name = "item_to_item"

	def fit(self, train, catalog, users):
		self.popularity = PopularityRecommender().fit(train, catalog, users)
		lines = train.drop_duplicates(["order_id", "product_id"])
		product_orders = lines.groupby("product_id")["order_id"].nunique().to_dict()
		cooccurrences = defaultdict(int)
		for _, products in lines.groupby("order_id")["product_id"]:
			products = sorted(set(products))
			for source in products:
				for candidate in products:
					if source != candidate:
						cooccurrences[source, candidate] += 1

		neighbors = defaultdict(list)
		for (source, candidate), count in cooccurrences.items():
			neighbors[source].append((candidate, count / sqrt(product_orders[source] * product_orders[candidate])))
		self.neighbors = {
			product_id: sorted(items, key=lambda item: (-item[1], -self.popularity.counts[item[0]], item[0]))
			for product_id, items in neighbors.items()
		}
		self.purchases = {user_id: set(products) for user_id, products in lines.groupby("user_id")["product_id"]}
		self.scores = {user_id: self._scores(products) for user_id, products in self.purchases.items()}
		return self

	def _scores(self, purchases):
		scores = defaultdict(float)
		for product_id in purchases:
			for candidate, score in self.neighbors.get(product_id, []):
				if candidate not in purchases:
					scores[candidate] += score
		return scores

	def recommend(self, user_id, k):
		purchases = self.purchases.get(user_id, set())
		scores = self.scores.get(user_id, {})
		recs = sorted(scores, key=lambda product_id: (-scores[product_id], -self.popularity.counts[product_id], product_id))[:k]
		if len(recs) < k:
			recs += [product_id for product_id in self.popularity.ranking if product_id not in purchases and product_id not in recs][:k - len(recs)]
		return recs

	def reason(self, user_id, product_id):
		if product_id in self.scores.get(user_id, {}):
			return "Often bought with products in your past orders"
		return "Popular with other villagers"

	def recommend_with_reasons(self, user_id, k):
		return [(product_id, self.reason(user_id, product_id)) for product_id in self.recommend(user_id, k)]

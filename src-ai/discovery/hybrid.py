"""Content-based and hybrid recommendations for "Chosen for you"."""
from collections import defaultdict

import numpy as np
from sklearn.metrics.pairwise import cosine_similarity

from evaluation import PopularityRecommender, Recommender, compare
from evaluation.split import validation_split

from .for_you import ItemToItemRecommender
from .similar import TfidfSimilarProducts

WEIGHT_CANDIDATES = (0.25, 0.5, 0.75)

COLLABORATIVE_REASON = "Often bought with products in your past orders"
CONTENT_REASON = "Similar to products you bought"
POPULAR_REASON = "Popular with other villagers"


def _rank(scores, purchases, popularity, k):
	recs = sorted(scores, key=lambda product_id: (-scores[product_id], -popularity.counts.get(product_id, 0), product_id))[:k]
	if len(recs) < k:
		recs += [product_id for product_id in popularity.ranking if product_id not in purchases and product_id not in recs][:k - len(recs)]
	return recs


class ContentRecommender(Recommender):
	"""Suggests products whose name and description match the villager's past products."""

	name = "content_tfidf"

	def fit(self, train, catalog, users):
		self.popularity = PopularityRecommender().fit(train, catalog, users)
		self.text = TfidfSimilarProducts().fit(catalog)
		self.product_ids = self.text.catalog["id"].tolist()
		self.index = {product_id: i for i, product_id in enumerate(self.product_ids)}
		lines = train.drop_duplicates(["order_id", "product_id"])
		self.purchases = {user_id: set(products) for user_id, products in lines.groupby("user_id")["product_id"]}
		return self

	def scores(self, user_id):
		purchases = self.purchases.get(user_id, set())
		rows = [self.index[product_id] for product_id in purchases if product_id in self.index]
		if not rows:
			return {}
		profile = np.asarray(self.text.matrix[rows].mean(axis=0))
		similarities = cosine_similarity(profile, self.text.matrix).ravel()
		return {
			product_id: float(score)
			for product_id, score in zip(self.product_ids, similarities)
			if score > 0 and product_id not in purchases
		}

	def recommend(self, user_id, k):
		return _rank(self.scores(user_id), self.purchases.get(user_id, set()), self.popularity, k)

	def recommend_with_reasons(self, user_id, k):
		scores = self.scores(user_id)
		return [
			(product_id, CONTENT_REASON if product_id in scores else POPULAR_REASON)
			for product_id in self.recommend(user_id, k)
		]


class HybridForYouRecommender(Recommender):
	"""Blends co-purchases with text similarity to the villager's past products.

	weight is the share of the collaborative score: 1 = item-to-item only,
	0 = content only. Both scores are scaled to [0, 1] per villager.
	"""

	def __init__(self, weight=0.5):
		if not 0 <= weight <= 1:
			raise ValueError("weight must be between 0 and 1")
		self.weight = weight
		self.name = f"hybrid_w{weight:g}"

	def fit(self, train, catalog, users):
		self.collaborative = ItemToItemRecommender().fit(train, catalog, users)
		self.content = ContentRecommender().fit(train, catalog, users)
		return self

	def _parts(self, user_id):
		parts = []
		for weight, scores in ((self.weight, self.collaborative.scores.get(user_id, {})), (1 - self.weight, self.content.scores(user_id))):
			top = max(scores.values(), default=0)
			parts.append({product_id: weight * score / top for product_id, score in scores.items()} if top else {})
		return parts

	def scores(self, user_id):
		blended = defaultdict(float)
		for part in self._parts(user_id):
			for product_id, score in part.items():
				blended[product_id] += score
		return {product_id: score for product_id, score in blended.items() if score > 0}

	def recommend(self, user_id, k):
		purchases = self.collaborative.purchases.get(user_id, set())
		return _rank(self.scores(user_id), purchases, self.collaborative.popularity, k)

	def recommend_with_reasons(self, user_id, k):
		collaborative, content = self._parts(user_id)
		recs = []
		for product_id in self.recommend(user_id, k):
			if not collaborative.get(product_id) and not content.get(product_id):
				reason = POPULAR_REASON
			elif collaborative.get(product_id, 0) >= content.get(product_id, 0):
				reason = COLLABORATIVE_REASON
			else:
				reason = CONTENT_REASON
			recs.append((product_id, reason))
		return recs


def tune_weight(train, catalog, users, candidates=WEIGHT_CANDIDATES, k=5):
	"""Returns (best weight, validation table). Best = highest NDCG@k, on the validation split only."""
	split = validation_split(train)
	table, _ = compare([HybridForYouRecommender(w) for w in candidates], split, catalog, users, ks=(k,))
	table["weight"] = list(candidates)
	best = float(table.sort_values(["ndcg", "weight"], ascending=[False, False]).iloc[0]["weight"])
	return best, table

"""Baseline content-based recommender for similar products.

Products are considered similar when they belong to the same catalog
subcategory. It is deliberately simple: later models must beat it.
"""
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity


REQUIRED_COLUMNS = {"id", "subcategory"}


class SimilarProductsBaseline:
	"""Returns other products from the source product's subcategory."""

	def fit(self, catalog):
		missing = REQUIRED_COLUMNS - set(catalog.columns)
		if missing:
			raise ValueError(f"catalog: missing columns {sorted(missing)}")
		if catalog["id"].duplicated().any():
			raise ValueError("catalog: duplicate product ids")

		self.catalog = catalog[["id", "subcategory"]].copy()
		return self

	def _candidates(self, product_id, limit):
		if not hasattr(self, "catalog"):
			raise RuntimeError("model must be fitted before recommending")
		if not isinstance(limit, int) or isinstance(limit, bool) or limit < 1:
			raise ValueError("limit must be a positive integer")

		source = self.catalog[self.catalog["id"] == product_id]
		if source.empty:
			raise ValueError(f"unknown product: {product_id}")

		subcategory = source.iloc[0]["subcategory"]
		candidates = self.catalog[
			(self.catalog["subcategory"] == subcategory)
			& (self.catalog["id"] != product_id)
		]
		return candidates.sort_values("id").head(limit), subcategory

	def recommend(self, product_id, limit=5):
		"""Returns product identifiers, ordered deterministically."""
		candidates, _ = self._candidates(product_id, limit)
		return candidates["id"].tolist()

	def recommend_details(self, product_id, limit=5):
		"""Returns contract-ready products with a score and display reason."""
		candidates, subcategory = self._candidates(product_id, limit)
		reason = f"Same type of product: {subcategory}"
		return [
			{"product_id": row.id, "score": 1.0, "reason": reason}
			for row in candidates.itertuples(index=False)
		]


class TfidfSimilarProducts:
	"""Ranks products by TF-IDF cosine similarity on name and description."""

	def fit(self, catalog):
		required = {"id", "name", "description"}
		missing = required - set(catalog.columns)
		if missing:
			raise ValueError(f"catalog: missing columns {sorted(missing)}")
		if catalog["id"].duplicated().any():
			raise ValueError("catalog: duplicate product ids")

		self.catalog = catalog[["id", "name", "description"]].fillna("").reset_index(drop=True)
		texts = (self.catalog["name"] + " " + self.catalog["description"]).str.strip()
		if texts.eq("").all():
			raise ValueError("catalog: products need a name or description")

		self.vectorizer = TfidfVectorizer(stop_words="english")
		self.matrix = self.vectorizer.fit_transform(texts)
		return self

	def _ranked_candidates(self, product_id, limit):
		if not hasattr(self, "catalog"):
			raise RuntimeError("model must be fitted before recommending")
		if not isinstance(limit, int) or isinstance(limit, bool) or limit < 1:
			raise ValueError("limit must be a positive integer")

		source_index = self.catalog.index[self.catalog["id"] == product_id]
		if source_index.empty:
			raise ValueError(f"unknown product: {product_id}")

		scores = cosine_similarity(self.matrix[source_index[0]], self.matrix).ravel()
		candidates = self.catalog.assign(score=scores)
		candidates = candidates[(candidates["id"] != product_id) & (candidates["score"] > 0)]
		return candidates.sort_values(["score", "id"], ascending=[False, True]).head(limit)

	def recommend(self, product_id, limit=5):
		return self._ranked_candidates(product_id, limit)["id"].tolist()

	def recommend_details(self, product_id, limit=5):
		return [
			{
				"product_id": row.id,
				"score": float(row.score),
				"reason": "Similar name and description",
			}
			for row in self._ranked_candidates(product_id, limit).itertuples(index=False)
		]

"""Baseline content-based recommender for similar products.

Products are considered similar when they belong to the same catalog
subcategory. It is deliberately simple: later models must beat it.
"""
import pandas as pd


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

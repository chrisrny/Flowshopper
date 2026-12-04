"""Baseline content-based recommender for similar products.

Products are considered similar when they belong to the same catalog
subcategory. It is deliberately simple: later models must beat it.
"""
import re

import numpy as np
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


_SIZE_PATTERNS = [
	re.compile(r"\s*\bpack of \d+\s*$"),
	re.compile(r"\s*\b\d+(?:\.\d+)?\s*(?:x\s*)?(?:kg|g|ml|l|cl|m|pieces?)\s*$"),
	re.compile(r"\s*\b\d+\s*x\s*$"),
	re.compile(r"\s*\b\d+-pack\s*$"),
]


def base_product_key(name, brand=""):
	"""Returns the product name without brand and trailing size or pack indications.

	Two products with the same brand and the same key are the same product
	sold in different formats ("Arborio rice 1 kg" and "Arborio rice 2 kg").
	"""
	text = re.sub(r"\s+", " ", str(name or "").lower()).strip()
	brand = re.sub(r"\s+", " ", str(brand or "").lower()).strip()
	if brand and text.startswith(brand + " "):
		text = text[len(brand):].strip()
	changed = True
	while changed:
		changed = False
		for pattern in _SIZE_PATTERNS:
			stripped = pattern.sub("", text)
			if stripped != text:
				text, changed = stripped, True
	return text


def _parse_labels(value):
	labels = {label.strip().lower() for label in str(value or "").split("|") if label.strip()}
	if "vegan" in labels:
		labels.add("vegetarian")
	return labels


class FeatureSimilarProducts:
	"""Ranks products by a weighted mix of text, category, unit price, labels and nutrition.

	Every signal is a similarity in [0, 1], so the final score is too. The
	source product and its other formats (same brand, same base name) are
	never recommended.
	"""

	DEFAULT_WEIGHTS = {
		"text": 0.40,
		"subcategory": 0.30,
		"unit_price": 0.15,
		"labels": 0.10,
		"nutrition": 0.05,
	}
	REQUIRED_COLUMNS = {"id", "name", "description", "subcategory"}
	OPTIONAL_COLUMNS = ["brand", "category", "unit_price_bells", "unit_price_basis", "labels", "nutriscore"]
	_PHRASES = {
		"text": "similar description",
		"unit_price": "similar unit price",
		"labels": "dietary labels",
		"nutrition": "similar nutriscore",
	}

	def __init__(self, weights=None):
		weights = dict(self.DEFAULT_WEIGHTS if weights is None else weights)
		if set(weights) != set(self.DEFAULT_WEIGHTS):
			raise ValueError(f"weights: expected keys {sorted(self.DEFAULT_WEIGHTS)}")
		for key, value in weights.items():
			if isinstance(value, bool) or not isinstance(value, (int, float)) or not value > 0:
				raise ValueError(f"weights: {key} must be a positive number")
		total = sum(weights.values())
		self.weights = {key: value / total for key, value in weights.items()}

	def fit(self, catalog):
		missing = self.REQUIRED_COLUMNS - set(catalog.columns)
		if missing:
			raise ValueError(f"catalog: missing columns {sorted(missing)}")
		if catalog["id"].duplicated().any():
			raise ValueError("catalog: duplicate product ids")

		data = catalog.reset_index(drop=True).copy()
		for column in self.OPTIONAL_COLUMNS:
			if column not in data.columns:
				data[column] = None
		for column in ["name", "description", "brand", "subcategory", "category", "labels", "unit_price_basis"]:
			data[column] = data[column].fillna("").astype(str)
		self.catalog = data[["id", "name", "brand"]].copy()
		self.keys = [
			(brand.lower(), base_product_key(name, brand))
			for name, brand in zip(data["name"], data["brand"])
		]

		texts = [
			f"{base_product_key(name, brand)} {description}".strip()
			for name, brand, description in zip(data["name"], data["brand"], data["description"])
		]
		if all(not text for text in texts):
			raise ValueError("catalog: products need a name or description")
		matrix = TfidfVectorizer(stop_words="english").fit_transform(texts)

		subcategory = data["subcategory"].to_numpy()
		category = data["category"].to_numpy()
		same_sub = (subcategory[:, None] == subcategory[None, :]) & (subcategory[:, None] != "")
		same_cat = (category[:, None] == category[None, :]) & (category[:, None] != "")
		self.signals = {
			"text": cosine_similarity(matrix),
			"subcategory": np.where(same_sub, 1.0, np.where(same_cat, 0.3, 0.0)),
			"unit_price": self._unit_price_signal(data),
			"labels": self._labels_signal(data["labels"]),
			"nutrition": self._nutrition_signal(data["nutriscore"]),
		}
		return self

	@staticmethod
	def _unit_price_signal(data):
		prices = pd.to_numeric(data["unit_price_bells"], errors="coerce").to_numpy(dtype=float)
		basis = data["unit_price_basis"].to_numpy()
		valid = np.isfinite(prices) & (prices > 0) & (basis != "")
		logs = np.log(np.where(valid, prices, 1.0))
		signal = np.exp(-np.abs(logs[:, None] - logs[None, :]))
		comparable = valid[:, None] & valid[None, :] & (basis[:, None] == basis[None, :])
		return np.where(comparable, signal, 0.0)

	@staticmethod
	def _labels_signal(column):
		sets = [_parse_labels(value) for value in column]
		signal = np.zeros((len(sets), len(sets)))
		for i, left in enumerate(sets):
			if not left:
				continue
			for j in range(i, len(sets)):
				union = left | sets[j]
				if union:
					signal[i, j] = signal[j, i] = len(left & sets[j]) / len(union)
		return signal

	@staticmethod
	def _nutrition_signal(column):
		grades = np.array([
			"ABCDE".find(str(value).strip().upper()[:1]) if isinstance(value, str) and value.strip() else -1
			for value in column
		], dtype=float)
		valid = grades >= 0
		signal = 1 - np.abs(grades[:, None] - grades[None, :]) / 4
		return np.where(valid[:, None] & valid[None, :], signal, 0.0)

	def _ranked(self, product_id, limit):
		if not hasattr(self, "catalog"):
			raise RuntimeError("model must be fitted before recommending")
		if not isinstance(limit, int) or isinstance(limit, bool) or limit < 1:
			raise ValueError("limit must be a positive integer")

		matches = self.catalog.index[self.catalog["id"] == product_id]
		if matches.empty:
			raise ValueError(f"unknown product: {product_id}")
		source = matches[0]

		scores = sum(self.signals[key][source] * weight for key, weight in self.weights.items())
		ids = self.catalog["id"].to_numpy()
		order = sorted(range(len(ids)), key=lambda i: (-scores[i], ids[i]))
		ranked = []
		for i in order:
			if i == source or scores[i] <= 0 or self.keys[i] == self.keys[source]:
				continue
			ranked.append(i)
			if len(ranked) == limit:
				break
		return source, scores, ranked

	def recommend(self, product_id, limit=5):
		_, _, ranked = self._ranked(product_id, limit)
		return [self.catalog["id"].iat[i] for i in ranked]

	def _reason(self, source, target):
		contributions = {
			key: self.signals[key][source, target] * weight
			for key, weight in self.weights.items()
		}
		same_sub = self.signals["subcategory"][source, target]
		phrases = []
		for key, value in sorted(contributions.items(), key=lambda item: -item[1]):
			if key == "subcategory":
				if value > 0:
					phrases.append("same category")
			elif key == "text" and self.signals[key][source, target] >= 0.15:
				phrases.append(self._PHRASES[key])
			elif key == "unit_price" and self.signals[key][source, target] >= 0.6:
				phrases.append(self._PHRASES[key])
			elif key == "labels" and self.signals[key][source, target] > 0:
				phrases.append(self._PHRASES[key])
			elif key == "nutrition" and self.signals[key][source, target] >= 0.75:
				phrases.append(self._PHRASES[key])
			if len(phrases) == 3:
				break
		if not phrases:
			return "Similar product"
		if same_sub < 1 and phrases[0] == "same category":
			phrases[0] = "same department"
		text = ", ".join(phrases[:-1]) + (" and " if len(phrases) > 1 else "") + phrases[-1]
		return text[0].upper() + text[1:]

	def recommend_details(self, product_id, limit=5):
		source, scores, ranked = self._ranked(product_id, limit)
		return [
			{
				"product_id": self.catalog["id"].iat[i],
				"score": float(min(scores[i], 1.0)),
				"reason": self._reason(source, i),
			}
			for i in ranked
		]

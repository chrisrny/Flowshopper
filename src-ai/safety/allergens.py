"""Strict allergen filter shared by every recommendation feature.

Rule (subject + CONTRACT.md section 5): never recommend a product that
contains an allergen declared by the villager. An unknown allergen field is
treated as unsafe for a villager who declared allergies.

The catalog has no separate "unknown" marker: 603 of the 896 products have
an empty `allergens` field (DECISIONS.md D-004, question asked to the staff).
By default an empty field is read as UNKNOWN, so those products are never
shown to a villager who declared allergies. Pass `empty_means_unknown=False`
to read it as "no allergen" instead if the staff confirm that meaning.
"""
from evaluation import Recommender

ALLERGENS = frozenset({
	"celery", "crustaceans", "eggs", "fish", "gluten", "milk", "molluscs",
	"mustard", "nuts", "peanuts", "sesame", "soy", "sulphites",
})
"""Allowed vocabulary (CONTRACT.md section 6)."""


def parse_allergens(value):
	"""'eggs|gluten' -> frozenset({'eggs', 'gluten'}); '' -> frozenset()."""
	if isinstance(value, (set, frozenset, list, tuple)):
		items = {str(v).strip() for v in value}
	else:
		items = {v.strip() for v in str(value or "").split("|")}
	items.discard("")
	unknown = items - ALLERGENS
	if unknown:
		raise ValueError(f"Unknown allergen(s): {sorted(unknown)}")
	return frozenset(items)


class AllergenFilter:

	def __init__(self, catalog, users=None, empty_means_unknown=True):
		if catalog["id"].duplicated().any():
			raise ValueError("catalog: duplicate product ids")
		if users is not None and users["user_id"].duplicated().any():
			raise ValueError("users: duplicate villager ids")
		self.empty_means_unknown = empty_means_unknown
		self.product_allergens = {}
		for product_id, value in zip(catalog["id"], catalog["allergens"]):
			parsed = parse_allergens(value)
			# None = unknown allergens.
			self.product_allergens[product_id] = None if (not parsed and empty_means_unknown) else parsed
		self.villager_allergens = {}
		if users is not None:
			for user_id, value in zip(users["user_id"], users["declared_allergens"]):
				self.set_allergens(user_id, value)

	def set_allergens(self, villager_id, allergens):
		"""Declared allergens of a villager (from users.csv or PUT /preferences).

		A new villager (POST /villagers) is added with set_allergens(id, []).
		"""
		self.villager_allergens[villager_id] = parse_allergens(allergens)

	def is_safe(self, villager_id, product_id):
		if product_id not in self.product_allergens:
			raise ValueError(f"Unknown product: {product_id}")
		if villager_id not in self.villager_allergens:
			# Never guess "no allergy" for a villager we know nothing about.
			raise ValueError(f"Unknown villager: {villager_id}")
		declared = self.villager_allergens[villager_id]
		if not declared:
			return True
		contained = self.product_allergens[product_id]
		if contained is None:
			return False
		return not (contained & declared)

	def filter(self, villager_id, product_ids):
		"""Keeps only the safe products, in the same order."""
		return [p for p in product_ids if self.is_safe(villager_id, p)]

	def safe_catalog_size(self, villager_id):
		return sum(1 for p in self.product_allergens if self.is_safe(villager_id, p))


class SafeRecommender(Recommender):
	"""Wraps any recommender and removes unsafe products, keeping the order.

	It asks the model for more products (2k, 4k, ...) until it has k safe
	ones or the model has nothing more to give.
	"""

	def __init__(self, model, empty_means_unknown=True):
		self.model = model
		self.empty_means_unknown = empty_means_unknown
		self.name = f"{getattr(model, 'name', type(model).__name__)}+allergen_filter"

	def fit(self, train, catalog, users):
		self.model.fit(train, catalog, users)
		self.allergen_filter = AllergenFilter(catalog, users, self.empty_means_unknown)
		self.catalog_size = len(catalog)
		return self

	def _safe(self, user_id, k, ask):
		n = k
		while True:
			items = ask(user_id, n)
			safe = [item for item in items if self.allergen_filter.is_safe(user_id, item if isinstance(item, str) else item[0])]
			if len(safe) >= k or len(items) < n or n >= self.catalog_size:
				return safe[:k]
			n = min(2 * n, self.catalog_size)

	def set_allergens(self, villager_id, allergens):
		self.allergen_filter.set_allergens(villager_id, allergens)

	def recommend(self, user_id, k):
		return self._safe(user_id, k, self.model.recommend)

	def recommend_with_reasons(self, user_id, k):
		return self._safe(user_id, k, self.model.recommend_with_reasons)

import pandas as pd
import pytest

from evaluation import PopularityRecommender, Recommender
from safety import AllergenFilter, SafeRecommender, parse_allergens

CATALOG = pd.DataFrame({
	"id": ["P1", "P2", "P3", "P4", "P5"],
	"category": "Food",
	"subcategory": "x",
	"allergens": ["gluten", "milk|eggs", "", "soy", "nuts"],
})
USERS = pd.DataFrame({
	"user_id": ["V-GLUTEN", "V-NONE", "V-TWO"],
	"declared_allergens": ["gluten", "", "milk|soy"],
})


def test_parse_allergens():
	assert parse_allergens("milk|eggs") == {"milk", "eggs"}
	assert parse_allergens("") == frozenset()
	assert parse_allergens(["gluten"]) == {"gluten"}
	with pytest.raises(ValueError):
		parse_allergens("chocolate")


def test_declared_allergen_is_unsafe():
	f = AllergenFilter(CATALOG, USERS)
	assert not f.is_safe("V-GLUTEN", "P1")
	assert f.is_safe("V-GLUTEN", "P2")
	# Two declared allergens: each one is enough to exclude the product.
	assert not f.is_safe("V-TWO", "P2")
	assert not f.is_safe("V-TWO", "P4")
	assert f.is_safe("V-TWO", "P5")


def test_unknown_allergens_are_unsafe_by_default():
	f = AllergenFilter(CATALOG, USERS)
	assert not f.is_safe("V-GLUTEN", "P3")


def test_empty_field_can_mean_no_allergen():
	f = AllergenFilter(CATALOG, USERS, empty_means_unknown=False)
	assert f.is_safe("V-GLUTEN", "P3")
	assert not f.is_safe("V-GLUTEN", "P1")


def test_villager_without_allergies_gets_everything():
	f = AllergenFilter(CATALOG, USERS)
	assert all(f.is_safe("V-NONE", p) for p in CATALOG["id"])


def test_unknown_villager_is_an_error_not_a_free_pass():
	f = AllergenFilter(CATALOG, USERS)
	with pytest.raises(ValueError):
		f.is_safe("V-GHOST", "P1")
	f.set_allergens("V-GHOST", [])  # new villager, no declared allergy
	assert f.is_safe("V-GHOST", "P1")


def test_duplicate_ids_are_rejected():
	with pytest.raises(ValueError):
		AllergenFilter(pd.concat([CATALOG, CATALOG.head(1)]), USERS)
	with pytest.raises(ValueError):
		AllergenFilter(CATALOG, pd.concat([USERS, USERS.head(1)]))


def test_filter_keeps_order_and_updates():
	f = AllergenFilter(CATALOG, USERS)
	assert f.filter("V-GLUTEN", ["P5", "P1", "P3", "P2"]) == ["P5", "P2"]
	f.set_allergens("V-NONE", ["nuts"])
	assert f.filter("V-NONE", ["P5", "P1"]) == ["P1"]
	with pytest.raises(ValueError):
		f.is_safe("V-NONE", "P404")


class Fixed(Recommender):
	name = "fixed"

	def fit(self, train, catalog, users):
		self.calls = []
		return self

	def recommend(self, user_id, k):
		self.calls.append(k)
		return ["P1", "P2", "P3", "P4", "P5"][:k]

	def recommend_with_reasons(self, user_id, k):
		return [(p, f"reason {p}") for p in self.recommend(user_id, k)]


def test_safe_recommender_asks_for_more_and_never_returns_unsafe():
	model = SafeRecommender(Fixed()).fit(None, CATALOG, USERS)
	# V-GLUTEN: P1 (gluten) and P3 (unknown) removed.
	assert model.recommend("V-GLUTEN", 2) == ["P2", "P4"]
	assert model.model.calls == [2, 4]
	assert model.recommend_with_reasons("V-GLUTEN", 3) == [("P2", "reason P2"), ("P4", "reason P4"), ("P5", "reason P5")]
	assert model.recommend("V-NONE", 3) == ["P1", "P2", "P3"]
	# V-TWO (milk, soy): only P1 and P5 are safe -> shorter list, never an unsafe one.
	assert model.recommend("V-TWO", 3) == ["P1", "P5"]
	assert model.name == "fixed+allergen_filter"
	# Allergies declared later (PUT /preferences) are applied at once.
	model.set_allergens("V-NONE", ["gluten"])
	assert model.recommend("V-NONE", 1) == ["P2"]


def test_safe_recommender_with_a_real_model():
	train = pd.DataFrame({
		"order_id": ["O1", "O1", "O2", "O3"], "user_id": ["V-NONE"] * 4, "order_number": [1, 1, 2, 3],
		"order_date": pd.to_datetime(["2026-08-01"] * 2 + ["2026-08-02", "2026-08-03"]),
		"product_id": ["P1", "P2", "P1", "P1"], "quantity": 1,
	})
	model = SafeRecommender(PopularityRecommender()).fit(train, CATALOG, USERS)
	assert PopularityRecommender().fit(train, CATALOG, USERS).recommend("V-GLUTEN", 2) == ["P1", "P2"]
	assert model.recommend("V-GLUTEN", 2) == ["P2"]

import pandas as pd
import pytest

from discovery.cold_start import ColdStartRecommender, ProfileNeighborsRecommender
from evaluation import evaluate
from evaluation.split import temporal_split


def make_orders(rows):
	df = pd.DataFrame(rows, columns=["order_id", "user_id", "order_number", "order_date", "product_id", "quantity"])
	df["order_date"] = pd.to_datetime(df["order_date"])
	return df


TRAIN = make_orders([
	("O1", "V-1", 1, "2026-08-01", "P-001", 1),
	("O2", "V-2", 1, "2026-08-02", "P-001", 1),
	("O3", "V-2", 2, "2026-08-03", "P-002", 1),
	("O4", "V-1", 2, "2026-08-04", "P-003", 1),
])
CATALOG = pd.DataFrame([
	{"id": "P-001", "category": "Food", "subcategory": "Bakery"},
	{"id": "P-002", "category": "Food", "subcategory": "Bakery"},
	{"id": "P-003", "category": "Food", "subcategory": "Dairy & Eggs"},
])
USERS = pd.DataFrame([
	{"user_id": "V-1", "favorite_categories": ""},
	{"user_id": "V-2", "favorite_categories": ""},
	{"user_id": "V-NEW", "favorite_categories": ""},
	{"user_id": "V-PREF", "favorite_categories": "Dairy & Eggs"},
])


def test_new_villager_gets_popular_products():
	model = ColdStartRecommender().fit(TRAIN, CATALOG, USERS)
	assert model.recommend("V-NEW", 2) == ["P-001", "P-002"]


def test_returns_a_short_reason_for_each_recommendation():
	model = ColdStartRecommender().fit(TRAIN, CATALOG, USERS)
	assert model.recommend_with_reasons("V-NEW", 2) == [
		("P-001", "Popular with other villagers"),
		("P-002", "Popular with other villagers"),
	]


def test_declared_categories_are_recommended_before_global_popularity():
	model = ColdStartRecommender().fit(TRAIN, CATALOG, USERS)
	assert model.recommend("V-PREF", 2) == ["P-003", "P-001"]
	assert model.reason("V-PREF", "P-003") == "Popular in your favorite category: Dairy & Eggs"


def test_reason_rejects_a_product_outside_the_ranking():
	model = ColdStartRecommender().fit(TRAIN, CATALOG, USERS)
	with pytest.raises(ValueError, match="unknown recommended product"):
		model.reason("V-NEW", "P-404")


def test_evaluates_on_a_real_cold_start_case():
	orders = pd.concat([
		TRAIN,
		make_orders([("O5", "V-NEW", 1, "2026-09-01", "P-001", 1)]),
	], ignore_index=True)
	split = temporal_split(orders, "2026-09-01")
	result = evaluate(ColdStartRecommender(), split, CATALOG, USERS, ks=(1,), users_to_eval=["V-NEW"])
	assert result.per_user["segment"].iloc[0] == "0 (cold start)"
	assert result.per_user["precision"].iloc[0] == 1.0


PROFILE_USERS = pd.DataFrame([
	{"user_id": "V-1", "declared_diets": "vegan", "declared_allergens": "", "favorite_categories": ""},
	{"user_id": "V-2", "declared_diets": "", "declared_allergens": "", "favorite_categories": "Bakery"},
	{"user_id": "V-NEW", "declared_diets": "", "declared_allergens": "", "favorite_categories": ""},
	{"user_id": "V-VEGAN", "declared_diets": "vegan", "declared_allergens": "", "favorite_categories": ""},
])


def profile_model():
	return ProfileNeighborsRecommender().fit(TRAIN, CATALOG, PROFILE_USERS)


def test_neighbors_with_the_same_profile_come_first():
	assert profile_model().recommend("V-VEGAN", 2) == ["P-001", "P-003"]


def test_villager_without_declared_profile_gets_popular_products():
	assert profile_model().recommend("V-NEW", 2) == ["P-001", "P-002"]


def test_unknown_villager_gets_popular_products():
	assert profile_model().recommend("V-404", 2) == ["P-001", "P-002"]


def test_own_history_is_not_used():
	assert profile_model().recommend("V-1", 2) == ["P-001", "P-002"]


def test_neighbor_reasons():
	assert profile_model().recommend_with_reasons("V-VEGAN", 3) == [
		("P-001", "Popular with villagers who share your preferences"),
		("P-003", "Popular with villagers who share your preferences"),
		("P-002", "Popular with other villagers"),
	]

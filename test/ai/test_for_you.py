import pandas as pd

from discovery.for_you import ItemToItemRecommender
from evaluation import evaluate
from evaluation.split import temporal_split


def make_orders(rows):
	df = pd.DataFrame(rows, columns=["order_id", "user_id", "order_number", "order_date", "product_id", "quantity"])
	df["order_date"] = pd.to_datetime(df["order_date"])
	return df


TRAIN = make_orders([
	("O1", "V-1", 1, "2026-08-01", "P1", 1),
	("O1", "V-1", 1, "2026-08-01", "P2", 1),
	("O2", "V-2", 1, "2026-08-02", "P1", 1),
	("O2", "V-2", 1, "2026-08-02", "P2", 1),
	("O3", "V-3", 1, "2026-08-03", "P1", 1),
	("O3", "V-3", 1, "2026-08-03", "P3", 1),
	("O4", "V-4", 1, "2026-08-04", "P4", 1),
])
CATALOG = pd.DataFrame({"id": ["P1", "P2", "P3", "P4"], "category": "Food", "subcategory": "x"})
USERS = pd.DataFrame({"user_id": ["V-1", "V-2", "V-3", "V-4", "V-NEW"]})


def test_ranks_co_purchases_and_excludes_products_already_bought():
	model = ItemToItemRecommender().fit(TRAIN, CATALOG, USERS)
	assert model.recommend("V-1", 3) == ["P3", "P4"]
	assert model.recommend("V-3", 2) == ["P2", "P4"]


def test_falls_back_to_popularity_and_explains_each_recommendation():
	model = ItemToItemRecommender().fit(TRAIN, CATALOG, USERS)
	assert model.recommend("V-NEW", 2) == ["P1", "P2"]
	assert model.recommend_with_reasons("V-3", 2) == [
		("P2", "Often bought with products in your past orders"),
		("P4", "Popular with other villagers"),
	]


def test_passes_the_shared_protocol_checks():
	orders = pd.concat([
		TRAIN,
		make_orders([("O5", "V-1", 2, "2026-09-01", "P3", 1)]),
	], ignore_index=True)
	result = evaluate(ItemToItemRecommender(), temporal_split(orders, "2026-09-01"), CATALOG, USERS, ks=(1, 3))
	assert len(result.per_user) == 2
	assert result.per_user[result.per_user["k"] == 1]["precision"].iloc[0] == 1.0

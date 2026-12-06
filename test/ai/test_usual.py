import pandas as pd
import pytest

from evaluation import evaluate
from evaluation.split import temporal_split
from usual import FrequencyRecommender, TrendingRecommender


def make_orders(rows):
	df = pd.DataFrame(rows, columns=["order_id", "user_id", "order_number", "order_date", "product_id", "quantity"])
	df["order_date"] = pd.to_datetime(df["order_date"])
	return df


# V-1 bought P1 in 3 old orders and P2 in 2 recent orders.
# V-2 bought P3 and P4 once.
TRAIN = make_orders([
	("O1", "V-1", 1, "2026-01-01", "P1", 1),
	("O2", "V-1", 2, "2026-01-10", "P1", 3),
	("O3", "V-1", 3, "2026-01-20", "P1", 1),
	("O4", "V-1", 4, "2026-08-20", "P2", 1),
	("O5", "V-1", 5, "2026-08-30", "P2", 1),
	("O6", "V-2", 1, "2026-08-25", "P3", 1),
	("O6", "V-2", 1, "2026-08-25", "P4", 1),
])
CATALOG = pd.DataFrame({"id": [f"P{i}" for i in range(1, 6)], "category": "Food", "subcategory": "x"})
USERS = pd.DataFrame({"user_id": ["V-1", "V-2"]})


def test_frequency_ranks_by_number_of_orders():
	model = FrequencyRecommender().fit(TRAIN, CATALOG, USERS)
	# P1: 3 orders (quantity ignored), P2: 2 orders
	assert model.recommend("V-1", 2) == ["P1", "P2"]


def test_recency_puts_recent_purchases_first():
	model = FrequencyRecommender(half_life_days=30).fit(TRAIN, CATALOG, USERS)
	# Reference date = 2026-08-31. P1 bought ~7-8 months ago: weight ~0.
	# P2: 0.5^(11/30) + 0.5^(1/30) ~ 1.75 > P1 ~ 0.02
	assert model.recommend("V-1", 2) == ["P2", "P1"]


def test_fallback_to_popularity_without_duplicates():
	model = FrequencyRecommender().fit(TRAIN, CATALOG, USERS)
	# V-2 only bought P3, P4 (1 order each, P3 first by id); then popularity:
	# P1 (3 orders), P2 (2), then P3/P4 already taken.
	assert model.recommend("V-2", 4) == ["P3", "P4", "P1", "P2"]


def test_cold_start_gets_popularity():
	model = FrequencyRecommender().fit(TRAIN, CATALOG, USERS)
	assert model.recommend("V-NEW", 2) == ["P1", "P2"]


def test_reasons():
	model = FrequencyRecommender().fit(TRAIN, CATALOG, USERS)
	assert model.reason("V-1", "P1") == "In 3 of your last 5 orders"
	assert model.reason("V-NEW", "P1") == "Popular with other villagers"
	for _, reason in model.recommend_with_reasons("V-2", 4):
		assert len(reason) <= 80


def test_reason_only_counts_last_10_orders():
	rows = [(f"O{i}", "V-1", i, f"2026-0{1 + i // 10}-{10 + i % 10}", "P1" if i <= 2 else "P2", 1) for i in range(1, 13)]
	model = FrequencyRecommender().fit(make_orders(rows), CATALOG, USERS)
	# 12 orders: P1 only in orders 1-2, out of the last 10 -> older purchase.
	assert model.reason("V-1", "P2") == "In 10 of your last 10 orders"
	assert model.reason("V-1", "P1") == "You bought it before"


def test_trending_uses_only_the_last_days():
	model = TrendingRecommender(days=30).fit(TRAIN, CATALOG, USERS)
	# Last 30 days before 2026-08-31: P2 (2 orders), P3, P4 (1 each). P1 is old.
	assert model.recommend("V-2", 4) == ["P2", "P3", "P4", "P1"]
	assert model.reason("V-2", "P2") == "Bought by 1 villager in the last 30 days"


def test_invalid_parameters():
	with pytest.raises(ValueError):
		FrequencyRecommender(half_life_days=0)
	with pytest.raises(ValueError):
		TrendingRecommender(days=0)


def test_passes_the_shared_protocol_checks():
	test = make_orders([("O9", "V-1", 6, "2026-09-05", "P2", 1), ("O9", "V-1", 6, "2026-09-05", "P5", 1)])
	split = temporal_split(pd.concat([TRAIN, test], ignore_index=True), "2026-09-01")
	for model in (FrequencyRecommender(), FrequencyRecommender(30), TrendingRecommender(30)):
		result = evaluate(model, split, CATALOG, USERS, ks=(1, 5))
		assert len(result.per_user) == 2
	# Recency: P2 first, in the basket -> precision@1 = 1
	result = evaluate(FrequencyRecommender(30), split, CATALOG, USERS, ks=(1,))
	assert result.per_user["precision"].iloc[0] == 1.0

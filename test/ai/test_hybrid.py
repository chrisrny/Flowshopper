import pandas as pd
import pytest

from discovery.hybrid import ContentRecommender, HybridForYouRecommender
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
CATALOG = pd.DataFrame({
	"id": ["P1", "P2", "P3", "P4", "P5"],
	"name": ["Red apple", "Pear juice", "Green apple", "Cheese", "Apple pie"],
	"description": ["Fresh fruit", "Bottled drink", "Fresh fruit", "Aged dairy", "Baked dessert"],
	"category": "Food",
	"subcategory": "x",
})
USERS = pd.DataFrame({"user_id": ["V-1", "V-2", "V-3", "V-4", "V-NEW"]})


def test_content_suggests_unbought_products_with_similar_text():
	model = ContentRecommender().fit(TRAIN, CATALOG, USERS)
	recs = model.recommend("V-3", 2)
	assert recs[0] == "P5"
	assert not {"P1", "P3"} & set(recs)
	assert model.recommend_with_reasons("V-3", 1) == [("P5", "Similar to products you bought")]


def test_hybrid_weight_one_matches_co_purchases():
	model = HybridForYouRecommender(1).fit(TRAIN, CATALOG, USERS)
	assert model.recommend("V-3", 1) == ["P2"]
	assert model.recommend_with_reasons("V-3", 1) == [("P2", "Often bought with products in your past orders")]


def test_hybrid_weight_zero_matches_content():
	model = HybridForYouRecommender(0).fit(TRAIN, CATALOG, USERS)
	assert model.recommend("V-3", 1) == ["P5"]


def test_hybrid_blends_both_sources_and_falls_back_to_popularity():
	model = HybridForYouRecommender(0.5).fit(TRAIN, CATALOG, USERS)
	recs = model.recommend("V-3", 4)
	assert set(recs[:2]) == {"P2", "P5"}
	assert "P1" not in recs and "P3" not in recs
	assert model.recommend_with_reasons("V-NEW", 1) == [("P1", "Popular with other villagers")]


def test_hybrid_rejects_invalid_weight():
	with pytest.raises(ValueError):
		HybridForYouRecommender(1.5)


def test_hybrid_passes_the_shared_protocol_checks():
	orders = pd.concat([TRAIN, make_orders([("O5", "V-3", 2, "2026-09-01", "P2", 1)])], ignore_index=True)
	result = evaluate(HybridForYouRecommender(), temporal_split(orders, "2026-09-01"), CATALOG, USERS, ks=(1, 3))
	assert len(result.per_user) == 2
	assert result.per_user["hit_rate"].max() == 1.0

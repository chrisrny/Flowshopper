import pandas as pd
import pytest

from discovery.similar import SimilarProductsBaseline, TfidfSimilarProducts


CATALOG = pd.DataFrame([
	{"id": "P-001", "subcategory": "Bakery"},
	{"id": "P-002", "subcategory": "Bakery"},
	{"id": "P-003", "subcategory": "Bakery"},
	{"id": "P-004", "subcategory": "Dairy & Eggs"},
	{"id": "P-005", "subcategory": "Dairy & Eggs"},
])

TEXT_CATALOG = pd.DataFrame([
	{
		"id": "P-001",
		"name": "Classic baguette",
		"description": "Crusty bread for dinner",
	},
	{
		"id": "P-002",
		"name": "Sourdough baguette",
		"description": "Crusty bread for dinner",
	},
	{
		"id": "P-003",
		"name": "Cheddar cheese",
		"description": "Bread with cheese for sandwiches",
	},
])


def model():
	return SimilarProductsBaseline().fit(CATALOG)


def text_model():
	return TfidfSimilarProducts().fit(TEXT_CATALOG)


def test_recommends_only_other_products_from_same_subcategory():
	assert model().recommend("P-001") == ["P-002", "P-003"]


def test_respects_limit_and_keeps_deterministic_order():
	assert model().recommend("P-001", limit=1) == ["P-002"]


def test_returns_contract_ready_details_with_reason():
	assert model().recommend_details("P-001", limit=1) == [{
		"product_id": "P-002",
		"score": 1.0,
		"reason": "Same type of product: Bakery",
	}]


def test_returns_empty_list_when_no_similar_product_exists():
	assert model().recommend("P-004") == ["P-005"]
	assert SimilarProductsBaseline().fit(CATALOG.iloc[:4]).recommend("P-004") == []


def test_rejects_unknown_product_and_invalid_limit():
	with pytest.raises(ValueError, match="unknown product"):
		model().recommend("P-404")
	with pytest.raises(ValueError, match="positive integer"):
		model().recommend("P-001", limit=0)
	with pytest.raises(RuntimeError, match="must be fitted"):
		SimilarProductsBaseline().recommend("P-001")


def test_rejects_invalid_catalog():
	with pytest.raises(ValueError, match="missing columns"):
		SimilarProductsBaseline().fit(pd.DataFrame({"id": ["P-001"]}))
	with pytest.raises(ValueError, match="duplicate product ids"):
		SimilarProductsBaseline().fit(pd.DataFrame([
			{"id": "P-001", "subcategory": "Bakery"},
			{"id": "P-001", "subcategory": "Bakery"},
		]))


def test_tfidf_ranks_the_most_similar_product_and_excludes_source():
	assert text_model().recommend("P-001") == ["P-002", "P-003"]


def test_tfidf_returns_contract_ready_details():
	item = text_model().recommend_details("P-001", limit=1)[0]
	assert item["product_id"] == "P-002"
	assert 0 < item["score"] <= 1
	assert item["reason"] == "Similar name and description"


def test_tfidf_rejects_missing_text_and_unfitted_model():
	with pytest.raises(ValueError, match="missing columns"):
		TfidfSimilarProducts().fit(CATALOG)
	with pytest.raises(RuntimeError, match="must be fitted"):
		TfidfSimilarProducts().recommend("P-001")

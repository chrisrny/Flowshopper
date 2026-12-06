from pathlib import Path

import pandas as pd
import pytest

from discovery.similar import (
	FeatureSimilarProducts,
	SimilarProductsBaseline,
	TfidfSimilarProducts,
	base_product_key,
)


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


def product(id, name, **fields):
	row = {
		"id": id,
		"name": name,
		"brand": "Acme",
		"category": "Food",
		"subcategory": "Pantry",
		"description": "plain description",
		"unit_price_bells": 100.0,
		"unit_price_basis": "per kg",
		"labels": "",
		"nutriscore": "",
	}
	row.update(fields)
	return row


FEATURE_CATALOG = pd.DataFrame([
	product("P-001", "Acme Arborio rice 1 kg", description="creamy rice for risotto"),
	product("P-002", "Acme Arborio rice 2 kg", description="creamy rice for risotto"),
	product("P-003", "Acme Basmati rice 1 kg", description="fragrant long rice"),
	product("P-004", "Acme Olive oil 500 ml", description="cold pressed oil", unit_price_basis="per L"),
	product("P-005", "Acme Olive oil 1 L", description="cold pressed oil", unit_price_basis="per L"),
	product("P-006", "Acme Eggs pack of 4", subcategory="Dairy", description="farm eggs"),
	product("P-007", "Acme Eggs pack of 8", subcategory="Dairy", description="farm eggs"),
])


def feature_model(weights=None):
	return FeatureSimilarProducts(weights).fit(FEATURE_CATALOG)


@pytest.mark.parametrize("left, right", [
	("Acme Arborio rice 1 kg", "Acme Arborio rice 2 kg"),
	("Acme Olive oil 500 ml", "Acme Olive oil 1 L"),
	("Acme Eggs pack of 4", "Acme Eggs pack of 8"),
	("Acme Yogurt 4-pack 500 g", "Acme Yogurt 4-pack 125 g"),
])
def test_base_product_key_ignores_formats(left, right):
	assert base_product_key(left, "Acme") == base_product_key(right, "Acme")


def test_base_product_key_keeps_distinguishing_words():
	assert base_product_key("Acme Whole milk 1 L", "Acme") == "whole milk"
	assert base_product_key("Acme Diapers size 4 pack of 60", "Acme") == "diapers size 4"
	assert base_product_key("Acme Whole milk 1 L", "Acme") != base_product_key("Acme Semi-skimmed milk 1 L", "Acme")


def test_feature_excludes_source_and_format_variants():
	assert "P-002" not in feature_model().recommend("P-001", limit=10)
	assert "P-005" not in feature_model().recommend("P-004", limit=10)
	assert "P-007" not in feature_model().recommend("P-006", limit=10)
	assert "P-001" not in feature_model().recommend("P-001", limit=10)


def test_feature_same_name_other_brand_is_not_a_variant():
	catalog = pd.concat([FEATURE_CATALOG, pd.DataFrame([
		product("P-008", "Other Arborio rice 1 kg", brand="Other", description="creamy rice for risotto"),
	])], ignore_index=True)
	assert "P-008" in FeatureSimilarProducts().fit(catalog).recommend("P-001", limit=10)


def test_feature_unit_price_uses_unit_price_not_pack_price():
	catalog = pd.DataFrame([
		product("P-001", "Acme Alpha 1 kg", price_bells=100, unit_price_bells=100.0),
		product("P-002", "Acme Beta 1 kg", price_bells=900, unit_price_bells=100.0),
		product("P-003", "Acme Gamma 1 kg", price_bells=100, unit_price_bells=400.0),
	])
	model = FeatureSimilarProducts({
		"text": 1, "subcategory": 1, "unit_price": 100, "labels": 1, "nutrition": 1,
	}).fit(catalog)
	assert model.recommend("P-001")[0] == "P-002"


def test_feature_unit_price_ignores_incompatible_bases():
	catalog = pd.DataFrame([
		product("P-001", "Acme Alpha 1 kg", unit_price_bells=100.0, unit_price_basis="per kg"),
		product("P-002", "Acme Beta 1 piece", unit_price_bells=100.0, unit_price_basis="per piece"),
		product("P-003", "Acme Gamma 1 kg", unit_price_bells=300.0, unit_price_basis="per kg"),
	])
	model = FeatureSimilarProducts({
		"text": 1, "subcategory": 1, "unit_price": 100, "labels": 1, "nutrition": 1,
	}).fit(catalog)
	assert model.recommend("P-001")[0] == "P-003"
	assert model.signals["unit_price"][0, 1] == 0.0


def test_feature_vegan_counts_as_vegetarian():
	catalog = pd.DataFrame([
		product("P-001", "Acme Alpha 1 kg", labels="vegetarian"),
		product("P-002", "Acme Beta 1 kg", labels="vegan"),
		product("P-003", "Acme Gamma 1 kg", labels="organic"),
	])
	model = FeatureSimilarProducts().fit(catalog)
	assert model.signals["labels"][0, 1] == 0.5
	assert model.signals["labels"][0, 2] == 0.0
	assert model.signals["labels"][2, 2] == 1.0


def test_feature_labels_and_nutriscore_are_zero_when_missing():
	model = feature_model()
	assert model.signals["labels"][0, 2] == 0.0
	assert model.signals["nutrition"][0, 2] == 0.0


def test_feature_nutriscore_proximity():
	catalog = pd.DataFrame([
		product("P-001", "Acme Alpha 1 kg", nutriscore="A"),
		product("P-002", "Acme Beta 1 kg", nutriscore="C"),
		product("P-003", "Acme Gamma 1 kg", nutriscore="E"),
	])
	signal = FeatureSimilarProducts().fit(catalog).signals["nutrition"]
	assert signal[0, 1] == 0.5
	assert signal[0, 2] == 0.0
	assert signal[0, 0] == 1.0


def test_feature_weights_are_normalized():
	weights = FeatureSimilarProducts({
		"text": 2, "subcategory": 2, "unit_price": 2, "labels": 2, "nutrition": 2,
	}).weights
	assert sum(weights.values()) == pytest.approx(1)
	assert weights["text"] == pytest.approx(0.2)
	assert sum(FeatureSimilarProducts().weights.values()) == pytest.approx(1)


def test_feature_custom_weights_change_ranking():
	catalog = pd.DataFrame([
		product("P-001", "Acme Alpha 1 kg", description="alpha tea"),
		product("P-002", "Acme Beta 1 kg", description="alpha tea", subcategory="Other", unit_price_bells=900.0),
		product("P-003", "Acme Gamma 1 kg", description="coffee", unit_price_bells=100.0),
	])
	text_first = FeatureSimilarProducts({
		"text": 100, "subcategory": 1, "unit_price": 1, "labels": 1, "nutrition": 1,
	}).fit(catalog)
	category_first = FeatureSimilarProducts({
		"text": 1, "subcategory": 100, "unit_price": 1, "labels": 1, "nutrition": 1,
	}).fit(catalog)
	assert text_first.recommend("P-001")[0] == "P-002"
	assert category_first.recommend("P-001")[0] == "P-003"


def test_feature_reason_says_department_when_only_the_category_matches():
	catalog = pd.DataFrame([
		product("P-001", "Acme Alpha 1 kg", description="alpha tea"),
		product("P-002", "Acme Beta 1 kg", description="alpha tea", subcategory="Other"),
	])
	reason = FeatureSimilarProducts().fit(catalog).recommend_details("P-001")[0]["reason"]
	assert reason == "Similar description, similar unit price and same department"


@pytest.mark.parametrize("weights", [
	{"text": 1},
	{"text": 0, "subcategory": 1, "unit_price": 1, "labels": 1, "nutrition": 1},
	{"text": -1, "subcategory": 1, "unit_price": 1, "labels": 1, "nutrition": 1},
	{"text": "a", "subcategory": 1, "unit_price": 1, "labels": 1, "nutrition": 1},
])
def test_feature_rejects_invalid_weights(weights):
	with pytest.raises(ValueError, match="weights"):
		FeatureSimilarProducts(weights)


def test_feature_rejects_invalid_inputs():
	with pytest.raises(ValueError, match="missing columns"):
		FeatureSimilarProducts().fit(CATALOG)
	with pytest.raises(ValueError, match="duplicate"):
		FeatureSimilarProducts().fit(pd.concat([FEATURE_CATALOG, FEATURE_CATALOG.head(1)]))
	with pytest.raises(ValueError, match="unknown product"):
		feature_model().recommend("P-999")
	with pytest.raises(ValueError, match="limit"):
		feature_model().recommend("P-001", limit=0)
	with pytest.raises(ValueError, match="limit"):
		feature_model().recommend("P-001", limit=True)
	with pytest.raises(RuntimeError, match="must be fitted"):
		FeatureSimilarProducts().recommend("P-001")


def test_feature_works_without_optional_columns():
	catalog = TEXT_CATALOG.assign(subcategory="Bakery")
	assert FeatureSimilarProducts().fit(catalog).recommend("P-001")[0] == "P-002"


def test_feature_details_are_contract_ready():
	items = feature_model().recommend_details("P-001", limit=3)
	assert [item["product_id"] for item in items] == feature_model().recommend("P-001", limit=3)
	for item in items:
		assert set(item) == {"product_id", "score", "reason"}
		assert 0 < item["score"] <= 1
		assert "safe for you" not in item["reason"].lower()
	assert items[0]["product_id"] == "P-003"
	assert items[0]["reason"].startswith("Same category")


def test_feature_scores_are_sorted_and_deterministic():
	scores = [item["score"] for item in feature_model().recommend_details("P-001", limit=10)]
	assert scores == sorted(scores, reverse=True)
	assert feature_model().recommend("P-001") == feature_model().recommend("P-001")


CATALOG_PATH = Path(__file__).resolve().parents[2] / "flowshopper_resources" / "flowshopper_catalog.csv"


@pytest.mark.skipif(not CATALOG_PATH.exists(), reason="catalog not available")
def test_feature_real_catalog_never_recommends_other_format():
	catalog = pd.read_csv(CATALOG_PATH)
	model = FeatureSimilarProducts().fit(catalog)
	assert "FS-0296" not in model.recommend("FS-0295", limit=len(catalog))
	assert len(model.recommend("FS-0295")) == 5

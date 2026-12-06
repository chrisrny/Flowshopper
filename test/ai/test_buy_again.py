import math

import pandas as pd
import pytest

from buy_again import BuyAgainClassifier, add_labels, build_candidates, calibration_table, classification_scores, training_set
from evaluation import evaluate
from evaluation.split import temporal_split


def make_orders(rows):
	df = pd.DataFrame(rows, columns=["order_id", "user_id", "order_number", "order_date", "product_id", "quantity"])
	df["order_date"] = pd.to_datetime(df["order_date"])
	return df


# V-1 orders every 10 days, always P1, P2 only in the first order.
# V-2 orders twice, P3 both times.
ROWS = []
for i in range(10):
	date = pd.Timestamp("2026-06-01") + pd.Timedelta(days=10 * i)
	ROWS.append((f"A{i}", "V-1", i + 1, str(date.date()), "P1", 1))
	if i == 0:
		ROWS.append((f"A{i}", "V-1", i + 1, str(date.date()), "P2", 1))
ROWS += [("B0", "V-2", 1, "2026-07-01", "P3", 1), ("B1", "V-2", 2, "2026-08-20", "P3", 1), ("B1", "V-2", 2, "2026-08-20", "P4", 2)]
TRAIN = make_orders(ROWS)  # last order: 2026-08-30 (V-1) -> reference date 2026-08-31
CATALOG = pd.DataFrame({"id": [f"P{i}" for i in range(1, 6)], "category": "Food", "subcategory": "x"})
USERS = pd.DataFrame({"user_id": ["V-1", "V-2"]})


def pair(candidates, user, product):
	return candidates.set_index(["user_id", "product_id"]).loc[(user, product)]


def test_features_by_hand():
	c = build_candidates(TRAIN)
	p1 = pair(c, "V-1", "P1")
	assert p1["n_orders"] == 10 and p1["share"] == 1.0
	assert p1["days_since"] == 1          # last purchase 2026-08-30, reference 2026-08-31
	assert p1["interval"] == 10           # (2026-08-30 - 2026-06-01) / 9 = 90 / 9
	assert p1["log_due"] == pytest.approx(math.log1p(0.1))
	p2 = pair(c, "V-1", "P2")
	assert p2["n_orders"] == 1 and p2["days_since"] == 91
	assert p2["interval"] == 100          # bought once: mean gap 10 days * 10 orders
	p3 = pair(c, "V-2", "P3")
	assert p3["interval"] == 50 and p3["user_days_since"] == 11
	assert pair(c, "V-2", "P4")["n_orders"] == 1  # quantity 2 still counts as 1 order


def test_recency_feature():
	p1 = pair(build_candidates(TRAIN), "V-1", "P1")
	expected = sum(0.5 ** ((1 + 10 * i) / 60) for i in range(10))
	assert p1["recency"] == pytest.approx(expected)


def test_labels():
	c = add_labels(build_candidates(TRAIN), {"V-1": {"P1", "P5"}})
	assert set(c["user_id"]) == {"V-1"}  # V-2 has no next basket
	assert dict(zip(c["product_id"], c["label"])) == {"P1": 1, "P2": 0}


def test_training_set_stays_inside_train():
	examples = training_set(TRAIN)
	# Inner cutoff = 2026-08-31 - 31 days = 2026-07-31. V-1's next basket after it
	# is A6 (2026-08-10) = {P1}; V-2's is B1 = {P3, P4} but P4 was never bought before.
	labels = {(u, p): y for u, p, y in zip(examples["user_id"], examples["product_id"], examples["label"])}
	assert labels == {("V-1", "P1"): 1, ("V-1", "P2"): 0, ("V-2", "P3"): 1}


def test_unknown_kind():
	with pytest.raises(ValueError):
		BuyAgainClassifier("magic")
	with pytest.raises(ValueError):
		BuyAgainClassifier("boosting", min_probability=1)


@pytest.mark.parametrize("kind", ["logistic", "boosting"])
def test_classifier_on_shared_protocol(kind):
	test = make_orders([("C0", "V-1", 11, "2026-09-05", "P1", 1), ("C1", "V-2", 3, "2026-09-06", "P3", 1)])
	split = temporal_split(pd.concat([TRAIN, test], ignore_index=True), "2026-09-01")
	model = BuyAgainClassifier(kind)
	result = evaluate(model, split, CATALOG, USERS, ks=(1, 3))
	assert len(result.per_user) == 4
	recs = model.recommend("V-1", 3)
	assert recs[:2] == ["P1", "P2"] or recs[:2] == ["P2", "P1"]
	assert len(recs) == len(set(recs)) == 3
	assert model.recommend("V-NEW", 2) == model.popularity.ranking[:2]
	for _, reason in model.recommend_with_reasons("V-1", 3):
		assert len(reason) <= 80
	# Train ends 2026-08-30 -> days counted up to 2026-08-31.
	assert model.reason("V-1", "P1") == "You usually buy it every 10 days, last time was 1 day ago"
	assert model.reason("V-1", "P2") == "You bought it once, 91 days ago"
	assert model.reason("V-1", "P5") == "Popular with other villagers"


def test_classification_scores():
	scores = classification_scores([0.9, 0.8, 0.2, 0.1], [1, 1, 0, 0])
	assert scores["auc"] == 1.0 and scores["average_precision"] == 1.0
	assert classification_scores([0.1, 0.2, 0.8, 0.9], [1, 1, 0, 0])["auc"] == 0.0


def test_min_probability_stays_quiet():
	model = BuyAgainClassifier("logistic").fit(TRAIN, CATALOG, USERS)
	probabilities = model.by_pair["probability"]
	threshold = float(probabilities.loc[("V-1", "P1")])  # P1 is bought every time: kept, P2 is not
	quiet = BuyAgainClassifier("logistic", min_probability=threshold).fit(TRAIN, CATALOG, USERS)
	recs = quiet.recommend("V-1", 3)
	assert recs and all(probabilities.loc[("V-1", p)] >= threshold for p in recs)
	assert "P2" not in recs  # no popularity filling either
	assert quiet.recommend("V-NEW", 3) == []


def test_calibration_table():
	table = calibration_table([0.05, 0.05, 0.95, 0.95], [0, 0, 1, 1], bins=(0, 0.5, 1))
	assert table["bought_again"].tolist() == [0.0, 1.0] and table["pairs"].tolist() == [2, 2]

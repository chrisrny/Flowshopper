import pandas as pd
import pytest

from evaluation import PopularityRecommender, Recommender, evaluate
from evaluation.split import temporal_split
from test_split import ORDERS

CATALOG = pd.DataFrame({"id": [f"P{i}" for i in range(1, 7)], "category": "Food", "subcategory": "x"})
USERS = pd.DataFrame({"user_id": ["V-1", "V-2", "V-3"]})


class Fixed(Recommender):
	name = "fixed"

	def __init__(self, recs):
		self.recs = recs

	def fit(self, train, catalog, users):
		self.seen_dates = train["order_date"]
		return self

	def recommend(self, user_id, k):
		return self.recs  # volontairement sans tronquer à k


def split():
	return temporal_split(ORDERS, "2026-09-01")


def test_popularity_ranking():
	# Train : P1 dans O1 et O2 (2 commandes), P2 dans O1 et O5 (2), autres 0.
	model = PopularityRecommender().fit(split().train, CATALOG, USERS)
	assert model.ranking == ["P1", "P2"]  # ex aequo départagés par id
	assert model.recommend("V-404", 5) == ["P1", "P2"]


def test_evaluate_popularity_by_hand():
	result = evaluate(PopularityRecommender(), split(), CATALOG, USERS, ks=(1, 2))
	rows = result.per_user.set_index(["user_id", "k"])
	# V-1 : panier {P1, P3}, recos [P1, P2]
	assert rows.loc[("V-1", 1), "precision"] == 1.0
	assert rows.loc[("V-1", 2), "precision"] == 0.5
	assert rows.loc[("V-1", 2), "recall"] == 0.5
	# V-3 : panier {P5}, aucune bonne reco
	assert rows.loc[("V-3", 2), "hit_rate"] == 0.0
	assert rows.loc[("V-3", 2), "segment"] == "0 (cold start)"
	summary = result.summary().set_index("k")
	assert summary.loc[2, "precision"] == pytest.approx((0.5 + 0.0) / 2)
	assert result.coverage[2] == pytest.approx(2 / 6)


def test_model_only_sees_train():
	model = Fixed(["P1"])
	evaluate(model, split(), CATALOG, USERS)
	assert model.seen_dates.max() < pd.Timestamp("2026-09-01")


@pytest.mark.parametrize("bad", [["P1", "P1"], ["NOPE"], ("P1",), ["P1", "P2", "P3", "P4", "P5", "P6"]])
def test_invalid_recommendations_are_rejected(bad):
	with pytest.raises((ValueError, TypeError)):
		evaluate(Fixed(bad), split(), CATALOG, USERS, ks=(1, 5))


def test_users_to_eval_subset():
	result = evaluate(PopularityRecommender(), split(), CATALOG, USERS, users_to_eval=["V-3"])
	assert set(result.per_user["user_id"]) == {"V-3"}
	assert list(result.by_segment(5)["segment"]) == ["0 (cold start)"]

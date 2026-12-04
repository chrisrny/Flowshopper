"""Binary classifiers for "Buy it again".

The model predicts, for each product the villager already bought, the
probability that it is in their next basket, then recommends the k most
probable ones. With `min_probability`, a product is only suggested when
the model believes it is in the next basket: suggesting nothing is better
than suggesting the wrong thing.

No leakage: fit(train) never looks after the end of `train`. It cuts its
own train set one month before its end (inner cutoff): features are
computed before the inner cutoff, labels come from the first basket after
it. Then the features are recomputed on the whole train set for
recommend().
"""
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from evaluation import PopularityRecommender, Recommender, temporal_split

from .features import FEATURES, add_labels, build_candidates

INNER_WINDOW_DAYS = 31
# Used by the service. The probabilities are calibrated (checked on the validation
# split, see README): below 0.5 the product is more likely not to be bought.
MIN_PROBABILITY = 0.5


def _days(n):
	return f"{n} day" if n == 1 else f"{n} days"


def make_classifier(kind):
	if kind == "logistic":
		return make_pipeline(StandardScaler(), LogisticRegression(max_iter=1000))
	if kind == "boosting":
		return HistGradientBoostingClassifier(max_iter=200, learning_rate=0.05, random_state=0)
	raise ValueError(f"Unknown classifier kind: {kind!r} (expected 'logistic' or 'boosting')")


def training_set(train, window_days=INNER_WINDOW_DAYS):
	"""Labeled examples built inside `train` only."""
	inner_cutoff = train["order_date"].max() + pd.Timedelta(days=1) - pd.Timedelta(days=window_days)
	inner = temporal_split(train, inner_cutoff)
	return add_labels(build_candidates(inner.train), inner.test_baskets)


class BuyAgainClassifier(Recommender):

	def __init__(self, kind="boosting", min_probability=0.0):
		make_classifier(kind)  # fails early on an unknown kind
		if not 0 <= min_probability < 1:
			raise ValueError("min_probability must be in [0, 1)")
		self.kind = kind
		self.min_probability = min_probability
		self.name = f"buy_again_{kind}" + (f"_min{min_probability:g}" if min_probability else "")

	def fit(self, train, catalog, users):
		examples = training_set(train)
		if examples["label"].nunique() < 2:
			raise ValueError("The training set needs both bought-again and not-bought-again examples")
		self.classifier = make_classifier(self.kind).fit(examples[FEATURES], examples["label"])

		self.candidates = build_candidates(train)
		self.candidates["probability"] = self.predict_proba(self.candidates)
		ranked = self.candidates.sort_values(["user_id", "probability", "product_id"], ascending=[True, False, True])
		confident = ranked[ranked["probability"] >= self.min_probability]
		self.user_ranking = {u: g["product_id"].tolist() for u, g in confident.groupby("user_id")}
		self.by_pair = ranked.set_index(["user_id", "product_id"])
		self.popularity = PopularityRecommender().fit(train, catalog, users)
		return self

	def predict_proba(self, candidates):
		return self.classifier.predict_proba(candidates[FEATURES])[:, 1]

	def recommend(self, user_id, k):
		recs = self.user_ranking.get(user_id, [])[:k]
		if self.min_probability:
			return recs  # stay quiet instead of filling with products the model does not believe in
		if len(recs) < k:
			seen = set(recs)
			recs = recs + [p for p in self.popularity.ranking if p not in seen][:k - len(recs)]
		return recs

	def reason(self, user_id, product_id):
		if (user_id, product_id) not in self.by_pair.index:
			return "Popular with other villagers"
		row = self.by_pair.loc[(user_id, product_id)]
		# Days are counted up to the day after the last train order (the cutoff in practice).
		days = int(row["days_since"])
		if row["n_orders"] == 1:
			return f"You bought it once, {_days(days)} ago"
		return f"You usually buy it every {_days(round(row['interval']))}, last time was {_days(days)} ago"

	def recommend_with_reasons(self, user_id, k):
		return [(p, self.reason(user_id, p)) for p in self.recommend(user_id, k)]

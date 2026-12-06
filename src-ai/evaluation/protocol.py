"""Shared recommender interface and evaluation function.

To plug in a model: subclass Recommender, write fit() and recommend(),
then call evaluate(model, split, catalog, users).
Every feature (A and B) goes through this same protocol.
"""
import time
from abc import ABC, abstractmethod

import pandas as pd

from .metrics import catalog_coverage, hit_rate_at_k, ndcg_at_k, precision_at_k, recall_at_k

DEFAULT_KS = (5, 10)
"""k = 5: default API limit (DECISIONS.md D-003); k = 10: maximum limit."""

SEGMENTS = [(0, 0, "0 (cold start)"), (1, 4, "1-4"), (5, 14, "5-14"), (15, None, "15+")]
"""Buckets of number of orders in train, to read results by profile."""


def segment_of(n_orders):
	for low, high, label in SEGMENTS:
		if n_orders >= low and (high is None or n_orders <= high):
			return label
	raise ValueError(f"Invalid number of orders: {n_orders}")


class Recommender(ABC):
	"""A recommender ONLY sees the train set given to fit()."""

	name = "recommender"

	@abstractmethod
	def fit(self, train, catalog, users):
		"""Learns from the train orders. Must return self."""

	@abstractmethod
	def recommend(self, user_id, k):
		"""Returns at most k distinct product_id, from most to least recommended.

		user_id may be missing from train (cold start): still return
		something (or an empty list).
		"""


def _check_recs(recs, k, user_id, catalog_ids, name):
	if not isinstance(recs, list):
		raise TypeError(f"{name}.recommend({user_id!r}) must return a list, not {type(recs).__name__}")
	if len(recs) > k:
		raise ValueError(f"{name}.recommend({user_id!r}, {k}) returned {len(recs)} products")
	if len(set(recs)) != len(recs):
		raise ValueError(f"{name}.recommend({user_id!r}) contains duplicates")
	unknown = [p for p in recs if p not in catalog_ids]
	if unknown:
		raise ValueError(f"{name}.recommend({user_id!r}) contains products not in the catalog: {unknown[:3]}")


class EvalResult:
	def __init__(self, name, per_user, coverage, fit_seconds, recommend_ms):
		self.name = name
		self.per_user = per_user
		"""One row per (villager, k): precision, recall, ndcg, hit_rate."""
		self.coverage = coverage
		"""k -> catalog coverage."""
		self.fit_seconds = fit_seconds
		self.recommend_ms = recommend_ms
		"""Mean time of one recommend() call, in milliseconds."""

	def summary(self):
		"""Means over the test villagers, one row per k."""
		table = self.per_user.groupby("k")[["precision", "recall", "ndcg", "hit_rate"]].mean()
		table["coverage"] = pd.Series(self.coverage)
		table.insert(0, "model", self.name)
		table["fit_s"] = round(self.fit_seconds, 2)
		table["reco_ms"] = round(self.recommend_ms, 3)
		return table.reset_index()

	def by_segment(self, k=DEFAULT_KS[0]):
		"""Means by bucket of past orders (useful for cold start)."""
		rows = self.per_user[self.per_user["k"] == k]
		order = [label for _, _, label in SEGMENTS]
		table = rows.groupby("segment")[["precision", "recall", "ndcg", "hit_rate"]].mean()
		table["users"] = rows.groupby("segment").size()
		table = table.reindex([s for s in order if s in table.index])
		table.insert(0, "model", self.name)
		return table.reset_index()


def evaluate(recommender, split, catalog, users, ks=DEFAULT_KS, users_to_eval=None):
	"""Trains the model on split.train, then scores it on split.test_baskets.

	users_to_eval: optional subset of villagers (e.g. only cold start ones).
	Default: every villager in the test set.
	"""
	name = getattr(recommender, "name", type(recommender).__name__)
	catalog_ids = set(catalog["id"])
	k_max = max(ks)

	start = time.perf_counter()
	recommender.fit(split.train, catalog, users)
	fit_seconds = time.perf_counter() - start

	targets = sorted(split.test_baskets) if users_to_eval is None else sorted(set(users_to_eval) & set(split.test_baskets))
	if not targets:
		raise ValueError("No villager to evaluate")

	rows, all_recs, reco_time = [], [], 0.0
	for user_id in targets:
		start = time.perf_counter()
		recs = recommender.recommend(user_id, k_max)
		reco_time += time.perf_counter() - start
		_check_recs(recs, k_max, user_id, catalog_ids, name)
		all_recs.append(recs)
		relevant = split.test_baskets[user_id]
		n_orders = split.n_train_orders.get(user_id, 0)
		for k in ks:
			rows.append({
				"user_id": user_id,
				"k": k,
				"n_train_orders": n_orders,
				"segment": segment_of(n_orders),
				"precision": precision_at_k(recs, relevant, k),
				"recall": recall_at_k(recs, relevant, k),
				"ndcg": ndcg_at_k(recs, relevant, k),
				"hit_rate": hit_rate_at_k(recs, relevant, k),
			})

	coverage = {k: catalog_coverage(all_recs, len(catalog_ids), k) for k in ks}
	return EvalResult(name, pd.DataFrame(rows), coverage, fit_seconds, 1000 * reco_time / len(targets))


def compare(recommenders, split, catalog, users, ks=DEFAULT_KS, users_to_eval=None):
	"""Evaluates several models with exactly the same protocol; returns a table."""
	results = [evaluate(r, split, catalog, users, ks, users_to_eval) for r in recommenders]
	return pd.concat([r.summary() for r in results], ignore_index=True), results

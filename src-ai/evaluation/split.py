"""Temporal train/test split shared by every feature.

Rule: pick a cutoff date T.
- train = every order line dated strictly before T;
- test  = for each villager who orders on or after T, their FIRST order
  on or after T (their "next basket").
Later orders (after that first basket) are not used.
No model ever sees information from after T: no leakage.

To tune hyperparameters without looking at the test set, split
split.train again with an earlier date (see validation_split).
"""
from dataclasses import dataclass, field

import pandas as pd

DEFAULT_CUTOFF = "2026-09-01"
DEFAULT_VALIDATION_CUTOFF = "2026-08-01"


@dataclass
class Split:
	cutoff: pd.Timestamp
	train: pd.DataFrame
	test: pd.DataFrame
	"""Order lines of the test baskets (one order per villager)."""
	test_baskets: dict = field(default_factory=dict)
	"""user_id -> set of product_id in the test basket (the ground truth)."""
	n_train_orders: dict = field(default_factory=dict)
	"""user_id -> number of orders of the villager in train (0 = cold start)."""

	def describe(self):
		return {
			"cutoff": str(self.cutoff.date()),
			"train_orders": int(self.train["order_id"].nunique()),
			"train_lines": int(len(self.train)),
			"test_users": len(self.test_baskets),
			"test_lines": int(len(self.test)),
			"test_users_cold_start": sum(1 for u in self.test_baskets if self.n_train_orders.get(u, 0) == 0),
		}


def temporal_split(orders, cutoff=DEFAULT_CUTOFF):
	cutoff = pd.Timestamp(cutoff)
	train = orders[orders["order_date"] < cutoff].copy()
	after = orders[orders["order_date"] >= cutoff]
	if train.empty or after.empty:
		raise ValueError(f"Cutoff {cutoff.date()} leaves an empty train or test set")

	# First basket after T: earliest date, then smallest order_number
	# (so two orders on the same day are still ordered).
	firsts = (
		after[["user_id", "order_id", "order_date", "order_number"]]
		.drop_duplicates("order_id")
		.sort_values(["user_id", "order_date", "order_number"])
		.drop_duplicates("user_id")
	)
	test = after[after["order_id"].isin(firsts["order_id"])].copy()

	test_baskets = {u: set(g) for u, g in test.groupby("user_id")["product_id"]}
	counts = train.groupby("user_id")["order_id"].nunique()
	n_train_orders = {u: int(counts.get(u, 0)) for u in test_baskets}

	if not train["order_date"].max() < cutoff <= test["order_date"].min():
		raise RuntimeError("Data leakage: train contains orders from after the cutoff")
	return Split(cutoff, train.reset_index(drop=True), test.reset_index(drop=True), test_baskets, n_train_orders)


def validation_split(train, cutoff=DEFAULT_VALIDATION_CUTOFF):
	"""Split inside the train set, to tune hyperparameters."""
	return temporal_split(train, cutoff)

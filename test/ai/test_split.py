import pandas as pd
import pytest

from evaluation.split import temporal_split


def make_orders(rows):
	df = pd.DataFrame(rows, columns=["order_id", "user_id", "order_number", "order_date", "product_id", "quantity"])
	df["order_date"] = pd.to_datetime(df["order_date"])
	return df


ORDERS = make_orders([
	# V-1 : 2 commandes avant T, puis 2 après -> test = O3 seulement
	("O1", "V-1", 1, "2026-08-01", "P1", 1),
	("O1", "V-1", 1, "2026-08-01", "P2", 2),
	("O2", "V-1", 2, "2026-08-20", "P1", 1),
	("O3", "V-1", 3, "2026-09-03", "P1", 1),
	("O3", "V-1", 3, "2026-09-03", "P3", 1),
	("O4", "V-1", 4, "2026-09-20", "P4", 1),
	# V-2 : commande uniquement avant T -> pas dans le test
	("O5", "V-2", 1, "2026-08-10", "P2", 1),
	# V-3 : nouveau villageois, première commande après T -> cold start
	("O6", "V-3", 1, "2026-09-01", "P5", 1),
	("O7", "V-3", 2, "2026-09-02", "P6", 1),
])


def test_no_leakage():
	split = temporal_split(ORDERS, "2026-09-01")
	assert split.train["order_date"].max() < pd.Timestamp("2026-09-01")
	assert set(split.train["order_id"]) == {"O1", "O2", "O5"}


def test_test_is_first_basket_after_cutoff():
	split = temporal_split(ORDERS, "2026-09-01")
	assert set(split.test["order_id"]) == {"O3", "O6"}  # pas O4 ni O7
	assert split.test_baskets == {"V-1": {"P1", "P3"}, "V-3": {"P5"}}


def test_cutoff_day_belongs_to_test():
	split = temporal_split(ORDERS, "2026-09-01")
	assert "O6" in set(split.test["order_id"])


def test_train_order_counts_and_cold_start():
	split = temporal_split(ORDERS, "2026-09-01")
	assert split.n_train_orders == {"V-1": 2, "V-3": 0}
	assert split.describe()["test_users_cold_start"] == 1


def test_same_day_orders_use_order_number():
	orders = make_orders([
		("O1", "V-1", 1, "2026-08-01", "P1", 1),
		("O3", "V-1", 3, "2026-09-05", "P3", 1),
		("O2", "V-1", 2, "2026-09-05", "P2", 1),
	])
	split = temporal_split(orders, "2026-09-01")
	assert split.test_baskets == {"V-1": {"P2"}}


def test_empty_side_is_an_error():
	with pytest.raises(ValueError):
		temporal_split(ORDERS, "2030-01-01")

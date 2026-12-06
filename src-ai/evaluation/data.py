"""Loading of the files in flowshopper_resources/.

Every function accepts an explicit path; otherwise it reads the
flowshopper_resources/ folder at the root of the repository.
"""
from pathlib import Path

import pandas as pd

RESOURCES_DIR = Path(__file__).resolve().parents[2] / "flowshopper_resources"

ORDER_COLUMNS = ["order_id", "user_id", "order_number", "order_date", "product_id", "quantity"]


def _check_columns(df, expected, name):
	missing = [c for c in expected if c not in df.columns]
	if missing:
		raise ValueError(f"{name}: missing columns {missing}")


def load_orders(path=None):
	"""Purchase history: one row = one product in one order.

	order_date is parsed as a datetime; rows are sorted by villager,
	order number, then product.
	"""
	path = Path(path) if path else RESOURCES_DIR / "flowshopper_orders.csv"
	orders = pd.read_csv(path, dtype={"order_id": str, "user_id": str, "product_id": str})
	_check_columns(orders, ORDER_COLUMNS, path.name)
	orders["order_date"] = pd.to_datetime(orders["order_date"], format="%Y-%m-%d")
	return orders.sort_values(["user_id", "order_number", "product_id"]).reset_index(drop=True)


def load_catalog(path=None):
	"""Product catalog. Empty text fields (labels, allergens) stay as ""."""
	path = Path(path) if path else RESOURCES_DIR / "flowshopper_catalog.csv"
	catalog = pd.read_csv(path, dtype={"id": str, "labels": str, "allergens": str}, keep_default_na=False)
	_check_columns(catalog, ["id", "category", "subcategory"], path.name)
	return catalog


def load_users(path=None):
	"""Villagers. Empty fields (diets, allergens, categories) stay as ""."""
	path = Path(path) if path else RESOURCES_DIR / "flowshopper_users.csv"
	users = pd.read_csv(path, dtype=str, keep_default_na=False)
	_check_columns(users, ["user_id"], path.name)
	return users

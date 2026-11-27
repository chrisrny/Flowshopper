"""Chargement des fichiers de flowshopper_resources/.

Toutes les fonctions acceptent un chemin explicite ; sinon elles lisent le
dossier flowshopper_resources/ à la racine du dépôt.
"""
from pathlib import Path

import pandas as pd

RESOURCES_DIR = Path(__file__).resolve().parents[2] / "flowshopper_resources"

ORDER_COLUMNS = ["order_id", "user_id", "order_number", "order_date", "product_id", "quantity"]


def _check_columns(df, expected, name):
	missing = [c for c in expected if c not in df.columns]
	if missing:
		raise ValueError(f"{name} : colonnes manquantes {missing}")


def load_orders(path=None):
	"""Historique d'achats : une ligne = un produit dans une commande.

	order_date est converti en datetime ; les lignes sont triées par
	villageois, numéro de commande puis produit.
	"""
	path = Path(path) if path else RESOURCES_DIR / "flowshopper_orders.csv"
	orders = pd.read_csv(path, dtype={"order_id": str, "user_id": str, "product_id": str})
	_check_columns(orders, ORDER_COLUMNS, path.name)
	orders["order_date"] = pd.to_datetime(orders["order_date"], format="%Y-%m-%d")
	return orders.sort_values(["user_id", "order_number", "product_id"]).reset_index(drop=True)


def load_catalog(path=None):
	"""Catalogue produits. Les champs texte vides (labels, allergens) restent "" ."""
	path = Path(path) if path else RESOURCES_DIR / "flowshopper_catalog.csv"
	catalog = pd.read_csv(path, dtype={"id": str, "labels": str, "allergens": str}, keep_default_na=False)
	_check_columns(catalog, ["id", "category", "subcategory"], path.name)
	return catalog


def load_users(path=None):
	"""Villageois. Les champs vides (régimes, allergènes, catégories) restent "" ."""
	path = Path(path) if path else RESOURCES_DIR / "flowshopper_users.csv"
	users = pd.read_csv(path, dtype=str, keep_default_na=False)
	_check_columns(users, ["user_id"], path.name)
	return users

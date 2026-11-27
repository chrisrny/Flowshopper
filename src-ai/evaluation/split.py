"""Split temporel train/test commun à toutes les fonctionnalités.

Règle : on choisit une date de coupure T.
- train = toutes les lignes de commande datées strictement avant T ;
- test  = pour chaque villageois qui commande à partir de T, sa PREMIÈRE
  commande à partir de T (son « prochain panier »).
Les commandes suivantes (après ce premier panier) ne servent à rien.
Aucun modèle ne voit donc d'information postérieure à T : pas de fuite.

Pour régler des hyperparamètres sans regarder le test, refaire un split
sur split.train avec une date plus tôt (voir validation_split).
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
	"""Lignes des paniers de test (une commande par villageois)."""
	test_baskets: dict = field(default_factory=dict)
	"""user_id -> set des product_id du panier de test (la vérité terrain)."""
	n_train_orders: dict = field(default_factory=dict)
	"""user_id -> nombre de commandes du villageois dans le train (0 = cold start)."""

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
		raise ValueError(f"La coupure {cutoff.date()} laisse un train ou un test vide")

	# Premier panier après T : date la plus tôt, puis plus petit order_number
	# (deux commandes le même jour restent départagées).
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
		raise RuntimeError("Fuite de données : le train contient des commandes postérieures à la coupure")
	return Split(cutoff, train.reset_index(drop=True), test.reset_index(drop=True), test_baskets, n_train_orders)


def validation_split(train, cutoff=DEFAULT_VALIDATION_CUTOFF):
	"""Split à l'intérieur du train, pour régler les hyperparamètres."""
	return temporal_split(train, cutoff)

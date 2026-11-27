"""Baseline commune : popularité globale.

Recommande à tout le monde les produits présents dans le plus grand nombre
de commandes du train. Même liste pour chaque villageois : c'est la
référence que chaque approche doit battre.
"""
from .protocol import Recommender


class PopularityRecommender(Recommender):
	name = "popularity"

	def fit(self, train, catalog, users):
		# Nombre de commandes distinctes contenant le produit (la quantité
		# achetée ne compte pas : 3 pommes dans une commande = 1).
		counts = train.drop_duplicates(["order_id", "product_id"]).groupby("product_id").size()
		# Ex aequo départagés par id produit : résultat déterministe.
		ranked = counts.reset_index(name="n").sort_values(["n", "product_id"], ascending=[False, True])
		self.ranking = ranked["product_id"].tolist()
		self.counts = counts.to_dict()
		return self

	def recommend(self, user_id, k):
		return self.ranking[:k]

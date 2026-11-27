"""Métriques de ranking pour UN villageois.

recs     : liste ordonnée de product_id recommandés (le 1er = le meilleur)
relevant : ensemble des product_id réellement achetés (panier de test)
Pertinence binaire : un produit est soit dans le panier, soit pas.
"""
import math


def hits_at_k(recs, relevant, k):
	return sum(1 for p in recs[:k] if p in relevant)


def precision_at_k(recs, relevant, k):
	"""Part des k recommandations qui sont dans le panier.

	On divise toujours par k : proposer moins de k produits ne rapporte rien.
	"""
	return hits_at_k(recs, relevant, k) / k


def recall_at_k(recs, relevant, k):
	"""Part du panier retrouvée dans les k recommandations."""
	if not relevant:
		raise ValueError("recall_at_k : panier de test vide")
	return hits_at_k(recs, relevant, k) / len(relevant)


def hit_rate_at_k(recs, relevant, k):
	"""1 si au moins une des k recommandations est dans le panier, sinon 0."""
	return 1.0 if hits_at_k(recs, relevant, k) > 0 else 0.0


def ndcg_at_k(recs, relevant, k):
	"""NDCG binaire : récompense davantage les bons produits placés en haut.

	DCG  = somme sur les positions i (0, 1, …) des bons produits de 1 / log2(i + 2)
	IDCG = DCG du classement idéal (min(k, |panier|) bons produits en tête)
	"""
	if not relevant:
		raise ValueError("ndcg_at_k : panier de test vide")
	dcg = sum(1 / math.log2(i + 2) for i, p in enumerate(recs[:k]) if p in relevant)
	idcg = sum(1 / math.log2(i + 2) for i in range(min(k, len(relevant))))
	return dcg / idcg


def catalog_coverage(all_recs, catalog_size, k):
	"""Part du catalogue qui apparaît au moins une fois dans les top-k de tous les villageois."""
	seen = set()
	for recs in all_recs:
		seen.update(recs[:k])
	return len(seen) / catalog_size

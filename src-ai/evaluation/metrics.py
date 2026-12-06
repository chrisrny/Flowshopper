"""Ranking metrics for ONE villager.

recs     : ordered list of recommended product_id (first = best)
relevant : set of product_id actually bought (test basket)
Binary relevance: a product is either in the basket or not.
"""
import math


def hits_at_k(recs, relevant, k):
	return sum(1 for p in recs[:k] if p in relevant)


def precision_at_k(recs, relevant, k):
	"""Share of the k recommendations that are in the basket.

	Always divided by k: recommending fewer than k products earns nothing.
	"""
	return hits_at_k(recs, relevant, k) / k


def recall_at_k(recs, relevant, k):
	"""Share of the basket found in the k recommendations."""
	if not relevant:
		raise ValueError("recall_at_k: empty test basket")
	return hits_at_k(recs, relevant, k) / len(relevant)


def hit_rate_at_k(recs, relevant, k):
	"""1 if at least one of the k recommendations is in the basket, else 0."""
	return 1.0 if hits_at_k(recs, relevant, k) > 0 else 0.0


def ndcg_at_k(recs, relevant, k):
	"""Binary NDCG: rewards good products placed near the top more.

	DCG  = sum over the positions i (0, 1, ...) of good products of 1 / log2(i + 2)
	IDCG = DCG of the ideal ranking (min(k, |basket|) good products first)
	"""
	if not relevant:
		raise ValueError("ndcg_at_k: empty test basket")
	dcg = sum(1 / math.log2(i + 2) for i, p in enumerate(recs[:k]) if p in relevant)
	idcg = sum(1 / math.log2(i + 2) for i in range(min(k, len(relevant))))
	return dcg / idcg


def catalog_coverage(all_recs, catalog_size, k):
	"""Share of the catalog that appears at least once in the top-k of all villagers."""
	seen = set()
	for recs in all_recs:
		seen.update(recs[:k])
	return len(seen) / catalog_size

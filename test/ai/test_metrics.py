import math

import pytest

from evaluation.metrics import catalog_coverage, hit_rate_at_k, ndcg_at_k, precision_at_k, recall_at_k

# Panier réel : A, B, C. Recommandations : A (bon), X, B (bon), Y, Z.
RECS = ["A", "X", "B", "Y", "Z"]
BASKET = {"A", "B", "C"}


def test_precision():
	assert precision_at_k(RECS, BASKET, 5) == 2 / 5
	assert precision_at_k(RECS, BASKET, 1) == 1.0
	assert precision_at_k(RECS, BASKET, 2) == 1 / 2


def test_precision_divides_by_k_even_with_short_list():
	assert precision_at_k(["A"], BASKET, 5) == 1 / 5


def test_recall():
	assert recall_at_k(RECS, BASKET, 5) == 2 / 3
	assert recall_at_k(RECS, BASKET, 2) == 1 / 3


def test_hit_rate():
	assert hit_rate_at_k(RECS, BASKET, 5) == 1.0
	assert hit_rate_at_k(["X", "Y"], BASKET, 2) == 0.0


def test_ndcg_by_hand():
	# Bons produits aux positions 0 et 2 : DCG = 1/log2(2) + 1/log2(4) = 1 + 0.5
	# Idéal (3 bons produits en tête) : 1 + 1/log2(3) + 1/log2(4)
	expected = 1.5 / (1 + 1 / math.log2(3) + 0.5)
	assert ndcg_at_k(RECS, BASKET, 5) == pytest.approx(expected)


def test_ndcg_perfect_and_zero():
	assert ndcg_at_k(["A", "B", "C"], BASKET, 3) == pytest.approx(1.0)
	assert ndcg_at_k(["X", "Y"], BASKET, 2) == 0.0
	# Panier d'un seul produit placé en tête : parfait même à k = 5
	assert ndcg_at_k(["A", "X"], {"A"}, 5) == pytest.approx(1.0)


def test_empty_basket_is_an_error():
	with pytest.raises(ValueError):
		recall_at_k(RECS, set(), 5)
	with pytest.raises(ValueError):
		ndcg_at_k(RECS, set(), 5)


def test_coverage():
	all_recs = [["A", "B", "C"], ["A", "D", "E"]]
	assert catalog_coverage(all_recs, 10, 2) == 3 / 10  # A, B, D
	assert catalog_coverage(all_recs, 10, 3) == 5 / 10

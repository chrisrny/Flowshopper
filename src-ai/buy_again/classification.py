"""Binary-classification metrics on the test set, for any scoring model."""
from sklearn.metrics import average_precision_score, roc_auc_score

from .features import add_labels, build_candidates


def test_examples(split):
	"""Candidates of the test villagers (features before T) with their true label."""
	return add_labels(build_candidates(split.train), split.test_baskets)


def classification_scores(scores, labels):
	"""AUC (1 = perfect separation, 0.5 = random) and average precision."""
	return {"auc": roc_auc_score(labels, scores), "average_precision": average_precision_score(labels, scores)}

"""Binary-classification metrics on the test set, for any scoring model."""
import pandas as pd
from sklearn.metrics import average_precision_score, roc_auc_score

from .features import add_labels, build_candidates


def test_examples(split):
	"""Candidates of the test villagers (features before T) with their true label."""
	return add_labels(build_candidates(split.train), split.test_baskets)


def classification_scores(scores, labels):
	"""AUC (1 = perfect separation, 0.5 = random) and average precision."""
	return {"auc": roc_auc_score(labels, scores), "average_precision": average_precision_score(labels, scores)}


def calibration_table(scores, labels, bins=(0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1)):
	"""Share of products really bought again, by predicted probability (calibrated if the two match)."""
	df = pd.DataFrame({"probability": scores, "label": labels})
	df["bin"] = pd.cut(df["probability"], bins, include_lowest=True)
	return df.groupby("bin", observed=True).agg(predicted=("probability", "mean"), bought_again=("label", "mean"), pairs=("label", "size")).reset_index()

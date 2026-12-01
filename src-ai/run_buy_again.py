"""Evaluates the "Buy it again" approaches with the shared protocol.

Usage (from the repository root):
	python3 src-ai/run_buy_again.py
"""
import pandas as pd

from buy_again import BuyAgainClassifier, classification_scores, test_examples
from evaluation import compare, load_catalog, load_orders, load_users, temporal_split
from usual import FrequencyRecommender


def main():
	orders, catalog, users = load_orders(), load_catalog(), load_users()
	split = temporal_split(orders)
	print("Split:", split.describe())

	models = [FrequencyRecommender(), FrequencyRecommender(60), BuyAgainClassifier("logistic"), BuyAgainClassifier("boosting")]
	table, results = compare(models, split, catalog, users)

	# Classification view: every product a test villager bought before T.
	examples = test_examples(split)
	scores = {
		"frequency": examples["share"],
		"frequency_recency_hl60": examples["recency"],
		"buy_again_logistic": models[2].predict_proba(examples),
		"buy_again_boosting": models[3].predict_proba(examples),
	}
	auc = pd.DataFrame([{"model": name, **classification_scores(s, examples["label"])} for name, s in scores.items()])

	with pd.option_context("display.width", 140, "display.float_format", "{:.4f}".format):
		print(f"\nClassification ({len(examples)} pairs, {examples['label'].mean():.1%} bought again):")
		print(auc.to_string(index=False))
		print("\nRanking (shared protocol):")
		print(table.to_string(index=False))
		print(f"\nBy profile ({models[3].name}, k = 5):")
		print(results[3].by_segment(5).to_string(index=False))

	example = sorted(split.test_baskets)[0]
	print(f"\nExample for {example}:")
	for product_id, reason in models[3].recommend_with_reasons(example, 5):
		print(f"  {product_id}: {reason}")


if __name__ == "__main__":
	main()

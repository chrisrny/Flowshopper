"""Evaluates the "Buy it again" approaches with the shared protocol.

Usage (from the repository root):
	python3 src-ai/run_buy_again.py
"""
import pandas as pd

from buy_again import MIN_PROBABILITY, BuyAgainClassifier, calibration_table, classification_scores, test_examples
from evaluation import compare, load_catalog, load_orders, load_users, temporal_split
from evaluation.split import validation_split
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

	# Confidence: the threshold relies on calibrated probabilities, checked on the validation split only.
	validation = validation_split(split.train)
	model = BuyAgainClassifier("boosting").fit(validation.train, catalog, users)
	val_examples = test_examples(validation)
	calibration = calibration_table(model.predict_proba(val_examples), val_examples["label"])

	# Effect of the threshold used by the service, on the test set.
	quiet = BuyAgainClassifier("boosting", MIN_PROBABILITY)
	quiet_table, _ = compare([quiet], split, catalog, users, ks=(5,))
	with_history = [u for u in split.test_baskets if split.n_train_orders.get(u, 0) > 0]
	rows = []
	for model in (models[3], quiet):
		lists = {u: model.recommend(u, 5) for u in with_history}
		shown = sum(len(recs) for recs in lists.values())
		hits = sum(len(set(recs) & split.test_baskets[u]) for u, recs in lists.items())
		rows.append({
			"model": model.name,
			"products_shown": shown / len(lists),
			"shown_and_bought": hits / shown,
			"short_lists": sum(len(recs) < 5 for recs in lists.values()) / len(lists),
			"empty_lists": sum(not recs for recs in lists.values()) / len(lists),
		})

	with pd.option_context("display.width", 140, "display.float_format", "{:.4f}".format):
		print("\nCalibration (validation split): share bought again by predicted probability")
		print(calibration.to_string(index=False))
		print(f"\nThreshold {MIN_PROBABILITY} (shared protocol, k = 5; Precision@k still divides by 5):")
		print(quiet_table.to_string(index=False))
		print(f"\nWhat the {len(with_history)} test villagers with a history see (k = 5):")
		print(pd.DataFrame(rows).to_string(index=False))

	example = sorted(split.test_baskets)[0]
	print(f"\nExample for {example}:")
	for product_id, reason in models[3].recommend_with_reasons(example, 5):
		print(f"  {product_id}: {reason}")


if __name__ == "__main__":
	main()

"""Choice of the half-life on the VALIDATION split (never on the test set)."""
from evaluation import compare
from evaluation.split import validation_split

from .recommenders import FrequencyRecommender

HALF_LIFE_CANDIDATES = (14, 30, 60, 120, 240)


def tune_half_life(train, catalog, users, candidates=HALF_LIFE_CANDIDATES, k=5):
	"""Returns (best half-life, validation table). Best = highest NDCG@k."""
	split = validation_split(train)
	models = [FrequencyRecommender(h) for h in candidates]
	table, _ = compare(models, split, catalog, users, ks=(k,))
	table["half_life_days"] = list(candidates)
	best = int(table.sort_values(["ndcg", "half_life_days"], ascending=[False, True]).iloc[0]["half_life_days"])
	return best, table

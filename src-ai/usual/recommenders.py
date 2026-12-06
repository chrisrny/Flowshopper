"""Recommenders for "Your usual products" and "Popular on the island".

- FrequencyRecommender: the products the villager bought in the most orders.
- FrequencyRecommender(half_life_days=30): same, but an old purchase counts
  less (its weight is halved every half_life_days days).
- TrendingRecommender: products bought in the most orders over the last
  N days, the same list for everyone ("Popular on the island").

Personal lists are completed with the global popularity ranking when the
villager has bought fewer than k distinct products (or nothing: cold start).
Every recommender can give a short reason (<= 80 characters, DECISIONS.md D-003).
"""
import pandas as pd

from evaluation import PopularityRecommender, Recommender

REASON_WINDOW = 10
"""The reason counts purchases in the villager's last REASON_WINDOW orders."""


class FrequencyRecommender(Recommender):

	def __init__(self, half_life_days=None):
		if half_life_days is not None and half_life_days <= 0:
			raise ValueError("half_life_days must be > 0")
		self.half_life_days = half_life_days
		self.name = "frequency" if half_life_days is None else f"frequency_recency_hl{half_life_days}"

	def fit(self, train, catalog, users):
		self.popularity = PopularityRecommender().fit(train, catalog, users)
		lines = train.drop_duplicates(["order_id", "product_id"])

		# "Today" for the model = the day after the last train order.
		self.reference_date = train["order_date"].max() + pd.Timedelta(days=1)
		if self.half_life_days is None:
			weights = pd.Series(1.0, index=lines.index)
		else:
			age_days = (self.reference_date - lines["order_date"]).dt.days
			weights = 0.5 ** (age_days / self.half_life_days)

		scores = lines.assign(score=weights).groupby(["user_id", "product_id"])["score"].sum().reset_index()
		# Ties: more popular product first, then product id (deterministic).
		scores["popularity"] = scores["product_id"].map(self.popularity.counts)
		scores = scores.sort_values(["user_id", "score", "popularity", "product_id"], ascending=[True, False, False, True])
		self.user_ranking = {u: g["product_id"].tolist() for u, g in scores.groupby("user_id")}

		# For the reasons: products of each villager's last REASON_WINDOW orders.
		last_orders = (
			lines[["user_id", "order_id", "order_date", "order_number"]].drop_duplicates("order_id")
			.sort_values(["user_id", "order_date", "order_number"]).groupby("user_id").tail(REASON_WINDOW)
		)
		recent = lines[lines["order_id"].isin(last_orders["order_id"])]
		self.recent_counts = recent.groupby(["user_id", "product_id"]).size().to_dict()
		self.recent_orders = last_orders.groupby("user_id").size().to_dict()
		return self

	def recommend(self, user_id, k):
		recs = self.user_ranking.get(user_id, [])[:k]
		if len(recs) < k:
			seen = set(recs)
			recs = recs + [p for p in self.popularity.ranking if p not in seen][:k - len(recs)]
		return recs

	def reason(self, user_id, product_id):
		count = self.recent_counts.get((user_id, product_id), 0)
		if count:
			return f"In {count} of your last {self.recent_orders[user_id]} orders"
		if product_id in self.user_ranking.get(user_id, []):
			return "You bought it before"
		return "Popular with other villagers"

	def recommend_with_reasons(self, user_id, k):
		return [(p, self.reason(user_id, p)) for p in self.recommend(user_id, k)]


class TrendingRecommender(Recommender):

	def __init__(self, days=30):
		if days <= 0:
			raise ValueError("days must be > 0")
		self.days = days
		self.name = f"trending_{days}d"

	def fit(self, train, catalog, users):
		end = train["order_date"].max() + pd.Timedelta(days=1)
		window = train[train["order_date"] >= end - pd.Timedelta(days=self.days)]
		self.popularity = PopularityRecommender().fit(window, catalog, users)
		# Fallback for products never bought in the window.
		self.overall = PopularityRecommender().fit(train, catalog, users)
		self.villagers = window.groupby("product_id")["user_id"].nunique().to_dict()
		return self

	def recommend(self, user_id, k):
		recs = self.popularity.ranking[:k]
		if len(recs) < k:
			seen = set(recs)
			recs = recs + [p for p in self.overall.ranking if p not in seen][:k - len(recs)]
		return recs

	def reason(self, user_id, product_id):
		n = self.villagers.get(product_id, 0)
		if n:
			return f"Bought by {n} villager{'s' if n > 1 else ''} in the last {self.days} days"
		return "Popular with other villagers"

	def recommend_with_reasons(self, user_id, k):
		return [(p, self.reason(user_id, p)) for p in self.recommend(user_id, k)]

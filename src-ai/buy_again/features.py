"""Features of the (villager, product) pairs for "Buy it again".

A candidate is a product the villager already bought before the reference
date. Every feature is computed ONLY from the orders given (the past).
"""
import numpy as np
import pandas as pd

RECENCY_HALF_LIFE_DAYS = 60
"""Same half-life as the usual-products recommender (chosen on validation)."""

FEATURES = [
	"share",         # share of the villager's orders that contain the product
	"n_orders",      # number of the villager's orders that contain the product
	"days_since",    # days since the villager last bought the product
	"interval",      # usual number of days between two purchases of the product
	"log_due",       # log(1 + days_since / interval): > log 2 means "overdue"
	"recency",       # purchases weighted by 0.5 ** (age_in_days / 60)
	"user_orders",   # number of orders of the villager
	"user_days_since",  # days since the villager's last order (any product)
	"popularity",    # share of all orders that contain the product
]


def build_candidates(orders):
	"""One row per (user_id, product_id) bought in `orders`, with FEATURES.

	The reference date ("today") is the day after the last order given.
	"""
	reference = orders["order_date"].max() + pd.Timedelta(days=1)
	lines = orders.drop_duplicates(["order_id", "product_id"])

	per_user = orders.drop_duplicates("order_id").groupby("user_id").agg(
		user_orders=("order_id", "size"), user_first=("order_date", "min"), user_last=("order_date", "max"))
	# Mean number of days between two orders of the villager (at least 1).
	per_user["user_gap"] = ((per_user["user_last"] - per_user["user_first"]).dt.days / (per_user["user_orders"] - 1).clip(lower=1)).clip(lower=1)

	pairs = lines.groupby(["user_id", "product_id"]).agg(
		n_orders=("order_id", "size"), first=("order_date", "min"), last=("order_date", "max")).reset_index()
	pairs = pairs.join(per_user, on="user_id")
	pairs["share"] = pairs["n_orders"] / pairs["user_orders"]
	pairs["days_since"] = (reference - pairs["last"]).dt.days
	# Bought once: no interval yet, use the villager's whole history length instead.
	interval = (pairs["last"] - pairs["first"]).dt.days / (pairs["n_orders"] - 1).clip(lower=1)
	fallback = pairs["user_gap"] * pairs["user_orders"]
	pairs["interval"] = np.where(pairs["n_orders"] > 1, interval, fallback).clip(min=1)
	pairs["log_due"] = np.log1p(pairs["days_since"] / pairs["interval"])

	age_days = (reference - lines["order_date"]).dt.days
	recency = lines.assign(w=0.5 ** (age_days / RECENCY_HALF_LIFE_DAYS)).groupby(["user_id", "product_id"])["w"].sum()
	pairs["recency"] = recency.reindex(pd.MultiIndex.from_frame(pairs[["user_id", "product_id"]])).to_numpy()
	pairs["user_days_since"] = (reference - pairs["user_last"]).dt.days
	popularity = lines.groupby("product_id").size() / lines["order_id"].nunique()
	pairs["popularity"] = pairs["product_id"].map(popularity)
	return pairs[["user_id", "product_id"] + FEATURES].reset_index(drop=True)


def add_labels(candidates, next_baskets):
	"""Adds `label` = 1 if the product is in the villager's next basket, else 0.

	Only villagers who have a next basket are kept.
	"""
	kept = candidates[candidates["user_id"].isin(next_baskets)].copy()
	kept["label"] = [int(p in next_baskets[u]) for u, p in zip(kept["user_id"], kept["product_id"])]
	return kept.reset_index(drop=True)

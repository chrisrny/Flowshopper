"""Runs the shared protocol and prints the results table.

Usage (from the repository root):
	python3 src-ai/run_eval.py
	python3 src-ai/run_eval.py --cutoff 2026-08-01 --k 5 10
"""
import argparse

import pandas as pd

from evaluation import DEFAULT_CUTOFF, DEFAULT_KS, PopularityRecommender, compare, load_catalog, load_orders, load_users, temporal_split


def main():
	parser = argparse.ArgumentParser(description="Flowshopper shared evaluation protocol")
	parser.add_argument("--cutoff", default=DEFAULT_CUTOFF, help="train/test cutoff date (YYYY-MM-DD)")
	parser.add_argument("--k", type=int, nargs="+", default=list(DEFAULT_KS))
	args = parser.parse_args()

	orders, catalog, users = load_orders(), load_catalog(), load_users()
	split = temporal_split(orders, args.cutoff)
	print("Split:", split.describe())

	models = [PopularityRecommender()]
	table, results = compare(models, split, catalog, users, ks=args.k)
	with pd.option_context("display.width", 140, "display.float_format", "{:.4f}".format):
		print("\nMean results:")
		print(table.to_string(index=False))
		for r in results:
			print(f"\nBy profile ({r.name}, k = {args.k[0]}):")
			print(r.by_segment(args.k[0]).to_string(index=False))


if __name__ == "__main__":
	main()

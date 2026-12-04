"""Compares the "Similar products" approaches on the whole catalog.

Usage (from the repository root):
	python3 src-ai/run_similar.py
"""
import numpy as np
import pandas as pd

from discovery.similar import FeatureSimilarProducts, SimilarProductsBaseline, TfidfSimilarProducts, base_product_key
from evaluation import load_catalog

K = 5
REFERENCES = {
	"FS-0295": "has a 2 kg variant",
	"FS-0001": "bakery",
}


def pick_references(catalog):
	"""One product per case of the demo: format variant, bakery, dietary labels, out of stock."""
	chosen = dict(REFERENCES)
	labelled = catalog[catalog["labels"].fillna("").str.contains("vegan") & ~catalog["id"].isin(chosen)]
	if not labelled.empty:
		chosen[labelled.iloc[0]["id"]] = "vegan label"
	out_of_stock = catalog[(catalog["stock"] == 0) & ~catalog["id"].isin(chosen)]
	if not out_of_stock.empty:
		chosen[out_of_stock.iloc[0]["id"]] = "out of stock"
	return chosen


def metrics(model, catalog):
	keys = {
		row.id: (str(row.brand).lower(), base_product_key(row.name, row.brand))
		for row in catalog.itertuples(index=False)
	}
	subcategory = catalog.set_index("id")["subcategory"]
	price = catalog.set_index("id")[["unit_price_bells", "unit_price_basis"]]

	pack_hits, same_sub, ratios, recommended, total = 0, 0, [], set(), 0
	for product_id in catalog["id"]:
		recs = model.recommend(product_id, K)
		recommended.update(recs)
		for other in recs:
			total += 1
			pack_hits += keys[other] == keys[product_id]
			same_sub += subcategory[other] == subcategory[product_id]
			left, right = price.loc[product_id], price.loc[other]
			if left["unit_price_basis"] == right["unit_price_basis"] and left["unit_price_bells"] > 0 and right["unit_price_bells"] > 0:
				value = left["unit_price_bells"] / right["unit_price_bells"]
				ratios.append(max(value, 1 / value))
	return {
		"pack_variant_rate": pack_hits / total,
		"same_subcategory_rate": same_sub / total,
		"median_unit_price_ratio": float(np.median(ratios)),
		"coverage": len(recommended) / len(catalog),
	}


def main():
	catalog = load_catalog()
	models = {
		"baseline (subcategory)": SimilarProductsBaseline().fit(catalog),
		"tfidf": TfidfSimilarProducts().fit(catalog),
		"features": FeatureSimilarProducts().fit(catalog),
	}
	print(f"Catalog: {len(catalog)} products, k = {K}")

	table = pd.DataFrame([{"model": name, **metrics(model, catalog)} for name, model in models.items()])
	with pd.option_context("display.width", 140, "display.float_format", "{:.4f}".format):
		print("\nWhole catalog (median_unit_price_ratio: max/min unit price, same basis, 1 = identical):")
		print(table.to_string(index=False))

	names = catalog.set_index("id")["name"]
	for product_id, why in pick_references(catalog).items():
		row = catalog[catalog["id"] == product_id].iloc[0]
		print(f"\n{product_id} {row['name']} ({why}, stock {row['stock']}):")
		for name, model in models.items():
			print(f"  {name}:")
			for product in model.recommend(product_id, K):
				print(f"    {product} {names[product]}")
		print("  features, with reasons:")
		for item in models["features"].recommend_details(product_id, K):
			print(f"    {item['product_id']} {item['score']:.3f} {item['reason']}")


if __name__ == "__main__":
	main()

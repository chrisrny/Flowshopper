import type { ReactNode } from "react";
import { Link } from "react-router";
import { PageTitle } from "~/components/Layout";
import { AddToCart } from "~/components/ProductParts";
import { allergenNote, baseName, formatBells, formatSize, formatUnitPrice, labelName } from "~/lib/product";
import { COMPARE_MAX, useCompare } from "~/state/compare";
import { useVillager } from "~/state/session";
import { useStore } from "~/state/store";
import type { Product } from "~/types";

const nutrient = (value: number | null, unit: string) => (value === null ? "Not given" : `${value} ${unit}`);

export function ComparePage() {
	const compare = useCompare();
	const { products } = useStore();
	const villager = useVillager();
	const items = compare.ids.map((id) => products.get(id)).filter((p): p is Product => !!p);

	if (!items.length) {
		return (
			<div className="narrow stack">
				<PageTitle title="Compare">Compare products</PageTitle>
				<p className="lead">Tick “Compare” on up to {COMPARE_MAX} products to see them side by side.</p>
				<p><Link to="/search">Search the store</Link></p>
			</div>
		);
	}

	const rows: { label: string; value: (p: Product) => ReactNode }[] = [
		{ label: "Price", value: (p) => formatBells(p.price) },
		{ label: "Size", value: (p) => formatSize(p) },
		{ label: "Price per kg, L or piece", value: (p) => formatUnitPrice(p) },
		{ label: "Nutri-Score", value: (p) => p.nutriscore ?? "Not given" },
		{ label: "Labels", value: (p) => (p.labels.length ? p.labels.map(labelName).join(", ") : "None") },
		{ label: "Allergens", value: (p) => allergenNote(p, villager.preferences.allergens).text },
		{ label: "Energy per 100 g or ml", value: (p) => nutrient(p.nutrition.energyKcal, "kcal") },
		{ label: "Sugars per 100 g or ml", value: (p) => nutrient(p.nutrition.sugars, "g") },
		{ label: "Salt per 100 g or ml", value: (p) => nutrient(p.nutrition.salt, "g") },
		{ label: "In stock", value: (p) => (p.stock > 0 ? "Yes" : "No") }
	];

	const mixedUnits = new Set(items.map((p) => p.unitPriceBasis)).size > 1;

	return (
		<div className="stack-large">
			<PageTitle title="Compare">Compare products</PageTitle>
			{mixedUnits && <p className="notice">These products are not sold by the same unit (kg, L or piece), so their unit prices cannot be compared directly.</p>}
			<div className="table-scroll" role="region" aria-label="Comparison table" tabIndex={0}>
				<table className="data-table compare-table">
					<caption className="visually-hidden">Comparison of {items.length} products</caption>
					<thead>
						<tr>
							<td />
							{items.map((p) => (
								<th scope="col" key={p.id}>
									<Link to={`/product/${p.id}`}>{p.name}</Link>
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{rows.map((row) => (
							<tr key={row.label}>
								<th scope="row">{row.label}</th>
								{items.map((p) => <td key={p.id}>{row.value(p)}</td>)}
							</tr>
						))}
						<tr>
							<th scope="row">Actions</th>
							{items.map((p) => (
								<td key={p.id} className="stack-small">
									<AddToCart product={p} compact />
									<button type="button" className="button button-quiet" onClick={() => compare.toggle(p.id, baseName(p))}>
										Remove from comparison<span className="visually-hidden">: {p.name}</span>
									</button>
								</td>
							))}
						</tr>
					</tbody>
				</table>
			</div>
		</div>
	);
}

import type { Product } from "~/types";

export type SortKey = "best" | "price" | "unit_price" | "name";

const stem = (word: string) => (word.length > 3 && word.endsWith("es") ? word.slice(0, -2) : word.length > 3 && word.endsWith("s") ? word.slice(0, -1) : word);

export const words = (text: string) => text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter(Boolean).map(stem);

export function searchProducts(products: Product[], query: string, aisle = ""): Product[] {
	const pool = aisle ? products.filter((p) => p.subcategory === aisle) : products;
	const terms = words(query);
	if (!terms.length) {
		return [...pool].sort((a, b) => a.name.localeCompare(b.name));
	}
	return pool
		.map((product) => {
			const name = words(`${product.name}`);
			const meta = words(`${product.brand} ${product.subcategory} ${product.category} ${product.labels.join(" ")}`);
			const text = words(product.description);
			let score = 0;
			for (const term of terms) {
				const inName = name.some((w) => w.startsWith(term));
				const inMeta = meta.some((w) => w.startsWith(term));
				const inText = text.includes(term);
				if (!inName && !inMeta && !inText) {
					return { product, score: 0 };
				}
				score += inName ? 3 : inMeta ? 2 : 1;
			}
			return { product, score };
		})
		.filter((r) => r.score > 0)
		.sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name))
		.map((r) => r.product);
}

export function sortProducts(products: Product[], sort: SortKey): Product[] {
	if (sort === "price") {
		return [...products].sort((a, b) => a.price - b.price);
	}
	if (sort === "unit_price") {
		return [...products].sort((a, b) => a.unitPriceBasis.localeCompare(b.unitPriceBasis) || a.unitPrice - b.unitPrice);
	}
	if (sort === "name") {
		return [...products].sort((a, b) => a.name.localeCompare(b.name));
	}
	return products;
}

import type { Product } from "~/types";

const sizeSuffix = /\s+(?:\d+-pack\s+)?[\d.,]+\s*(?:g|kg|ml|l|L|piece|pieces)$|\s+pack of \d+$|\s+\d+-pack$/;

export function baseName(product: Pick<Product, "name" | "brand">) {
	let name = product.name.startsWith(`${product.brand} `) ? product.name.slice(product.brand.length + 1) : product.name;
	let previous = "";
	while (previous !== name) {
		previous = name;
		name = name.replace(sizeSuffix, "");
	}
	return name.trim();
}

export function isEdible(product: Pick<Product, "nutrition">) {
	return product.nutrition.energyKcal !== null;
}

export type AllergenNote = {
	kind: "none_listed" | "contains" | "contains_declared";
	text: string;
	declared: string[];
};

export function allergenNote(product: Pick<Product, "allergens">, declared: readonly string[]): AllergenNote {
	if (!product.allergens.length) {
		return { kind: "none_listed", text: "No allergen listed in the catalog", declared: [] };
	}
	const hits = product.allergens.filter((a) => declared.includes(a));
	if (hits.length) {
		return {
			kind: "contains_declared",
			text: `Contains ${listWords(hits)}, which you asked to avoid`,
			declared: hits
		};
	}
	return { kind: "contains", text: `Contains ${listWords(product.allergens)}`, declared: [] };
}

export function listWords(words: readonly string[]) {
	if (words.length <= 1) {
		return words[0] ?? "";
	}
	return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

export function formatBells(value: number) {
	return `${Math.round(value).toLocaleString("en-US")} bells`;
}

export function formatUnitPrice(product: Pick<Product, "unitPrice" | "unitPriceBasis">) {
	const value = product.unitPrice >= 100 ? Math.round(product.unitPrice).toLocaleString("en-US") : product.unitPrice.toFixed(1);
	return `${value} bells ${product.unitPriceBasis}`;
}

export function formatSize(product: Pick<Product, "size" | "unit">) {
	if (product.unit === "piece") {
		return product.size === 1 ? "1 piece" : `${product.size} pieces`;
	}
	if (product.unit === "g" && product.size >= 1000) {
		return `${product.size / 1000} kg`;
	}
	if (product.unit === "ml" && product.size >= 1000) {
		return `${product.size / 1000} L`;
	}
	return `${product.size} ${product.unit}`;
}

const labelNames: Record<string, string> = {
	vegan: "Vegan",
	vegetarian: "Vegetarian",
	gluten_free: "Gluten-free",
	lactose_free: "Lactose-free",
	organic: "Organic",
	sugar_free: "Sugar-free",
	fragrance_free: "Fragrance-free",
	ecolabel: "Ecolabel"
};

export function labelName(label: string) {
	return labelNames[label] ?? label.replace(/_/g, " ");
}

export function dietName(diet: string) {
	return labelName(diet);
}

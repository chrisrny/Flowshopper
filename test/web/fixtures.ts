import type { History, MockProduct } from "~/api/mockReco";

const nutrition = (energy: number | null) => ({ energyKcal: energy, fat: energy === null ? null : 1, saturatedFat: null, sugars: energy === null ? null : 2, salt: null, protein: null, fiber: null });

export function product(id: string, overrides: Partial<MockProduct> = {}): MockProduct {
	return {
		id,
		name: `Brand ${id} 1 L`,
		brand: "Brand",
		category: "Food",
		subcategory: "Dairy & Eggs",
		description: "A product for tests",
		size: 1000,
		unit: "ml",
		price: 100,
		unitPrice: 100,
		unitPriceBasis: "per L",
		labels: ["vegetarian"],
		allergens: [],
		stock: 10,
		nutrition: nutrition(60),
		nutriscore: "B",
		buyersRecent: 1,
		buyersTotal: 1,
		coBought: [],
		...overrides
	};
}

export const catalog: MockProduct[] = [
	product("FS-0001", { name: "Coral Bay Whole milk 1 L", brand: "Coral Bay", allergens: ["milk"], buyersRecent: 50, buyersTotal: 90, coBought: ["FS-0006"] }),
	product("FS-0002", { name: "Coral Bay Whole milk 2 L", brand: "Coral Bay", size: 2000, price: 190, unitPrice: 95, allergens: ["milk"], buyersRecent: 10 }),
	product("FS-0003", { name: "Driftwood Whole milk 1 L", brand: "Driftwood", allergens: ["milk"], price: 90, unitPrice: 90, nutriscore: "A", buyersRecent: 30 }),
	product("FS-0004", { name: "Driftwood Oat drink 1 L", brand: "Driftwood", labels: ["vegan"], buyersRecent: 40, description: "A whole drink made from oats" }),
	product("FS-0005", { name: "Island Baguette 1 piece", brand: "Island", subcategory: "Bakery", unit: "piece", size: 1, unitPriceBasis: "per piece", allergens: ["gluten"], buyersRecent: 45, coBought: ["FS-0006"] }),
	product("FS-0006", { name: "Island Cheese 200 g", brand: "Island", unit: "g", size: 200, unitPriceBasis: "per kg", allergens: ["milk"], buyersRecent: 5 }),
	product("FS-0007", { name: "Island Dish soap 500 ml", brand: "Island", category: "Household", subcategory: "Cleaning", labels: [], nutrition: nutrition(null), nutriscore: null, buyersRecent: 20 }),
	product("FS-0008", { name: "Island Apples 1 kg", brand: "Island", subcategory: "Fruits & Vegetables", unit: "g", size: 1000, unitPriceBasis: "per kg", labels: ["vegan"], stock: 0, buyersRecent: 60 })
];

export const villagers = {
	"V-0001": { diets: [], allergens: [], favoriteCategories: [] },
	"V-0002": { diets: [], allergens: ["milk"], favoriteCategories: ["Bakery"] },
	"V-0003": { diets: ["vegan"], allergens: [], favoriteCategories: [] }
};

export const histories: Record<string, History> = {
	"V-0001": {
		orders: 10,
		recentOrders: 10,
		lastOrderDay: 100,
		referenceDay: 107,
		products: [
			["FS-0001", 10, 10, 37, 100, 10],
			["FS-0005", 8, 8, 30, 93, 8],
			["FS-0007", 2, 1, 10, 60, 2]
		]
	},
	"V-0002": {
		orders: 4,
		recentOrders: 4,
		lastOrderDay: 100,
		referenceDay: 107,
		products: [
			["FS-0001", 4, 4, 70, 100, 4],
			["FS-0005", 4, 4, 70, 100, 4]
		]
	}
};

export function fakeFetch(): typeof fetch {
	return (async (input: RequestInfo | URL) => {
		const url = String(input);
		const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
		if (url.endsWith("catalog.json")) {
			return json({ startDate: "2025-11-01", referenceDate: "2026-02-15", products: catalog });
		}
		if (url.endsWith("villagers.json")) {
			return json(villagers);
		}
		const match = url.match(/history\/(V-\d{4})\.json$/);
		if (match && histories[match[1]]) {
			return json(histories[match[1]]);
		}
		return new Response("not found", { status: 404, headers: { "Content-Type": "text/plain" } });
	}) as typeof fetch;
}

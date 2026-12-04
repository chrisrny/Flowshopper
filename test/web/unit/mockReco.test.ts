import { describe, expect, it } from "vitest";
import { fitsVillager, formatInterval, recommend, rerank, type RecoContext } from "~/api/mockReco";
import type { RecoEndpoint } from "~/types";
import { catalog, histories, product } from "~test/fixtures";

const context = (overrides: Partial<RecoContext> = {}): RecoContext => ({
	products: new Map(catalog.map((p) => [p.id, p])),
	history: histories["V-0001"],
	preferences: { diets: [], allergens: [], favoriteCategories: [] },
	consents: { personalization: true, analytics: false },
	villagerId: "V-0001",
	...overrides
});

const endpoints: RecoEndpoint[] = ["popular", "usual", "buy-it-again", "for-you", "similar"];

describe("mock recommendations", () => {
	it("never returns a product with a declared allergen, on any endpoint", () => {
		const ctx = context({ preferences: { diets: [], allergens: ["milk", "gluten"], favoriteCategories: [] } });
		for (const endpoint of endpoints) {
			const response = recommend(ctx, { endpoint, productId: "FS-0001", limit: 10 });
			for (const item of response.items) {
				const allergens = ctx.products.get(item.product_id)!.allergens;
				expect(allergens).not.toContain("milk");
				expect(allergens).not.toContain("gluten");
			}
		}
	});

	it("never recommends an out-of-stock product", () => {
		const response = recommend(context(), { endpoint: "popular", limit: 10 });
		expect(response.items.map((i) => i.product_id)).not.toContain("FS-0008");
		expect(response.items[0].reason).toBe("Bought by 50 villagers this month");
	});

	it("respects declared diets for food only", () => {
		const vegan = { diets: ["vegan" as const], allergens: [], favoriteCategories: [] };
		expect(fitsVillager(catalog[0], vegan)).toBe(false);
		expect(fitsVillager(catalog[3], vegan)).toBe(true);
		expect(fitsVillager(catalog[6], vegan)).toBe(true);
		expect(fitsVillager(product("X", { labels: ["vegan"] }), { ...vegan, diets: ["vegetarian"] })).toBe(true);
	});

	it("explains usual products with recent orders", () => {
		const response = recommend(context(), { endpoint: "usual", limit: 5 });
		expect(response.status).toBe("ok");
		expect(response.items[0]).toMatchObject({ product_id: "FS-0001", reason: "In 10 of your last 10 orders" });
	});

	it("predicts what is due and stays quiet otherwise", () => {
		const due = recommend(context(), { endpoint: "buy-it-again", limit: 5 });
		expect(due.status).toBe("ok");
		expect(due.items[0].reason).toMatch(/^You usually buy it every week, last time was 7 days ago$/);
		const recent = recommend(context({ history: { ...histories["V-0001"], referenceDay: 95 } }), { endpoint: "buy-it-again", limit: 5 });
		expect(recent.status).toBe("empty_low_confidence");
		expect(recent.items).toEqual([]);
	});

	it("handles villagers without history", () => {
		const ctx = context({ history: null, preferences: { diets: [], allergens: [], favoriteCategories: ["Bakery"] } });
		expect(recommend(ctx, { endpoint: "usual", limit: 5 }).status).toBe("empty_not_enough_history");
		expect(recommend(ctx, { endpoint: "buy-it-again", limit: 5 }).status).toBe("empty_not_enough_history");
		const start = recommend(ctx, { endpoint: "for-you", limit: 5 });
		expect(start.status).toBe("fallback_popular");
		expect(start.items[0]).toMatchObject({ product_id: "FS-0005", reason: "Popular in your favorite category: Bakery" });
		const none = recommend(context({ history: null }), { endpoint: "for-you", limit: 2 });
		expect(none.items.every((i) => i.reason === "Popular on the island")).toBe(true);
	});

	it("only gives popular products without personalization consent", () => {
		const response = recommend(context({ consents: { personalization: false, analytics: false } }), { endpoint: "usual", limit: 3 });
		expect(response.status).toBe("fallback_popular");
		expect(response.feature).toBe("usual");
		expect(response.items).toHaveLength(3);
	});

	it("suggests similar products, but not the same product in another size", () => {
		const response = recommend(context(), { endpoint: "similar", productId: "FS-0001", limit: 5 });
		const ids = response.items.map((i) => i.product_id);
		expect(response.feature).toBe("similar");
		expect(ids).toContain("FS-0003");
		expect(ids).not.toContain("FS-0002");
		expect(ids).not.toContain("FS-0001");
		expect(response.items.find((i) => i.product_id === "FS-0003")!.reason).toContain("cheaper: 90 bells per L instead of 100");
	});

	it("replaces a product that contains a declared allergen", () => {
		const ctx = context({ preferences: { diets: [], allergens: ["milk"], favoriteCategories: [] } });
		const response = recommend(ctx, { endpoint: "similar", productId: "FS-0001", context: "allergen", limit: 5 });
		expect(response.feature).toBe("replace");
		expect(response.items.map((i) => i.product_id)).toEqual(["FS-0004"]);
		expect(response.items[0].reason).toContain("without milk");
		expect(recommend(ctx, { endpoint: "similar", productId: "FS-9999", limit: 5 }).status).toBe("empty_low_confidence");
	});

	it("finds products bought together for discovery", () => {
		const response = recommend(context(), { endpoint: "for-you", limit: 5 });
		expect(response.items[0]).toMatchObject({ product_id: "FS-0006", reason: "Villagers who buy your usual whole milk also buy this" });
	});

	it("reorders search results without adding or removing any", () => {
		const ids = ["FS-0007", "FS-0003", "FS-0001"];
		const response = rerank(context(), ids);
		expect(response.status).toBe("ok");
		expect(response.product_ids).toEqual(["FS-0001", "FS-0007", "FS-0003"]);
		expect(rerank(context({ history: null }), ids).product_ids).toEqual(ids);
	});

	it("describes buying intervals in plain words", () => {
		expect(formatInterval(1)).toBe("every day");
		expect(formatInterval(4)).toBe("every 4 days");
		expect(formatInterval(7.2)).toBe("every week");
		expect(formatInterval(15)).toBe("every 2 weeks");
	});
});

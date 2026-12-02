import { describe, expect, it } from "vitest";
import { searchProducts, sortProducts, words } from "~/lib/search";
import { catalog } from "~test/fixtures";

describe("search", () => {
	it("matches words in names first, plurals included", () => {
		const found = searchProducts(catalog, "milks");
		expect(found.map((p) => p.id).slice(0, 3)).toEqual(["FS-0001", "FS-0002", "FS-0003"]);
		expect(searchProducts(catalog, "oats").map((p) => p.id)).toEqual(["FS-0004"]);
		expect(searchProducts(catalog, "unicorn")).toEqual([]);
	});

	it("filters by aisle and lists everything without words", () => {
		expect(searchProducts(catalog, "", "Bakery").map((p) => p.id)).toEqual(["FS-0005"]);
		expect(searchProducts(catalog, "")).toHaveLength(catalog.length);
	});

	it("sorts by price, unit price and name", () => {
		expect(sortProducts(catalog.slice(0, 3), "price").map((p) => p.price)).toEqual([90, 100, 190]);
		expect(sortProducts(catalog.slice(0, 3), "unit_price").map((p) => p.unitPrice)).toEqual([90, 95, 100]);
		expect(sortProducts(catalog.slice(0, 3), "name")[0].name).toBe("Coral Bay Whole milk 1 L");
		expect(sortProducts(catalog, "best")).toBe(catalog);
	});

	it("normalizes words", () => {
		expect(words("Crème Brûlée!")).toEqual(["creme", "brulee"]);
		expect(words("Apples")).toEqual(["appl"]);
	});
});

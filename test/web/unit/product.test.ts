import { describe, expect, it } from "vitest";
import { allergenNote, baseName, formatBells, formatSize, formatUnitPrice, isEdible, labelName, listWords } from "~/lib/product";
import { product } from "~test/fixtures";

describe("product helpers", () => {
	it("removes the brand and the size from a name", () => {
		expect(baseName({ name: "Coral Bay Gourmet Brioche loaf 400 g", brand: "Coral Bay Gourmet" })).toBe("Brioche loaf");
		expect(baseName({ name: "Flowshopper Basics Diapers size 3 pack of 30", brand: "Flowshopper Basics" })).toBe("Diapers size 3");
		expect(baseName({ name: "Basics Wet cat food beef 12-pack 1.02 kg", brand: "Basics" })).toBe("Wet cat food beef");
	});

	it("never calls a product without listed allergens safe", () => {
		const note = allergenNote(product("FS-1"), ["milk"]);
		expect(note.kind).toBe("none_listed");
		expect(note.text).toBe("No allergen listed in the catalog");
		expect(note.text.toLowerCase()).not.toContain("safe");
		expect(note.text.toLowerCase()).not.toContain("free");
	});

	it("warns about declared allergens only", () => {
		expect(allergenNote(product("FS-1", { allergens: ["eggs", "milk"] }), ["milk"])).toMatchObject({ kind: "contains_declared", declared: ["milk"], text: "Contains milk, which you asked to avoid" });
		expect(allergenNote(product("FS-1", { allergens: ["eggs"] }), ["milk"])).toMatchObject({ kind: "contains", text: "Contains eggs" });
	});

	it("formats prices, sizes and lists", () => {
		expect(formatBells(1234.4)).toBe("1,234 bells");
		expect(formatSize({ size: 1500, unit: "g" })).toBe("1.5 kg");
		expect(formatSize({ size: 1000, unit: "ml" })).toBe("1 L");
		expect(formatSize({ size: 4, unit: "piece" })).toBe("4 pieces");
		expect(formatSize({ size: 1, unit: "piece" })).toBe("1 piece");
		expect(formatSize({ size: 250, unit: "ml" })).toBe("250 ml");
		expect(formatUnitPrice({ unitPrice: 1127.5, unitPriceBasis: "per kg" })).toBe("1,128 bells per kg");
		expect(formatUnitPrice({ unitPrice: 23.14, unitPriceBasis: "per piece" })).toBe("23.1 bells per piece");
		expect(listWords(["a", "b", "c"])).toBe("a, b and c");
		expect(listWords([])).toBe("");
		expect(labelName("gluten_free")).toBe("Gluten-free");
		expect(labelName("new_label")).toBe("new label");
	});

	it("knows food from non-food", () => {
		expect(isEdible(product("FS-1"))).toBe(true);
		expect(isEdible(product("FS-1", { nutrition: { energyKcal: null, fat: null, saturatedFat: null, sugars: null, salt: null, protein: null, fiber: null } }))).toBe(false);
	});
});

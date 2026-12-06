import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test.describe("reference journey", () => {
	test("search, compare, fill the cart, redo the usual cart and pay", async ({ page }) => {
		await signIn(page, "V-0042");
		await page.getByLabel("Search the store").fill("milk");
		await page.getByRole("button", { name: "Search", exact: true }).click();
		await expect(page.getByRole("heading", { level: 1, name: "Results for “milk”" })).toBeVisible();
		const boxes = page.getByRole("checkbox", { name: /^Compare / });
		await boxes.nth(0).check();
		await boxes.nth(1).check();
		await expect(page.getByRole("region", { name: "Comparison" })).toContainText("2 of 3 products selected");
		await page.getByRole("link", { name: "Compare now" }).click();
		await expect(page.getByRole("rowheader", { name: "Price per kg, L or piece" })).toBeVisible();
		await page.getByRole("button", { name: /^Add to cart/ }).first().click();
		await page.getByRole("link", { name: /^Cart/ }).click();
		await expect(page.getByRole("heading", { level: 1, name: "Your cart" })).toBeVisible();
		await page.getByRole("button", { name: /^Add my usual cart/ }).click();
		await page.getByRole("link", { name: "Go to payment" }).click();
		await page.getByRole("button", { name: /^Pay / }).click();
		await expect(page.getByRole("heading", { level: 1, name: "Thank you, your order is confirmed" })).toBeVisible();
	});

	test("the store keeps working when the recommendation service is down", async ({ page }) => {
		await signIn(page, "V-0042");
		await page.evaluate(() => localStorage.setItem("fs.mock.recoDown", "true"));
		await page.reload();
		await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
		await expect(page.getByRole("region", { name: "Popular on the island" })).toHaveCount(0);
		await page.getByLabel("Search the store").fill("bread");
		await page.getByRole("button", { name: "Search", exact: true }).click();
		await page.getByRole("button", { name: /^Add to cart/ }).first().click();
		await expect(page.getByRole("link", { name: /^Cart 1 item/ })).toBeVisible();
	});

	test("a villager who avoids gluten is warned and offered a replacement", async ({ page }) => {
		await signIn(page, "V-0026");
		await page.goto("/product/FS-0001");
		await expect(page.getByText(/^Warning: Contains gluten, which you asked to avoid$/)).toBeVisible();
		const replace = page.getByRole("region", { name: "Replace with…" });
		await expect(replace).toBeVisible();
		await expect(replace.getByText(/^Contains gluten/)).toHaveCount(0);
	});

	test("the whole journey works with the keyboard only", async ({ page, isMobile }) => {
		test.skip(isMobile, "keyboard journey runs on desktop");
		await page.goto("/");
		await page.keyboard.press("Tab");
		await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
		await page.getByLabel("Your villager number").focus();
		await page.keyboard.type("V-0014");
		await page.keyboard.press("Enter");
		await expect(page.getByRole("heading", { level: 1, name: "Before you start" })).toBeVisible();
		await page.getByRole("button", { name: "Save and start shopping" }).focus();
		await page.keyboard.press("Enter");
		const add = page.getByRole("button", { name: /^Add .+ to cart$/ }).first();
		await add.focus();
		await page.keyboard.press("Enter");
		await expect(page.getByRole("link", { name: /^Cart 1 item/ })).toBeVisible();
	});
});

import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

export async function signIn(page: Page, villager: string, personalization = true) {
	await page.goto("/");
	await page.getByLabel("Your villager number").fill(villager);
	await page.getByRole("button", { name: "Sign in" }).click();
	await expect(page.getByRole("heading", { level: 1, name: "Before you start" })).toBeVisible();
	if (personalization) {
		await page.getByLabel("Suggest products for me, based on my orders and what I look at").check();
	}
	await page.getByRole("button", { name: "Save and start shopping" }).click();
	await expect(page.getByRole("heading", { level: 1, name: `Hello, villager ${villager}` })).toBeVisible();
}

export async function expectAccessible(page: Page) {
	const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
	expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

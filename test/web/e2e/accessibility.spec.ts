import { test } from "@playwright/test";
import { expectAccessible, signIn } from "./helpers";

test.describe("accessibility", () => {
	test("sign-in and first visit pages", async ({ page }) => {
		await page.goto("/");
		await expectAccessible(page);
		await page.getByLabel("Your villager number").fill("V-0026");
		await page.getByRole("button", { name: "Sign in" }).click();
		await page.getByRole("heading", { level: 1, name: "Before you start" }).waitFor();
		await expectAccessible(page);
	});

	for (const path of ["/", "/search?q=milk", "/product/FS-0001", "/cart", "/compare", "/profile", "/my-data"]) {
		test(`page ${path}`, async ({ page }) => {
			await signIn(page, "V-0026");
			await page.goto(path);
			await page.getByRole("heading", { level: 1 }).waitFor();
			await page.waitForTimeout(700);
			await expectAccessible(page);
		});
	}
});

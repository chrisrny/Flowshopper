import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { MockStore } from "~/api/mockStore";
import { AppContent, Providers } from "~/App";
import { fakeFetch } from "~test/fixtures";

function renderApp(path = "/", store = new MockStore(fakeFetch(), "/mock/")) {
	const user = userEvent.setup();
	render(
		<MemoryRouter initialEntries={[path]}>
			<Providers store={store}>
				<AppContent />
			</Providers>
		</MemoryRouter>
	);
	return { user, store };
}

async function signIn(user: ReturnType<typeof userEvent.setup>, id: string, personalization = true) {
	await user.type(await screen.findByLabelText("Your villager number"), id);
	await user.click(screen.getByRole("button", { name: "Sign in" }));
	await screen.findByRole("heading", { level: 1, name: "Before you start" });
	if (personalization) {
		await user.click(screen.getByLabelText("Suggest products for me, based on my orders and what I look at"));
	}
	await user.click(screen.getByLabelText("Count which parts of the store I use, to help improve it"));
	await user.click(screen.getByRole("button", { name: "Save and start shopping" }));
	await screen.findByRole("heading", { level: 1, name: `Hello, villager ${id}` });
}

describe("storefront", () => {
	it("takes a villager from sign-in to a paid order", async () => {
		const { user } = renderApp();
		await signIn(user, "V-0001");
		const again = await screen.findByRole("region", { name: "Don't forget…" });
		expect(within(again).getByText(/You usually buy it every week/)).toBeInTheDocument();
		await user.click(within(again).getByRole("button", { name: "Add Island Baguette 1 piece to cart" }));
		await waitFor(() => expect(screen.getByTestId("announcer")).toHaveTextContent("Baguette added to your cart. 1 item in your cart."), { timeout: 2000 });
		expect(screen.getByRole("link", { name: /^Cart 1 item, 100 bells/ })).toBeInTheDocument();
		await user.click(screen.getByRole("link", { name: /^Cart/ }));
		await screen.findByRole("heading", { level: 1, name: "Your cart" });
		await user.click(screen.getByRole("button", { name: "One more Island Baguette 1 piece" }));
		expect(screen.getByText(/Total:/)).toHaveTextContent("Total: 200 bells for 2 items");
		await user.click(screen.getByRole("link", { name: "Go to payment" }));
		await user.click(await screen.findByRole("button", { name: "Pay 200 bells" }));
		expect(await screen.findByRole("heading", { level: 1, name: "Thank you, your order is confirmed" })).toBeInTheDocument();
		expect(screen.getByRole("link", { name: /Cart 0 items/ })).toBeInTheDocument();
	});

	it("hides a dismissed suggestion and says so", async () => {
		const { user } = renderApp();
		await signIn(user, "V-0001");
		const picked = await screen.findByRole("region", { name: "Picked for you" });
		const first = within(picked).getAllByRole("listitem")[0];
		const name = within(first).getByRole("heading").textContent!;
		await user.click(within(first).getByRole("button", { name: /Not for me/ }));
		expect(screen.queryByRole("region", { name: "Picked for you" })).toBeNull();
		expect(screen.queryByText(name, { selector: "h3 a" })).toBeNull();
		await waitFor(() => expect(screen.getByTestId("announcer")).toHaveTextContent("It will not be suggested again."), { timeout: 2000 });
	});

	it("keeps working without suggestions when the recommendation service is down", async () => {
		localStorage.setItem("fs.mock.recoDown", "true");
		const { user } = renderApp();
		await signIn(user, "V-0001");
		await waitFor(() => expect(screen.queryByText("Looking for suggestions…")).toBeNull());
		expect(screen.queryByRole("region", { name: "Popular on the island" })).toBeNull();
		await user.type(screen.getByLabelText("Search the store"), "milk");
		await user.click(screen.getByRole("button", { name: "Search" }));
		expect(await screen.findByRole("heading", { level: 2, name: "3 products" })).toBeInTheDocument();
	});

	it("only shows popular products without personalization", async () => {
		const { user } = renderApp();
		await signIn(user, "V-0001", false);
		expect(screen.getByText(/These suggestions are the same for every villager/)).toBeInTheDocument();
		expect(await screen.findByRole("region", { name: "Popular on the island" })).toBeInTheDocument();
		expect(screen.queryByRole("region", { name: "Don't forget…" })).toBeNull();
		expect(screen.getByText("1 / 3")).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Next" }));
		expect(screen.getByText("2 / 3")).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Previous" }));
		await user.click(screen.getByRole("button", { name: "Previous" }));
		expect(screen.getByText("3 / 3")).toBeInTheDocument();
	});

	it("warns about a declared allergen and offers a replacement", async () => {
		const { user } = renderApp("/product/FS-0001");
		await signIn(user, "V-0002");
		await user.type(screen.getByLabelText("Search the store"), "whole milk");
		await user.click(screen.getByRole("button", { name: "Search" }));
		expect(await screen.findByText(/Milk\. 3 products hidden\./)).toBeInTheDocument();
		await user.click(screen.getByLabelText("Hide products with my allergens"));
		await user.click(await screen.findByRole("link", { name: "Coral Bay Whole milk 1 L" }));
		expect(await screen.findByText(/Contains milk, which you asked to avoid/)).toBeInTheDocument();
		const replace = await screen.findByRole("region", { name: "Replace with…" });
		expect(within(replace).getByText(/without milk/)).toBeInTheDocument();
		expect(screen.getByRole("table", { name: "Nutrition values per 100 ml" })).toBeInTheDocument();
	});

	it("filters search results from the sidebar", async () => {
		const { user } = renderApp();
		await signIn(user, "V-0003");
		await user.click(screen.getAllByRole("link", { name: "All aisles" })[0]);
		await screen.findByRole("heading", { level: 2, name: "8 products" });
		await user.click(screen.getByRole("radio", { name: /^Bakery/ }));
		expect(await screen.findByRole("heading", { level: 2, name: "1 product" })).toBeInTheDocument();
		await user.click(screen.getByRole("radio", { name: /^All aisles/ }));
		await user.click(screen.getByRole("checkbox", { name: "Vegan" }));
		expect(await screen.findByRole("heading", { level: 2, name: "2 products" })).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Nutri-Score A" }));
		expect(screen.getByRole("button", { name: "Nutri-Score A" })).toHaveAttribute("aria-pressed", "true");
		expect(await screen.findByRole("heading", { level: 2, name: "0 products" })).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Clear all filters" }));
		await user.type(screen.getByLabelText("Maximum price in bells"), "95");
		await user.click(screen.getByRole("button", { name: "Go" }));
		expect(await screen.findByRole("heading", { level: 2, name: "1 product" })).toBeInTheDocument();
		await user.click(screen.getByRole("checkbox", { name: "In stock only" }));
		await user.click(screen.getByRole("button", { name: "Filters (2)" }));
		expect(screen.getByRole("button", { name: "Filters (2)" })).toHaveAttribute("aria-expanded", "true");
		await user.click(screen.getByRole("button", { name: "Clear all filters" }));
		expect(await screen.findByRole("heading", { level: 2, name: "8 products" })).toBeInTheDocument();
		await user.selectOptions(screen.getByLabelText("Sort by"), "price");
		expect(screen.getByLabelText("Sort by")).toHaveValue("price");
	});

	it("compares products side by side", async () => {
		const { user } = renderApp();
		await signIn(user, "V-0001");
		await user.click(screen.getAllByRole("link", { name: "Dairy & Eggs" })[0]);
		await screen.findByRole("heading", { level: 2, name: "5 products" });
		await user.click(await screen.findByRole("checkbox", { name: "Compare Coral Bay Whole milk 1 L" }));
		await user.click(screen.getByRole("checkbox", { name: "Compare Driftwood Oat drink 1 L" }));
		expect(screen.getByRole("region", { name: "Comparison" })).toHaveTextContent("2 of 3 products selected");
		await user.click(screen.getByRole("link", { name: "Compare now" }));
		const table = await screen.findByRole("table");
		expect(within(table).getByRole("columnheader", { name: "Driftwood Oat drink 1 L" })).toBeInTheDocument();
		expect(within(table).getByRole("rowheader", { name: "Price per kg, L or piece" })).toBeInTheDocument();
		await user.click(within(table).getByRole("button", { name: "Remove from comparison: Driftwood Oat drink 1 L" }));
		expect(screen.getByRole("link", { name: "Compare (1)" })).toBeInTheDocument();
	});

	it("explains unknown villagers and creates new ones", async () => {
		const { user } = renderApp();
		await user.type(await screen.findByLabelText("Your villager number"), "V-7777");
		await user.click(screen.getByRole("button", { name: "Sign in" }));
		expect(await screen.findByRole("alert")).toHaveTextContent("We could not find the villager number V-7777");
		await user.click(screen.getByRole("button", { name: "Create a new account" }));
		await screen.findByRole("heading", { level: 1, name: "Before you start" });
		await user.click(screen.getByLabelText("Bakery"));
		await user.click(screen.getByLabelText("Suggest products for me, based on my orders and what I look at"));
		await user.click(screen.getByLabelText("Larger"));
		await user.click(screen.getByRole("button", { name: "Save and start shopping" }));
		expect(await screen.findByRole("region", { name: "To get you started" })).toHaveTextContent("Popular in your favorite category: Bakery");
		expect(document.documentElement.dataset.textSize).toBe("larger");
	});

	it("shows and erases the villager's data", async () => {
		const { user } = renderApp();
		await signIn(user, "V-0002");
		await user.click(screen.getByRole("link", { name: /Hello, V-0002/ }));
		await user.click(screen.getByLabelText("Soy"));
		await user.click(screen.getByRole("button", { name: "Save my changes" }));
		expect(await screen.findByText("Your changes are saved.")).toBeInTheDocument();
		await user.click(screen.getByRole("link", { name: /My data$/ }));
		expect(await screen.findByText("milk and soy")).toBeInTheDocument();
		expect(await screen.findByText(/Orders from before the online store/)).toHaveTextContent("4");
		await user.click(screen.getByRole("button", { name: "Erase my data" }));
		await user.click(screen.getByRole("button", { name: "No, keep my data" }));
		await user.click(screen.getByRole("button", { name: "Erase my data" }));
		await user.click(screen.getByRole("button", { name: "Yes, erase everything" }));
		expect(await screen.findByText("Your data has been erased, here and on the recommendation service.")).toBeInTheDocument();
		expect(screen.getByLabelText("Your villager number")).toBeInTheDocument();
	});

	it("keeps the order confirmation when the catalog cannot be refreshed", async () => {
		const store = new MockStore(fakeFetch(), "/mock/");
		const { user } = renderApp("/", store);
		await signIn(user, "V-0001");
		await user.click(await screen.findByRole("button", { name: "Add Island Baguette 1 piece to cart" }));
		store.loadCatalog = async () => {
			throw new Error("offline");
		};
		await user.click(screen.getByRole("link", { name: /^Cart 1 item/ }));
		await user.click(await screen.findByRole("link", { name: "Go to payment" }));
		await user.click(await screen.findByRole("button", { name: "Pay 100 bells" }));
		expect(await screen.findByRole("heading", { level: 1, name: "Thank you, your order is confirmed" })).toBeInTheDocument();
		await new Promise((r) => setTimeout(r, 50));
		expect(screen.getByRole("heading", { level: 1, name: "Thank you, your order is confirmed" })).toBeInTheDocument();
	});

	it("records the first visit with the consent just given", async () => {
		const store = new MockStore(fakeFetch(), "/mock/");
		const { user } = renderApp("/", store);
		await signIn(user, "V-0001");
		await user.click(screen.getByRole("link", { name: /My data$/ }));
		expect(await screen.findByText(/Used a part of the store/)).toBeInTheDocument();
	});

	it("tells the villager when the store cannot open", async () => {
		renderApp("/", new MockStore(async () => new Response("", { status: 500 }), "/mock/"));
		expect(await screen.findByRole("heading", { level: 1, name: "The store cannot open right now" })).toBeInTheDocument();
	});

	it("brings the villager back from the payment page, with or without paying", async () => {
		const store = new MockStore(fakeFetch(), "/mock/");
		const first = renderApp("/", store);
		await signIn(first.user, "V-0001");
		cleanup();
		localStorage.setItem("fs.cart.V-0001", JSON.stringify([{ productId: "FS-0001", quantity: 2, source: "none" }]));
		renderApp("/checkout/cancel", store);
		expect(await screen.findByRole("heading", { level: 1, name: "Payment cancelled" })).toBeInTheDocument();
		expect(await screen.findByText("Nothing was charged. Your cart is kept, with 2 items.")).toBeInTheDocument();
		cleanup();
		renderApp("/checkout/success", store);
		expect(await screen.findByRole("heading", { level: 1, name: "Thank you, your payment went through" })).toBeInTheDocument();
		await waitFor(() => expect(JSON.parse(localStorage.getItem("fs.cart.V-0001") ?? "[]")).toEqual([]));
	});
});

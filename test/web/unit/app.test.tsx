import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { MockStore } from "~/api/mockStore";
import { AppContent, Providers } from "~/App";
import { fakeFetch } from "../fixtures";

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
		await user.click(within(again).getByRole("button", { name: "Add to cart: Island Baguette 1 piece" }));
		await waitFor(() => expect(screen.getByTestId("announcer")).toHaveTextContent("Baguette added to your cart. 1 item in your cart."), { timeout: 2000 });
		expect(screen.getByRole("link", { name: /Cart 1 item, 100 bells/ })).toBeInTheDocument();
		await user.click(screen.getByRole("link", { name: /Cart/ }));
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
		const popular = await screen.findByRole("region", { name: "Popular on the island" });
		const first = within(popular).getAllByRole("listitem")[0];
		const name = within(first).getByRole("heading").textContent!;
		await user.click(within(first).getByRole("button", { name: /Not for me/ }));
		expect(within(screen.getByRole("region", { name: "Popular on the island" })).queryByText(name)).toBeNull();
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
	});

	it("warns about a declared allergen and offers a replacement", async () => {
		const { user } = renderApp("/product/FS-0001");
		await signIn(user, "V-0002");
		await user.click(screen.getByRole("link", { name: "Search" }));
		await user.type(screen.getByLabelText("What are you looking for?"), "whole milk");
		await user.click(screen.getByLabelText("Hide products with my allergens"));
		await user.click(screen.getByRole("button", { name: "Search" }));
		await user.click(await screen.findByRole("link", { name: "Coral Bay Whole milk 1 L" }));
		expect(await screen.findByText(/Contains milk, which you asked to avoid/)).toBeInTheDocument();
		const replace = await screen.findByRole("region", { name: "Replace with…" });
		expect(within(replace).getByText(/without milk/)).toBeInTheDocument();
		expect(screen.getByRole("table", { name: "Nutrition values per 100 ml" })).toBeInTheDocument();
	});

	it("compares products side by side", async () => {
		const { user } = renderApp();
		await signIn(user, "V-0001");
		await user.click(screen.getByRole("link", { name: "Search" }));
		await user.click(screen.getByRole("link", { name: "Dairy & Eggs" }));
		await screen.findByRole("heading", { level: 2, name: "5 products" });
		await user.click(await screen.findByRole("checkbox", { name: "Compare Coral Bay Whole milk 1 L" }));
		await user.click(screen.getByRole("checkbox", { name: "Compare Driftwood Oat drink 1 L" }));
		await user.click(screen.getByRole("link", { name: "Compare (2)" }));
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
		await user.click(screen.getByRole("link", { name: "My profile" }));
		await user.click(screen.getByLabelText("Soy"));
		await user.click(screen.getByRole("button", { name: "Save my changes" }));
		expect(await screen.findByText("Your changes are saved.")).toBeInTheDocument();
		await user.click(screen.getByRole("link", { name: "My data" }));
		expect(await screen.findByText("milk and soy")).toBeInTheDocument();
		expect(await screen.findByText(/Orders from before the online store/)).toHaveTextContent("4");
		await user.click(screen.getByRole("button", { name: "Erase my data" }));
		await user.click(screen.getByRole("button", { name: "No, keep my data" }));
		await user.click(screen.getByRole("button", { name: "Erase my data" }));
		await user.click(screen.getByRole("button", { name: "Yes, erase everything" }));
		expect(await screen.findByText("Your data has been erased, here and on the recommendation service.")).toBeInTheDocument();
		expect(screen.getByLabelText("Your villager number")).toBeInTheDocument();
	});

	it("tells the villager when the store cannot open", async () => {
		renderApp("/", new MockStore(async () => new Response("", { status: 500 }), "/mock/"));
		expect(await screen.findByRole("heading", { level: 1, name: "The store cannot open right now" })).toBeInTheDocument();
	});
});

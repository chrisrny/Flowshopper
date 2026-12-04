import { describe, expect, it, vi } from "vitest";
import { HttpStore } from "~/api/httpStore";
import { MockStore } from "~/api/mockStore";
import { ApiError } from "~/api/store";
import { fakeFetch } from "~test/fixtures";

const signal = () => new AbortController().signal;

describe("mock store", () => {
	it("signs in villagers of the dataset with their declared preferences", async () => {
		const store = new MockStore(fakeFetch(), "/mock/");
		const villager = await store.signIn(" v-0002 ");
		expect(villager).toMatchObject({ id: "V-0002", isNew: false, onboarded: false, consents: { personalization: false, analytics: false } });
		expect(villager.preferences.allergens).toEqual(["milk"]);
		await expect(store.signIn("V-9999")).rejects.toMatchObject({ code: "unknown_villager" });
		await expect(store.signIn("hello")).rejects.toBeInstanceOf(ApiError);
	});

	it("creates new villagers with identifiers that cannot clash with the dataset", async () => {
		const store = new MockStore(fakeFetch(), "/mock/");
		expect((await store.createVillager()).id).toBe("V-N0001");
		const second = await store.createVillager();
		expect(second).toMatchObject({ id: "V-N0002", isNew: true });
		expect((await store.signIn("V-N0002")).id).toBe("V-N0002");
	});

	it("serves recommendations with the saved preferences and consents", async () => {
		const store = new MockStore(fakeFetch(), "/mock/");
		const villager = await store.signIn("V-0001");
		const before = await store.recommend("V-0001", { endpoint: "usual", limit: 5 }, signal());
		expect(before.status).toBe("fallback_popular");
		await store.saveProfile({ ...villager, onboarded: true, consents: { personalization: true, analytics: false } });
		const after = await store.recommend("V-0001", { endpoint: "usual", limit: 5 }, signal());
		expect(after.status).toBe("ok");
		const reranked = await store.rerank("V-0001", ["FS-0003", "FS-0001"], signal());
		expect(reranked.product_ids).toEqual(["FS-0001", "FS-0003"]);
	});

	it("simulates a recommendation service that is down", async () => {
		const store = new MockStore(fakeFetch(), "/mock/");
		localStorage.setItem("fs.mock.recoDown", "true");
		await expect(store.recommend("V-0001", { endpoint: "popular", limit: 5 }, signal())).rejects.toMatchObject({ code: "service_unavailable" });
	});

	it("confirms orders, lowers the stock and refuses what is not in stock", async () => {
		const store = new MockStore(fakeFetch(), "/mock/");
		await store.signIn("V-0001");
		const order = await store.checkout("V-0001", [{ productId: "FS-0001", quantity: 3, source: "none" }]);
		expect(order.total).toBe(300);
		expect((await store.loadCatalog()).find((p) => p.id === "FS-0001")!.stock).toBe(7);
		await expect(store.checkout("V-0001", [{ productId: "FS-0008", quantity: 1, source: "none" }])).rejects.toMatchObject({ code: "out_of_stock" });
		expect((await store.getMyData("V-0001")).orders).toHaveLength(1);
	});

	it("logs sent events per villager and erases everything", async () => {
		const store = new MockStore(fakeFetch(), "/mock/");
		await store.signIn("V-0001");
		const batch = { batch_id: "b-1", sent_at: "", simulated: false, channel: "reco" as const, events: [{ event_id: "e-1", type: "product_view" as const, villager_id: "V-0001", timestamp: "", payload: {} }] };
		await store.sendEvents(batch);
		expect(store.sendOnExit(batch)).toBe(true);
		const data = await store.getMyData("V-0001");
		expect(data.batches).toHaveLength(2);
		expect(data.pastOrders).toBe(10);
		await store.erase("V-0001");
		await expect(store.getMyData("V-0001")).rejects.toMatchObject({ code: "unknown_villager" });
		const again = await store.signIn("V-0001");
		expect(again.preferences.allergens).toEqual([]);
		expect((await store.getMyData("V-0001")).pastOrders).toBe(0);
	});

	it("says clearly when the mock data has not been generated", async () => {
		const store = new MockStore(async () => new Response("<html>", { status: 200, headers: { "Content-Type": "text/html" } }), "/mock/");
		await expect(store.loadCatalog()).rejects.toMatchObject({ code: "mock_data_missing" });
	});
});

describe("http store", () => {
	const reply = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
	const article = (id: string) => ({ ID: id, Name: `Product ${id}`, Brand: "Nook", Category: "Food", Subcategory: "Bakery", Description: "", Size: 500, Unit: "g", Price: 100, Price_Unit: 200, Labels: "vegan|gluten_free", Allergens: [], Stock: 4, Energy: 250, Fat: 1, Saturated: 0.5, Sugars: 2, Salt: 1, Protein: 8, Fiber: null, Nutriscore: "B" });
	const user = { ID: "V-0001", Diets: ["vegan"], Allergies: ["milk"], Categories: ["Bakery"], Orders: ["O-000001", "O-000007"] };

	const backend = () => vi.fn(async (url: string, init?: RequestInit) => {
		const path = url.replace("http://api/api/v1", "");
		if (path.startsWith("/articles")) {
			const page = Number(new URL(url).searchParams.get("page"));
			return reply(200, { page, page_total: 2, results: 3, info: page === 0 ? [article("FS-0001"), article("FS-0002")] : [article("FS-0002"), article("FS-0003")] });
		}
		if (path === "/user/login" || path === "/user/register") {
			return reply(200, { data: "jwt-token" });
		}
		if (path === "/user/info" && init?.method === "GET") {
			return reply(200, { data: user });
		}
		if (path === "/user/data") {
			return reply(200, { data: { User: user, Sent_To_Recommendation: { Events: [{ Batch: { batch_id: "b-1", sent_at: "", simulated: false, channel: "reco", events: [] }, Result: "accepted", At: "2026-12-01" }] } } });
		}
		if (path.startsWith("/order/")) {
			const id = path.slice("/order/".length);
			return reply(200, { data: { ID: id, UID: "V-0001", Date: id === "O-000007" ? "2026-12-01" : "2025-11-02", Articles: { "FS-0001": 2, "FS-0003": 1 } } });
		}
		if (path === "/checkout") {
			return reply(200, { data: null });
		}
		if (path.startsWith("/recommendations")) {
			return reply(200, { data: {
				Popular: { request_id: "r-pop", feature: "popular", status: "ok", items: [{ product_id: "FS-0002", score: 1, reason: "Bought by 34 villagers" }] },
				Usual: { request_id: "r-usual", feature: "usual", status: "ok", items: [{ product_id: "FS-0001", score: 1, reason: "In 8 of your last 10 orders" }, { product_id: "FS-0003", score: 0.5, reason: "In 4 of your last 10 orders" }] },
				Buy_Again: { request_id: "r-again", feature: "buy_it_again", status: "empty_not_enough_history", items: [] }
			} });
		}
		if (path.startsWith("/article/")) {
			return reply(200, { data: { ...article("FS-0001"), Similar: [{ ID: "FS-0001" }, { ID: "FS-0002", Reason: "Same kind of bread, cheaper" }, "FS-0003"] } });
		}
		return init?.method === "GET" ? reply(200, { ok: true }) : reply(204);
	});

	it("follows the routes of the contract and sends the token", async () => {
		const fetcher = backend();
		const store = new HttpStore("http://api", fetcher as unknown as typeof fetch);
		const products = await store.loadCatalog();
		expect(products.map((p) => p.id)).toEqual(["FS-0001", "FS-0002", "FS-0003"]);
		expect(products[0]).toMatchObject({ unitPriceBasis: "per kg", labels: ["vegan", "gluten_free"], nutrition: { energyKcal: 250, fiber: null }, nutriscore: "B" });
		const villager = await store.signIn(" v-0001 ");
		expect(villager).toMatchObject({ id: "V-0001", preferences: { diets: ["vegan"], allergens: ["milk"], favoriteCategories: ["Bakery"] }, consents: { personalization: false } });
		await store.recommend("V-0001", { endpoint: "similar", productId: "FS-0001", context: "allergen", limit: 3 }, signal());
		await expect(store.rerank("V-0001", ["FS-0001"], signal())).rejects.toMatchObject({ code: "not_available" });
		await store.sendEvents({ batch_id: "b", sent_at: "", simulated: false, channel: "reco", events: [] });
		const calls = fetcher.mock.calls.map(([url, init]) => [url.replace("http://api/api/v1", ""), init?.method, (init?.headers as Record<string, string>)?.Authorization]);
		expect(calls).toContainEqual(["/user/login", "POST", undefined]);
		expect(calls).toContainEqual(["/article/FS-0001?limit=3", "GET", "jwt-token"]);
		expect(calls.some(([path]) => path.startsWith("/recommendations"))).toBe(false);
		expect(calls).toContainEqual(["/events", "POST", "jwt-token"]);
		expect(JSON.parse(fetcher.mock.calls.find(([url]) => url.endsWith("/user/login"))![1]!.body as string)).toEqual({ ID: "V-0001" });
	});

	it("fills the home page rows from one call to the recommendations route", async () => {
		const fetcher = backend();
		const store = new HttpStore("http://api", fetcher as unknown as typeof fetch);
		await store.signIn("V-0001");
		const [usual, popular, again, forYou] = await Promise.all([
			store.recommend("V-0001", { endpoint: "usual", limit: 5 }, signal()),
			store.recommend("V-0001", { endpoint: "popular", limit: 5 }, signal()),
			store.recommend("V-0001", { endpoint: "buy-it-again", limit: 5 }, signal()),
			store.recommend("V-0001", { endpoint: "for-you", limit: 5 }, signal())
		]);
		expect(usual).toMatchObject({ request_id: "r-usual", feature: "usual", items: [{ product_id: "FS-0001", reason: "In 8 of your last 10 orders" }, { product_id: "FS-0003" }] });
		expect(popular.items.map((item) => item.product_id)).toEqual(["FS-0002"]);
		expect(again).toMatchObject({ status: "empty_not_enough_history", items: [] });
		expect(forYou).toMatchObject({ feature: "for_you", status: "empty_low_confidence", items: [] });
		expect(fetcher.mock.calls.filter(([url]) => url.includes("/recommendations")).map(([url]) => url)).toEqual(["http://api/api/v1/recommendations?limit=5"]);
		const short = await store.recommend("V-0001", { endpoint: "usual", limit: 1 }, signal());
		expect(short.items).toHaveLength(1);
		await store.checkout("V-0001", []);
		await store.recommend("V-0001", { endpoint: "usual", limit: 1 }, signal());
		expect(fetcher.mock.calls.filter(([url]) => url.includes("/recommendations")).map(([url]) => url)).toEqual(["http://api/api/v1/recommendations?limit=5", "http://api/api/v1/recommendations?limit=1", "http://api/api/v1/recommendations?limit=1"]);
	});

	it("takes similar products from the article route", async () => {
		const store = new HttpStore("http://api", backend() as unknown as typeof fetch);
		const similar = await store.recommend("V-0001", { endpoint: "similar", productId: "FS-0001", limit: 5 }, signal());
		expect(similar).toMatchObject({ feature: "similar", status: "ok", items: [{ product_id: "FS-0002", reason: "Same kind of bread, cheaper" }, { product_id: "FS-0003", reason: "" }] });
		expect(similar.request_id).toMatch(/^r-site-/);
		const replace = await store.recommend("V-0001", { endpoint: "similar", productId: "FS-0001", context: "out_of_stock", limit: 1 }, signal());
		expect(replace).toMatchObject({ feature: "replace", items: [{ product_id: "FS-0002" }] });
		const controller = new AbortController();
		controller.abort();
		await expect(store.recommend("V-0001", { endpoint: "usual", limit: 5 }, controller.signal)).rejects.toThrow();
	});

	it("saves preferences on the backend and display settings on the device", async () => {
		const fetcher = backend();
		const store = new HttpStore("http://api", fetcher as unknown as typeof fetch);
		const created = await store.createVillager();
		expect(created.isNew).toBe(true);
		const saved = await store.saveProfile({ ...created, onboarded: true, consents: { personalization: true, analytics: false }, display: { textSize: "large", fewerSuggestions: true } });
		const put = fetcher.mock.calls.find(([url, init]) => url.endsWith("/user/info") && init?.method === "PUT")!;
		expect(JSON.parse(put[1]!.body as string)).toEqual({ Diets: ["vegan"], Allergies: ["milk"], Categories: ["Bakery"], Consent_Personalization: true, Consent_Analytics: false });
		expect(saved.onboarded).toBe(true);
		const again = await store.signIn("V-0001");
		expect(again).toMatchObject({ onboarded: true, consents: { personalization: true }, display: { textSize: "large" } });
	});

	it("checks out with the article list and reads my data", async () => {
		const fetcher = backend();
		const store = new HttpStore("http://api", fetcher as unknown as typeof fetch);
		await store.loadCatalog();
		await store.signIn("V-0001");
		const order = await store.checkout("V-0001", [{ productId: "FS-0001", quantity: 2, source: "none" }, { productId: "FS-0003", quantity: 1, source: "usual" }]);
		const post = fetcher.mock.calls.find(([url]) => url.endsWith("/checkout"))!;
		expect(JSON.parse(post[1]!.body as string)).toEqual({ Articles: { "FS-0001": 2, "FS-0003": 1 } });
		expect(order.total).toBe(300);
		const data = await store.getMyData();
		expect(data.pastOrders).toBeUndefined();
		expect(data).toMatchObject({ orderCount: 2, orders: [{ id: "O-000007", total: 300, lines: [{ productId: "FS-0001", quantity: 2, unitPrice: 100 }, { productId: "FS-0003", quantity: 1, unitPrice: 100 }] }, { id: "O-000001" }], batches: [{ batch: { batch_id: "b-1" }, result: "accepted" }] });
		await store.erase("V-0001");
		expect(fetcher.mock.calls.at(-1)).toEqual(["http://api/api/v1/user", expect.objectContaining({ method: "DELETE" })]);
	});

	it("goes to the payment page when checkout returns a link", async () => {
		const redirect = vi.fn();
		const store = new HttpStore("http://api", (async () => reply(200, { data: "https://pay.example/session" })) as unknown as typeof fetch, redirect);
		vi.spyOn(store, "loadCatalog").mockResolvedValue([]);
		void store.checkout("V-0001", [{ productId: "FS-0001", quantity: 1, source: "none" }]);
		await vi.waitFor(() => expect(redirect).toHaveBeenCalledWith("https://pay.example/session"));
		const confirmed = new HttpStore("http://api", (async () => reply(200, { data: { ID: "O-9", UID: "V-0001", Date: "2026-12-04", Articles: {} } })) as unknown as typeof fetch);
		vi.spyOn(confirmed, "loadCatalog").mockResolvedValue([]);
		await expect(confirmed.checkout("V-0001", [])).resolves.toMatchObject({ id: "O-9", total: 0 });
	});

	it("turns errors into explicit reasons", async () => {
		const store = new HttpStore("http://api", (async () => reply(404, { error: "unknown_villager", message: "No villager V-1" })) as unknown as typeof fetch);
		await expect(store.signIn("V-1")).rejects.toMatchObject({ code: "unknown_villager", message: "No villager V-1", status: 404 });
		const down = new HttpStore("http://api", (async () => {
			throw new TypeError("failed");
		}) as unknown as typeof fetch);
		await expect(down.loadCatalog()).rejects.toMatchObject({ code: "network_error" });
		const empty = new HttpStore("http://api", (async () => reply(204)) as unknown as typeof fetch);
		await expect(empty.sendEvents({ batch_id: "b", sent_at: "", simulated: false, channel: "reco", events: [] })).resolves.toBeUndefined();
	});

	it("sends the last events with the token when the page closes", async () => {
		const fetcher = backend();
		const store = new HttpStore("http://api", fetcher as unknown as typeof fetch);
		const batch = { batch_id: "b", sent_at: "", simulated: false, channel: "reco" as const, events: [] };
		expect(store.sendOnExit(batch)).toBe(false);
		await store.signIn("V-0001");
		expect(store.sendOnExit(batch)).toBe(true);
		expect(fetcher.mock.calls.at(-1)).toEqual(["http://api/api/v1/events", expect.objectContaining({ keepalive: true, headers: expect.objectContaining({ Authorization: "jwt-token" }) })]);
	});
});

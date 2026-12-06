import { describe, expect, it, vi } from "vitest";
import { HttpStore, fromTelemetry, toApiError, toTelemetry } from "~/api/httpStore";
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
	const notFound = () => reply(404, { detail: "Not Found" });
	const article = (id: string) => ({ ID: id, Name: `Product ${id}`, Brand: "Nook", Category: "Food", Subcategory: "Bakery", Description: "", Size: 500, Unit: "g", Price: 100, Price_Unit: 200, Labels: "vegan|gluten_free", Allergens: [], Stock: 4, Energy: 250, Fat: 1, Saturated: 0.5, Sugars: 2, Salt: 1, Protein: 8, Fiber: null, Nutriscore: "B" });
	const telemetry = { CART_ADD: [{ Data: "FS-0001", Reason: null, Feature: "USUAL" }, { Data: "FS-0003", Reason: null, Feature: null }], CART_REMOVE: [], SEARCH: [{ Data: "milk", Reason: null, Feature: null }], CLICK_RECOMMEND: [], CLICK_ARTICLE: [], DISMISS: [{ Data: "FS-0002", Reason: "Bought by 34 villagers", Feature: "POPULAR" }] };
	const user = { ID: "V-0001", Diets: ["vegan"], Allergies: ["milk"], Categories: ["Bakery"], Orders: ["O-000001", "O-000007"], Consent_Personalization: true, Consent_Analytics: true, Telemetry: telemetry };

	type Options = { articles?: boolean; recommendations?: boolean; orders?: boolean; checkout?: boolean };

	const backend = ({ articles = true, recommendations = true, orders = true, checkout = true }: Options = {}) => vi.fn(async (url: string, init?: RequestInit) => {
		if (!url.startsWith("http://api/api/v1")) {
			return url.endsWith("catalog.json")
				? reply(200, { products: [{ id: "FS-0009", name: "File product", price: 50, buyersRecent: 1, buyersTotal: 1, coBought: [] }] })
				: notFound();
		}
		const path = url.replace("http://api/api/v1", "");
		if (path.startsWith("/articles")) {
			if (!articles) {
				return notFound();
			}
			const page = Number(new URL(url).searchParams.get("page"));
			return reply(200, { error: false, data: { page, page_total: 2, results: 3, info: page === 0 ? [article("FS-0001"), article("FS-0002")] : [article("FS-0002"), article("FS-0003")] } });
		}
		if (path === "/user/login") {
			const id = JSON.parse(init!.body as string).ID;
			return id === "V-0404" ? reply(404, { error: true, data: `User of ID "${id}" does not exist!` }) : reply(200, { error: false, data: "jwt-token" });
		}
		if (path === "/user/register") {
			return reply(200, { error: false, data: "jwt-new" });
		}
		if (path === "/user/info" && init?.method === "GET") {
			const { Telemetry: _t, Orders: _o, ...info } = user;
			return reply(200, (init.headers as Record<string, string>).Authorization === "jwt-new" ? { ...info, ID: "4f1c2d" } : info);
		}
		if (path === "/user/info") {
			return new Response(null, { status: 200 });
		}
		if (path === "/user/data") {
			return reply(200, user);
		}
		if (path.startsWith("/order/")) {
			if (!orders) {
				return notFound();
			}
			const id = path.slice("/order/".length);
			return reply(200, { error: false, data: { ID: id, UID: "V-0001", Date: id === "O-000007" ? "2026-12-01" : "2025-11-02", Articles: { "FS-0001": 2, "FS-0003": 1 } } });
		}
		if (path === "/checkout") {
			return checkout ? reply(200, { error: false, data: null }) : notFound();
		}
		if (path.startsWith("/recommendations")) {
			return recommendations ? reply(200, { error: false, data: {
				MOST_BOUGHT_ISLAND: [{ Data: "FS-0002", Reason: "Bought by 34 villagers", Feature: "POPULAR" }],
				MOST_BOUGHT_VILLAGER: [{ Data: "FS-0001", Reason: "In 8 of your last 10 orders", Feature: "USUAL" }, { Data: "FS-0003", Reason: null, Feature: "USUAL" }],
				BUY_IT_AGAIN: [],
				FOR_YOU: [{ Data: "FS-0003", Reason: "Often bought with your usual milk", Feature: "FOR_YOU" }]
			} }) : notFound();
		}
		if (path.startsWith("/article/")) {
			return reply(200, { error: false, data: { ...article("FS-0001"), Similar: [{ Data: "FS-0001", Reason: null, Feature: "SIMILAR" }, { Data: "FS-0002", Reason: "Same kind of bread, cheaper", Feature: "SIMILAR" }, { Data: "FS-0003", Reason: null, Feature: "SIMILAR" }] } });
		}
		if (path === "/telemetry") {
			return reply(200, user);
		}
		if (path === "/user" && init?.method === "DELETE") {
			return new Response(null, { status: 204 });
		}
		return notFound();
	});

	const calls = (fetcher: ReturnType<typeof backend>) => fetcher.mock.calls.map(([url, init]) => [url.replace("http://api/api/v1", ""), init?.method, (init?.headers as Record<string, string> | undefined)?.Authorization]);

	it("reads the catalog from the articles route, or from the catalog file while the route is missing", async () => {
		const store = new HttpStore("http://api", backend() as unknown as typeof fetch, undefined, { catalogFile: "/mock/catalog.json" });
		const products = await store.loadCatalog();
		expect(products.map((p) => p.id)).toEqual(["FS-0001", "FS-0002", "FS-0003"]);
		expect(products[0]).toMatchObject({ unitPriceBasis: "per kg", labels: ["vegan", "gluten_free"], nutrition: { energyKcal: 250, fiber: null }, nutriscore: "B" });
		const blanks = new HttpStore("http://api", (async () => reply(200, { page: 0, page_total: 1, results: 1, info: [{ ...article("FS-0001"), Labels: [""], Allergens: [""], Nutriscore: null }] })) as unknown as typeof fetch);
		expect((await blanks.loadCatalog())[0]).toMatchObject({ labels: [], allergens: [], nutriscore: null });
		const fallback = new HttpStore("http://api", backend({ articles: false }) as unknown as typeof fetch, undefined, { catalogFile: "/mock/catalog.json" });
		expect(await fallback.loadCatalog()).toEqual([{ id: "FS-0009", name: "File product", price: 50 }]);
		const strict = new HttpStore("http://api", backend({ articles: false }) as unknown as typeof fetch);
		await expect(strict.loadCatalog()).rejects.toMatchObject({ code: "not_found", status: 404 });
		const missingFile = new HttpStore("http://api", backend({ articles: false }) as unknown as typeof fetch, undefined, { catalogFile: "/nowhere.json" });
		await expect(missingFile.loadCatalog()).rejects.toMatchObject({ code: "catalog_unavailable" });
	});

	it("signs in with the JWT and keeps the consents unticked until the first visit is saved", async () => {
		const fetcher = backend();
		const store = new HttpStore("http://api", fetcher as unknown as typeof fetch);
		const villager = await store.signIn(" v-0001 ");
		expect(villager).toMatchObject({ id: "V-0001", onboarded: false, preferences: { diets: ["vegan"], allergens: ["milk"], favoriteCategories: ["Bakery"] }, consents: { personalization: false, analytics: false } });
		expect(JSON.parse(fetcher.mock.calls[0][1]!.body as string)).toEqual({ ID: "V-0001" });
		expect(calls(fetcher)[1]).toEqual(["/user/info", "GET", "jwt-token"]);
		await store.saveProfile({ ...villager, onboarded: true, consents: { personalization: true, analytics: false }, display: { textSize: "large", fewerSuggestions: true } });
		const put = fetcher.mock.calls.find(([url, init]) => url.endsWith("/user/info") && init?.method === "PUT")!;
		expect(JSON.parse(put[1]!.body as string)).toEqual({ Diets: ["vegan"], Allergies: ["milk"], Categories: ["Bakery"], Consent_Personalization: true, Consent_Analytics: false });
		expect(await store.signIn("V-0001")).toMatchObject({ onboarded: true, consents: { personalization: true, analytics: true }, display: { textSize: "large" } });
		await expect(store.signIn("V-0404")).rejects.toMatchObject({ code: "not_found", message: 'User of ID "V-0404" does not exist!', status: 404 });
	});

	it("keeps the identifier of a new account as the backend gives it", async () => {
		const fetcher = backend();
		const store = new HttpStore("http://api", fetcher as unknown as typeof fetch);
		const created = await store.createVillager();
		expect(created).toMatchObject({ id: "4f1c2d", isNew: true, consents: { personalization: false } });
		await store.signIn("4f1c2d");
		expect(JSON.parse(fetcher.mock.calls.at(-2)![1]!.body as string)).toEqual({ ID: "4f1c2d" });
	});

	it("fills the home rows from the recommendations route and similar products from the article route", async () => {
		const fetcher = backend();
		const store = new HttpStore("http://api", fetcher as unknown as typeof fetch);
		await store.signIn("V-0001");
		const [usual, popular, again, forYou] = await Promise.all([
			store.recommend("V-0001", { endpoint: "usual", limit: 5 }, signal()),
			store.recommend("V-0001", { endpoint: "popular", limit: 5 }, signal()),
			store.recommend("V-0001", { endpoint: "buy-it-again", limit: 5 }, signal()),
			store.recommend("V-0001", { endpoint: "for-you", limit: 5 }, signal())
		]);
		expect(usual).toMatchObject({ feature: "usual", status: "ok", items: [{ product_id: "FS-0001", reason: "In 8 of your last 10 orders" }, { product_id: "FS-0003", reason: "" }] });
		expect(usual.request_id).toMatch(/^r-site-/);
		expect(popular.items.map((item) => item.product_id)).toEqual(["FS-0002"]);
		expect(again).toMatchObject({ status: "empty_low_confidence", items: [] });
		const cold = new HttpStore("http://api", (async (url: string) => (url.endsWith("/user/login") ? reply(200, { data: "jwt" }) : url.endsWith("/user/info") ? reply(200, user) : reply(200, { data: { MOST_BOUGHT_ISLAND: [{ Data: "FS-0002", Reason: "Popular", Feature: "POPULAR" }], MOST_BOUGHT_VILLAGER: [{ Data: "FS-0002", Reason: "Popular with other villagers", Feature: "POPULAR" }] } }))) as unknown as typeof fetch);
		await cold.signIn("V-0001");
		expect(await cold.recommend("V-0001", { endpoint: "usual", limit: 5 }, signal())).toMatchObject({ status: "fallback_popular", items: [{ product_id: "FS-0002" }] });
		expect(await cold.recommend("V-0001", { endpoint: "popular", limit: 5 }, signal())).toMatchObject({ status: "ok" });
		expect(forYou.items[0]).toMatchObject({ product_id: "FS-0003", reason: "Often bought with your usual milk" });
		expect(calls(fetcher).filter(([path]) => path!.startsWith("/recommendations"))).toEqual([["/recommendations", "GET", "jwt-token"]]);
		const one = await store.recommend("V-0001", { endpoint: "usual", limit: 1 }, signal());
		expect(one.items.map((item) => item.product_id)).toEqual(["FS-0001"]);
		expect(calls(fetcher).filter(([path]) => path!.startsWith("/recommendations"))).toHaveLength(1);
		const similar = await store.recommend("V-0001", { endpoint: "similar", productId: "FS-0001", limit: 5 }, signal());
		expect(similar).toMatchObject({ feature: "similar", items: [{ product_id: "FS-0002", reason: "Same kind of bread, cheaper" }, { product_id: "FS-0003" }] });
		expect(calls(fetcher).at(-1)).toEqual(["/article/FS-0001", "GET", "jwt-token"]);
		const replace = await store.recommend("V-0001", { endpoint: "similar", productId: "FS-0001", context: "out_of_stock", limit: 1 }, signal());
		expect(replace).toMatchObject({ feature: "replace", items: [{ product_id: "FS-0002" }] });
		await expect(store.rerank()).rejects.toMatchObject({ code: "not_available" });
		const controller = new AbortController();
		controller.abort();
		await expect(store.recommend("V-0001", { endpoint: "usual", limit: 5 }, controller.signal)).rejects.toThrow();
		const missing = new HttpStore("http://api", backend({ recommendations: false }) as unknown as typeof fetch);
		await missing.signIn("V-0001");
		await expect(missing.recommend("V-0001", { endpoint: "usual", limit: 5 }, signal())).rejects.toMatchObject({ status: 404 });
	});

	it("sends events one by one to the telemetry route, in the backend's vocabulary", async () => {
		const fetcher = backend();
		const store = new HttpStore("http://api", fetcher as unknown as typeof fetch);
		const event = (type: string, payload: Record<string, unknown>) => ({ event_id: type, type: type as never, villager_id: "V-0001", timestamp: "", payload });
		await store.sendEvents({ batch_id: "b", sent_at: "", simulated: false, channel: "reco", events: [event("search", { query: "milk" })] });
		expect(fetcher).not.toHaveBeenCalled();
		await store.signIn("V-0001");
		fetcher.mockClear();
		await store.sendEvents({ batch_id: "b", sent_at: "", simulated: false, channel: "reco", events: [
			event("add_to_cart", { product_id: "FS-0001", quantity: 2, source: "buy_it_again" }),
			event("reco_shown", { feature: "usual", request_id: "r", product_ids: [] }),
			event("search", { query: "milk", result_product_ids: [] })
		] });
		expect(fetcher.mock.calls.map(([url, init]) => [url.replace("http://api/api/v1", ""), JSON.parse(init!.body as string)])).toEqual([
			["/telemetry", { Event: "CART_ADD", Data: "FS-0001", Feature: "BUY_IT_AGAIN" }],
			["/telemetry", { Event: "SEARCH", Data: "milk", Feature: null }]
		]);
		fetcher.mockClear();
		await store.sendEvents({ batch_id: "b", sent_at: "", simulated: false, channel: "analytics", events: [event("feature_used", { feature: "compare" })] });
		expect(fetcher).not.toHaveBeenCalled();
		const down = new HttpStore("http://api", (async (url: string) => (url.endsWith("/telemetry") ? reply(500, null) : url.endsWith("/user/info") ? reply(200, user) : reply(200, { data: "jwt" }))) as unknown as typeof fetch, undefined, { retryMs: 0 });
		await down.signIn("V-0001");
		await expect(down.sendEvents({ batch_id: "b", sent_at: "", simulated: false, channel: "reco", events: [event("search", { query: "a" })] })).rejects.toMatchObject({ status: 500 });
	});

	it("maps every event to the telemetry vocabulary and back", () => {
		const event = (type: string, payload: Record<string, unknown>) => ({ event_id: "e", type: type as never, villager_id: "V-0001", timestamp: "", payload });
		expect(toTelemetry(event("product_view", { product_id: "FS-1", source: "replace" }))).toEqual({ Event: "CLICK_ARTICLE", Data: "FS-1", Feature: "SIMILAR" });
		expect(toTelemetry(event("reco_clicked", { product_id: "FS-1", feature: "cold_start" }))).toEqual({ Event: "CLICK_RECOMMEND", Data: "FS-1", Feature: "POPULAR" });
		expect(toTelemetry(event("reco_dismissed", { product_id: "FS-1", feature: "for_you" }))).toEqual({ Event: "DISMISS", Data: "FS-1", Feature: "FOR_YOU" });
		expect(toTelemetry(event("remove_from_cart", { product_id: "FS-1", quantity: 1 }))).toEqual({ Event: "CART_REMOVE", Data: "FS-1", Feature: null });
		expect(toTelemetry(event("add_to_cart", { quantity: 1 }))).toBeNull();
		expect(toTelemetry(event("feature_used", { feature: "compare" }))).toBeNull();
		const back = fromTelemetry("V-0001", telemetry as never);
		expect(back.map((e) => [e.type, e.payload])).toEqual([
			["add_to_cart", { product_id: "FS-0003" }],
			["add_to_cart", { product_id: "FS-0001", source: "usual" }],
			["search", { query: "milk" }],
			["reco_dismissed", { product_id: "FS-0002", feature: "popular" }]
		]);
	});

	it("keeps the events of a closing page and sends them at the next sign-in", async () => {
		localStorage.clear();
		let online = false;
		const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
			if (url.endsWith("/user/login")) {
				return reply(200, { data: "jwt" });
			}
			if (url.endsWith("/user/info")) {
				return reply(200, user);
			}
			return online ? reply(200, user) : reply(503, null);
		});
		const store = new HttpStore("http://api", fetcher as unknown as typeof fetch);
		const batch = { batch_id: "b", sent_at: "", simulated: false, channel: "reco" as const, events: [{ event_id: "e1", type: "search" as const, villager_id: "V-0001", timestamp: "", payload: { query: "milk" } }, { event_id: "e2", type: "add_to_cart" as const, villager_id: "V-0001", timestamp: "", payload: { product_id: "FS-0001", quantity: 1, source: "none" } }] };
		expect(store.sendOnExit(batch)).toBe(false);
		await store.signIn("V-0001");
		expect(store.sendOnExit({ ...batch, channel: "analytics" })).toBe(true);
		expect(store.sendOnExit(batch)).toBe(true);
		await vi.waitFor(() => expect(fetcher.mock.calls.some(([url, init]) => url.endsWith("/telemetry") && init?.keepalive)).toBe(true));
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(JSON.parse(localStorage.getItem("fs.http.outbox.V-0001")!)).toHaveLength(2);
		online = true;
		fetcher.mockClear();
		await store.signIn("V-0001");
		await vi.waitFor(() => expect(localStorage.getItem("fs.http.outbox.V-0001")).toBeNull());
		expect(fetcher.mock.calls.filter(([url]) => url.endsWith("/telemetry")).map(([, init]) => JSON.parse(init!.body as string).Event)).toEqual(["SEARCH", "CART_ADD"]);
	});

	it("checks out with the article quantities, and says so when ordering is not open yet", async () => {
		const fetcher = backend();
		const store = new HttpStore("http://api", fetcher as unknown as typeof fetch);
		await store.loadCatalog();
		await store.signIn("V-0001");
		const order = await store.checkout("V-0001", [{ productId: "FS-0001", quantity: 2, source: "none" }, { productId: "FS-0003", quantity: 1, source: "usual" }]);
		const post = fetcher.mock.calls.find(([url]) => url.endsWith("/checkout"))!;
		expect(JSON.parse(post[1]!.body as string)).toEqual({ Articles: { "FS-0001": 2, "FS-0003": 1 } });
		expect(order.total).toBe(300);
		const closed = new HttpStore("http://api", backend({ checkout: false }) as unknown as typeof fetch);
		await closed.loadCatalog();
		await expect(closed.checkout("V-0001", [{ productId: "FS-0001", quantity: 1, source: "none" }])).rejects.toMatchObject({ code: "checkout_unavailable", message: "Ordering online is not open yet. Your cart is kept, please try again later." });
		const broken = new HttpStore("http://api", (async (url: string) => (url.endsWith("/checkout") ? new Response("Internal Server Error", { status: 500 }) : reply(200, { page: 0, page_total: 1, results: 0, info: [] }))) as unknown as typeof fetch);
		await expect(broken.checkout("V-0001", [{ productId: "FS-0001", quantity: 1, source: "none" }])).rejects.toMatchObject({ code: "payment_unavailable", status: 500 });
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

	it("reads my data from the user and its stored telemetry, and skips orders it cannot fetch", async () => {
		const store = new HttpStore("http://api", backend() as unknown as typeof fetch);
		await store.loadCatalog();
		await store.signIn("V-0001");
		const data = await store.getMyData();
		expect(data).toMatchObject({ orderCount: 2, orders: [{ id: "O-000007", total: 300 }, { id: "O-000001" }] });
		expect(data.batches[0].batch.events.map((e) => e.type)).toEqual(["add_to_cart", "add_to_cart", "search", "reco_dismissed"]);
		const noOrders = new HttpStore("http://api", backend({ orders: false }) as unknown as typeof fetch);
		await noOrders.loadCatalog();
		await noOrders.signIn("V-0001");
		expect(await noOrders.getMyData()).toMatchObject({ orderCount: 2, orders: [] });
		const empty = new HttpStore("http://api", (async (url: string) => (url.endsWith("/user/data") ? reply(200, { ...user, Orders: [], Telemetry: { CART_ADD: [] } }) : url.includes("/user/info") ? reply(200, user) : reply(200, { data: { page: 0, page_total: 1, results: 0, info: [] } }))) as unknown as typeof fetch);
		await expect(empty.getMyData()).resolves.toMatchObject({ orderCount: 0, orders: [], batches: [] });
	});

	it("erases the account with the user route", async () => {
		const fetcher = backend();
		const store = new HttpStore("http://api", fetcher as unknown as typeof fetch);
		await store.signIn("V-0001");
		await store.erase("V-0001");
		expect(calls(fetcher).at(-1)).toEqual(["/user", "DELETE", "jwt-token"]);
	});

	it("signs in again when the token expired, and retries a read after a server error", async () => {
		let logins = 0;
		let infos = 0;
		const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
			if (url.endsWith("/user/login")) {
				logins++;
				return reply(200, { data: `jwt-${logins}` });
			}
			if (url.endsWith("/user/info")) {
				infos++;
				return infos === 1 ? reply(500, null) : reply(200, user);
			}
			if (url.endsWith("/user/data")) {
				return (init?.headers as Record<string, string>).Authorization === "jwt-1" ? reply(400, { error: true, data: "Token has expired, please log in again." }) : reply(200, user);
			}
			return reply(200, { data: { page: 0, page_total: 1, results: 0, info: [] } });
		});
		const store = new HttpStore("http://api", fetcher as unknown as typeof fetch, undefined, { retryMs: 0 });
		await expect(store.signIn("V-0001")).resolves.toMatchObject({ id: "V-0001" });
		expect(infos).toBe(2);
		await store.getMyData();
		expect(logins).toBe(2);
	});

	it("turns every error shape of the backend into an explicit reason", async () => {
		expect(toApiError({ error: true, data: "User does not exist." }, 404)).toMatchObject({ code: "not_found", message: "User does not exist.", status: 404 });
		expect(toApiError({ detail: "Not Found" }, 404)).toMatchObject({ code: "not_found", message: "Not Found" });
		expect(toApiError({ detail: [{ msg: "Field required" }, { msg: "Input should be 'A'" }] }, 422)).toMatchObject({ code: "invalid_parameter", message: "Field required; Input should be 'A'" });
		expect(toApiError({ error: "unknown_villager", message: "No villager V-1" }, 404)).toMatchObject({ code: "unknown_villager", message: "No villager V-1" });
		expect(toApiError(null, 502)).toMatchObject({ code: "server_error", message: "Request failed with status 502" });
		expect(toApiError(null, 418)).toMatchObject({ code: "http_error" });
		const down = new HttpStore("http://api", (async () => {
			throw new TypeError("failed");
		}) as unknown as typeof fetch);
		await expect(down.loadCatalog()).rejects.toMatchObject({ code: "network_error" });
		expect(new ApiError("x", "y")).toBeInstanceOf(Error);
	});
});

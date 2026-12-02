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

	it("calls the web backend and never the recommendation service directly", async () => {
		const fetcher = vi.fn(async () => reply(200, { ok: true }));
		const store = new HttpStore("http://api", fetcher as unknown as typeof fetch);
		await store.recommend("V-0001", { endpoint: "similar", productId: "FS-0001", context: "allergen", limit: 3 }, signal());
		await store.rerank("V-0001", ["FS-0001"], signal());
		await store.signIn(" v-0001 ");
		await store.loadCatalog();
		await store.createVillager();
		await store.checkout("V-0001", []);
		await store.getMyData("V-0001");
		await store.sendEvents({ batch_id: "b", sent_at: "", simulated: false, channel: "reco", events: [] });
		const urls = fetcher.mock.calls.map((call) => (call as unknown as [string])[0]);
		expect(urls[0]).toBe("http://api/api/recommendations/similar?limit=3&product_id=FS-0001&context=allergen");
		expect(urls.every((url) => url.startsWith("http://api/api/"))).toBe(true);
	});

	it("turns errors into explicit reasons", async () => {
		const store = new HttpStore("http://api", (async () => reply(404, { error: "unknown_villager", message: "No villager V-1" })) as unknown as typeof fetch);
		await expect(store.signIn("V-1")).rejects.toMatchObject({ code: "unknown_villager", message: "No villager V-1", status: 404 });
		const down = new HttpStore("http://api", (async () => {
			throw new TypeError("failed");
		}) as unknown as typeof fetch);
		await expect(down.loadCatalog()).rejects.toMatchObject({ code: "network_error" });
		const empty = new HttpStore("http://api", (async () => reply(204)) as unknown as typeof fetch);
		await expect(empty.erase("V-1")).resolves.toBeUndefined();
		await expect(empty.saveProfile({ id: "V-1" } as never)).resolves.toBeUndefined();
	});

	it("uses a beacon when the page closes", () => {
		const beacon = vi.fn(() => true);
		Object.defineProperty(navigator, "sendBeacon", { value: beacon, configurable: true });
		const store = new HttpStore("http://api");
		expect(store.sendOnExit({ batch_id: "b", sent_at: "", simulated: false, channel: "reco", events: [] })).toBe(true);
		expect(beacon).toHaveBeenCalledWith("http://api/api/events", expect.any(Blob));
	});
});

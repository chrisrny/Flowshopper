import { describe, expect, it, vi } from "vitest";
import type { StoreApi } from "~/api/store";
import { fetchRecommendations, rerankSafely } from "~/lib/reco";
import { withTimeout } from "~/lib/storage";
import type { RecoResponse } from "~/types";

const response: RecoResponse = { request_id: "r-1", feature: "popular", status: "ok", items: [] };

const storeWith = (overrides: Partial<StoreApi>) => overrides as StoreApi;

const never = (signal: AbortSignal) => new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))));

describe("recommendation client", () => {
	it("returns the response when the service answers in time", async () => {
		const store = storeWith({ recommend: vi.fn(async () => response) });
		expect(await fetchRecommendations(store, "V-0001", { endpoint: "popular", limit: 5 }, 100)).toEqual({ kind: "ok", response });
	});

	it("gives up after the timeout so the store keeps working", async () => {
		const store = storeWith({ recommend: (_v, _q, signal) => never(signal) });
		expect(await fetchRecommendations(store, "V-0001", { endpoint: "popular", limit: 5 }, 20)).toEqual({ kind: "unavailable", reason: "timeout" });
	});

	it("reports an error when the service fails", async () => {
		const store = storeWith({ recommend: async () => {
			throw new Error("503");
		} });
		expect(await fetchRecommendations(store, "V-0001", { endpoint: "popular", limit: 5 }, 100)).toEqual({ kind: "unavailable", reason: "error" });
	});

	it("keeps the original search order when reordering fails or changes the results", async () => {
		const ids = ["FS-0001", "FS-0002", "FS-0003"];
		const slow = storeWith({ rerank: (_v, _ids, signal) => never(signal) });
		expect(await rerankSafely(slow, "V-0001", ids, 20)).toEqual({ productIds: ids, requestId: null, reordered: false });
		const tampered = storeWith({ rerank: async () => ({ request_id: "r", feature: "search", status: "ok", product_ids: ["FS-0001", "FS-0009", "FS-0003"] }) });
		expect((await rerankSafely(tampered, "V-0001", ids, 100)).productIds).toEqual(ids);
		const duplicated = storeWith({ rerank: async () => ({ request_id: "r", feature: "search", status: "ok", product_ids: ["FS-0001", "FS-0001", "FS-0002"] }) });
		expect((await rerankSafely(duplicated, "V-0001", ids, 100)).productIds).toEqual(ids);
		const good = storeWith({ rerank: async () => ({ request_id: "r-2", feature: "search", status: "ok", product_ids: ["FS-0003", "FS-0001", "FS-0002"] }) });
		expect(await rerankSafely(good, "V-0001", ids, 100)).toEqual({ productIds: ["FS-0003", "FS-0001", "FS-0002"], requestId: "r-2", reordered: true });
		expect((await rerankSafely(good, "V-0001", ["FS-0001"], 100)).requestId).toBeNull();
	});

	it("clears the timer when the work finishes", async () => {
		await expect(withTimeout(async () => 5, 50)).resolves.toBe(5);
		await expect(withTimeout(async () => {
			throw new Error("boom");
		}, 50)).rejects.toThrow("boom");
	});
});

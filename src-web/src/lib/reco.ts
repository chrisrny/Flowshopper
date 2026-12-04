import type { StoreApi } from "~/api/store";
import type { RecoQuery, RecoResponse } from "~/types";
import { withTimeout } from "~/lib/storage";

export type RecoResult =
	| { kind: "ok"; response: RecoResponse }
	| { kind: "unavailable"; reason: "timeout" | "error" };

export async function fetchRecommendations(store: StoreApi, villagerId: string, query: RecoQuery, timeoutMs: number): Promise<RecoResult> {
	try {
		const response = await withTimeout((signal) => store.recommend(villagerId, query, signal), timeoutMs);
		return { kind: "ok", response };
	} catch (error) {
		return { kind: "unavailable", reason: error instanceof Error && error.message === "timeout" ? "timeout" : "error" };
	}
}

export type RerankResult = {
	productIds: string[];
	requestId: string | null;
	reordered: boolean;
};

export async function rerankSafely(store: StoreApi, villagerId: string, productIds: string[], timeoutMs: number): Promise<RerankResult> {
	if (productIds.length < 2) {
		return { productIds, requestId: null, reordered: false };
	}
	try {
		const response = await withTimeout((signal) => store.rerank(villagerId, productIds, signal), timeoutMs);
		const sameSet = response.product_ids.length === productIds.length && new Set(response.product_ids).size === productIds.length && response.product_ids.every((id) => productIds.includes(id));
		if (!sameSet) {
			return { productIds, requestId: null, reordered: false };
		}
		return { productIds: response.product_ids, requestId: response.request_id, reordered: response.status === "ok" };
	} catch {
		return { productIds, requestId: null, reordered: false };
	}
}

import type { CartLine, EventBatch, Order, Product, RecoQuery, RecoResponse, RerankResponse, Villager } from "~/types";
import { ApiError, type MyData, type StoreApi } from "./store";

export class HttpStore implements StoreApi {
	readonly mode = "http" as const;
	private base: string;
	private fetcher: typeof fetch;

	constructor(base: string, fetcher: typeof fetch = (...args) => fetch(...args)) {
		this.base = base;
		this.fetcher = fetcher;
	}

	private async request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
		let response: Response;
		try {
			response = await this.fetcher(`${this.base}${path}`, {
				method,
				signal,
				credentials: "include",
				headers: body === undefined ? undefined : { "Content-Type": "application/json" },
				body: body === undefined ? undefined : JSON.stringify(body)
			});
		} catch (error) {
			if (signal?.aborted) {
				throw error;
			}
			throw new ApiError("network_error", "The store server cannot be reached");
		}
		if (response.status === 204) {
			return undefined as T;
		}
		const data = await response.json().catch(() => null);
		if (!response.ok) {
			throw new ApiError(data?.error ?? "http_error", data?.message ?? `Request failed with status ${response.status}`, response.status);
		}
		return data as T;
	}

	loadCatalog() {
		return this.request<Product[]>("GET", "/api/catalog");
	}

	signIn(villagerId: string) {
		return this.request<Villager>("POST", "/api/session", { villager_id: villagerId.trim().toUpperCase() });
	}

	createVillager() {
		return this.request<Villager>("POST", "/api/villagers");
	}

	saveProfile(villager: Villager) {
		return this.request<Villager>("PUT", `/api/villagers/${encodeURIComponent(villager.id)}/profile`, villager);
	}

	recommend(_villagerId: string, query: RecoQuery, signal: AbortSignal) {
		const params = new URLSearchParams({ limit: String(query.limit) });
		if (query.productId) {
			params.set("product_id", query.productId);
		}
		if (query.context) {
			params.set("context", query.context);
		}
		return this.request<RecoResponse>("GET", `/api/recommendations/${query.endpoint}?${params}`, undefined, signal);
	}

	rerank(_villagerId: string, productIds: string[], signal: AbortSignal) {
		return this.request<RerankResponse>("POST", "/api/recommendations/rerank", { product_ids: productIds }, signal);
	}

	checkout(_villagerId: string, lines: CartLine[]) {
		return this.request<Order>("POST", "/api/checkout", { lines });
	}

	getMyData(villagerId: string) {
		return this.request<MyData>("GET", `/api/villagers/${encodeURIComponent(villagerId)}/data`);
	}

	sendEvents(batch: EventBatch) {
		return this.request<void>("POST", "/api/events", batch);
	}

	sendOnExit(batch: EventBatch) {
		if (typeof navigator === "undefined" || !navigator.sendBeacon) {
			return false;
		}
		return navigator.sendBeacon(`${this.base}/api/events`, new Blob([JSON.stringify(batch)], { type: "application/json" }));
	}

	erase(villagerId: string) {
		return this.request<void>("DELETE", `/api/villagers/${encodeURIComponent(villagerId)}`);
	}
}

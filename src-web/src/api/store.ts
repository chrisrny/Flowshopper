import { config } from "~/config";
import type { CartLine, EventBatch, Order, Product, RecoQuery, RecoResponse, RerankResponse, SentBatch, Villager } from "~/types";

export type MyData = {
	villager: Villager;
	orders: Order[];
	pastOrders?: number;
	orderCount?: number;
	batches: SentBatch[];
};

export class ApiError extends Error {
	code: string;
	status: number;

	constructor(code: string, message: string, status = 0) {
		super(message);
		this.code = code;
		this.status = status;
	}
}

export interface StoreApi {
	readonly mode: "mock" | "http";
	loadCatalog(): Promise<Product[]>;
	signIn(villagerId: string): Promise<Villager>;
	createVillager(): Promise<Villager>;
	saveProfile(villager: Villager): Promise<Villager>;
	recommend(villagerId: string, query: RecoQuery, signal: AbortSignal): Promise<RecoResponse>;
	rerank(villagerId: string, productIds: string[], signal: AbortSignal): Promise<RerankResponse>;
	checkout(villagerId: string, lines: CartLine[]): Promise<Order>;
	getMyData(villagerId: string): Promise<MyData>;
	sendEvents(batch: EventBatch): Promise<void>;
	sendOnExit(batch: EventBatch): boolean;
	erase(villagerId: string): Promise<void>;
}

let instance: StoreApi | null = null;

export async function getStore(): Promise<StoreApi> {
	if (!instance) {
		if (config.apiMode === "http") {
			const { HttpStore } = await import("~/api/httpStore");
			instance = new HttpStore(config.apiUrl, undefined, undefined, { catalogFile: config.catalogFile });
		} else {
			const { MockStore } = await import("~/api/mockStore");
			instance = new MockStore();
		}
	}
	return instance;
}

export function setStore(store: StoreApi | null) {
	instance = store;
}

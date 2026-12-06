import { config } from "~/config";
import { readJson, removeKey, writeJson } from "~/lib/storage";
import type { CartLine, Display, EventBatch, Order, Preferences, Product, RecoQuery, RecoResponse, RerankResponse, SentBatch, Villager } from "~/types";
import { recommend, rerank, type History, type MockProduct, type RecoContext } from "~/api/mockReco";
import { ApiError, type MyData, type StoreApi } from "~/api/store";

type SiteRecord = Omit<Villager, "id">;

type CatalogFile = { startDate: string; referenceDate: string; products: MockProduct[] };

const KEYS = {
	records: "fs.mock.villagers",
	newCount: "fs.mock.newCount",
	stock: "fs.mock.stock",
	erased: "fs.mock.erased",
	orders: (id: string) => `fs.mock.orders.${id}`,
	batches: (id: string) => `fs.mock.events.${id}`
};

const MAX_BATCHES = 100;

export const defaultDisplay: Display = { textSize: "normal", fewerSuggestions: false };

const emptyPreferences = (): Preferences => ({ diets: [], allergens: [], favoriteCategories: [] });

const wait = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
	if (ms <= 0) {
		resolve();
		return;
	}
	const timer = setTimeout(resolve, ms);
	signal.addEventListener("abort", () => {
		clearTimeout(timer);
		reject(new DOMException("Aborted", "AbortError"));
	});
});

export class MockStore implements StoreApi {
	readonly mode = "mock" as const;
	private fetcher: typeof fetch;
	private base: string;
	private catalog: Promise<CatalogFile> | null = null;
	private dataset: Promise<Record<string, Preferences>> | null = null;
	private histories = new Map<string, Promise<History | null>>();

	constructor(fetcher: typeof fetch = (...args) => fetch(...args), base = `${import.meta.env.BASE_URL}mock/`) {
		this.fetcher = fetcher;
		this.base = base;
	}

	private async json<T>(path: string): Promise<T> {
		const response = await this.fetcher(`${this.base}${path}`);
		if (!response.ok || !(response.headers.get("content-type") ?? "").includes("json")) {
			throw new ApiError("mock_data_missing", `Mock data ${path} is missing: run npm run mock:data`, response.status);
		}
		return response.json() as Promise<T>;
	}

	private loadCatalogFile() {
		this.catalog ??= this.json<CatalogFile>("catalog.json");
		return this.catalog;
	}

	private loadDataset() {
		this.dataset ??= this.json<Record<string, Preferences>>("villagers.json");
		return this.dataset;
	}

	private loadHistory(id: string) {
		if (readJson<string[]>(KEYS.erased, []).includes(id) || id.startsWith("V-N")) {
			return Promise.resolve(null);
		}
		let history = this.histories.get(id);
		if (!history) {
			history = this.json<History>(`history/${id}.json`).catch(() => null);
			this.histories.set(id, history);
		}
		return history;
	}

	private stockDeltas() {
		return readJson<Record<string, number>>(KEYS.stock, {});
	}

	private async products(): Promise<MockProduct[]> {
		const file = await this.loadCatalogFile();
		const deltas = this.stockDeltas();
		return file.products.map((p) => (deltas[p.id] ? { ...p, stock: Math.max(0, p.stock + deltas[p.id]) } : p));
	}

	async loadCatalog(): Promise<Product[]> {
		return (await this.products()).map(({ buyersRecent: _r, buyersTotal: _t, coBought: _c, ...product }) => product);
	}

	private records() {
		return readJson<Record<string, SiteRecord>>(KEYS.records, {});
	}

	private saveRecord(id: string, record: SiteRecord) {
		writeJson(KEYS.records, { ...this.records(), [id]: record });
	}

	async signIn(villagerId: string): Promise<Villager> {
		const id = villagerId.trim().toUpperCase();
		const record = this.records()[id];
		if (record) {
			return { id, ...record };
		}
		const dataset = await this.loadDataset();
		if (!/^V-\d{4}$/.test(id) || !dataset[id]) {
			throw new ApiError("unknown_villager", `No villager with the identifier ${id}`, 404);
		}
		const erased = readJson<string[]>(KEYS.erased, []).includes(id);
		const villager: Villager = {
			id,
			isNew: erased,
			onboarded: false,
			preferences: erased ? emptyPreferences() : { ...emptyPreferences(), ...dataset[id] },
			consents: { personalization: false, analytics: false },
			display: { ...defaultDisplay }
		};
		const { id: _id, ...rest } = villager;
		this.saveRecord(id, rest);
		return villager;
	}

	async createVillager(): Promise<Villager> {
		const next = readJson<number>(KEYS.newCount, 0) + 1;
		writeJson(KEYS.newCount, next);
		const id = `V-N${String(next).padStart(4, "0")}`;
		const villager: Villager = {
			id,
			isNew: true,
			onboarded: false,
			preferences: emptyPreferences(),
			consents: { personalization: false, analytics: false },
			display: { ...defaultDisplay }
		};
		const { id: _id, ...rest } = villager;
		this.saveRecord(id, rest);
		return villager;
	}

	async saveProfile(villager: Villager): Promise<Villager> {
		const { id, ...rest } = villager;
		this.saveRecord(id, rest);
		return villager;
	}

	private async context(villagerId: string): Promise<RecoContext> {
		const record = this.records()[villagerId];
		const products = new Map((await this.products()).map((p) => [p.id, p]));
		return {
			products,
			history: await this.loadHistory(villagerId),
			preferences: record?.preferences ?? emptyPreferences(),
			consents: record?.consents ?? { personalization: false, analytics: false },
			villagerId
		};
	}

	private async simulateService(signal: AbortSignal) {
		await wait(config.mockRecoDelayMs, signal);
		if (config.mockRecoDown || readJson<boolean>("fs.mock.recoDown", false)) {
			throw new ApiError("service_unavailable", "The recommendation service does not answer", 503);
		}
	}

	async recommend(villagerId: string, query: RecoQuery, signal: AbortSignal): Promise<RecoResponse> {
		await this.simulateService(signal);
		return recommend(await this.context(villagerId), query);
	}

	async rerank(villagerId: string, productIds: string[], signal: AbortSignal): Promise<RerankResponse> {
		await this.simulateService(signal);
		return rerank(await this.context(villagerId), productIds);
	}

	async checkout(villagerId: string, lines: CartLine[]): Promise<Order> {
		const products = new Map((await this.products()).map((p) => [p.id, p]));
		const missing = lines.find((line) => (products.get(line.productId)?.stock ?? 0) < line.quantity);
		if (missing) {
			const product = products.get(missing.productId);
			throw new ApiError("out_of_stock", `Not enough stock for ${product?.name ?? missing.productId}`, 409);
		}
		const orderLines = lines.map((line) => ({ productId: line.productId, quantity: line.quantity, unitPrice: products.get(line.productId)!.price }));
		const order: Order = {
			id: `O-MOCK-${Date.now().toString(36).toUpperCase()}`,
			date: new Date().toISOString(),
			lines: orderLines,
			total: orderLines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0)
		};
		const deltas = this.stockDeltas();
		for (const line of lines) {
			deltas[line.productId] = (deltas[line.productId] ?? 0) - line.quantity;
		}
		writeJson(KEYS.stock, deltas);
		writeJson(KEYS.orders(villagerId), [order, ...readJson<Order[]>(KEYS.orders(villagerId), [])]);
		return order;
	}

	async getMyData(villagerId: string): Promise<MyData> {
		const record = this.records()[villagerId];
		if (!record) {
			throw new ApiError("unknown_villager", `No villager with the identifier ${villagerId}`, 404);
		}
		const history = await this.loadHistory(villagerId);
		return {
			villager: { id: villagerId, ...record },
			orders: readJson<Order[]>(KEYS.orders(villagerId), []),
			pastOrders: history?.orders ?? 0,
			batches: readJson<SentBatch[]>(KEYS.batches(villagerId), [])
		};
	}

	private logBatch(batch: EventBatch) {
		const byVillager = new Map<string, EventBatch>();
		for (const event of batch.events) {
			const existing = byVillager.get(event.villager_id) ?? { ...batch, events: [] };
			existing.events.push(event);
			byVillager.set(event.villager_id, existing);
		}
		for (const [id, part] of byVillager) {
			const entry: SentBatch = { batch: part, result: "accepted", at: new Date().toISOString() };
			writeJson(KEYS.batches(id), [entry, ...readJson<SentBatch[]>(KEYS.batches(id), [])].slice(0, MAX_BATCHES));
		}
	}

	async sendEvents(batch: EventBatch): Promise<void> {
		this.logBatch(batch);
	}

	sendOnExit(batch: EventBatch): boolean {
		this.logBatch(batch);
		return true;
	}

	async erase(villagerId: string): Promise<void> {
		const records = this.records();
		delete records[villagerId];
		writeJson(KEYS.records, records);
		removeKey(KEYS.orders(villagerId));
		removeKey(KEYS.batches(villagerId));
		if (!villagerId.startsWith("V-N")) {
			writeJson(KEYS.erased, [...new Set([...readJson<string[]>(KEYS.erased, []), villagerId])]);
		}
		this.histories.delete(villagerId);
	}
}

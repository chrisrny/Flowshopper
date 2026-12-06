import { readJson, removeKey, writeJson } from "~/lib/storage";
import type { Allergen, CartLine, Category, Consents, Diet, Display, EventBatch, EventType, Feature, Order, Product, RecoEndpoint, RecoItem, RecoQuery, RecoResponse, RecoStatus, RerankResponse, SentBatch, StoreEvent, Villager } from "~/types";
import { ApiError, type MyData, type StoreApi } from "~/api/store";

export type Article = {
	ID: string;
	Name: string;
	Brand: string;
	Category: string;
	Subcategory: string;
	Description: string;
	Size: number;
	Unit: string;
	Price: number;
	Price_Unit: number;
	Labels: string[] | string;
	Allergens: string[] | string;
	Stock: number;
	Energy: number | null;
	Fat: number | null;
	Saturated: number | null;
	Sugars: number | null;
	Salt: number | null;
	Protein: number | null;
	Fiber: number | null;
	Nutriscore: string | null;
};

export type ArticlePage = {
	page: number;
	page_total: number;
	results: number;
	info: Article[];
};

export const TELEMETRY_EVENTS = ["CART_ADD", "CART_REMOVE", "SEARCH", "CLICK_RECOMMEND", "CLICK_ARTICLE", "DISMISS"] as const;

export type TelemetryEvent = (typeof TELEMETRY_EVENTS)[number];

export type TelemetryFeature = "POPULAR" | "USUAL" | "BUY_IT_AGAIN" | "FOR_YOU" | "SIMILAR";

export type Telemetry = { Event: TelemetryEvent; Data: string; Feature: TelemetryFeature | null };

export type User = {
	ID: string;
	Diets: Diet[];
	Allergies: Allergen[];
	Categories: Category[];
	Orders?: string[];
	Consent_Personalization?: boolean;
	Consent_Analytics?: boolean;
	Telemetry?: Partial<Record<TelemetryEvent, { Data: string; Feature: TelemetryFeature | null }[]>>;
};

export type UserOrder = { ID: string; UID?: string; Date: string; Articles: Record<string, number> };

export type EventLog = { Batch: EventBatch; Result: "accepted" | "failed"; At: string };

export type UserData = User | {
	User: User;
	Sent_To_Recommendation?: { Events?: EventLog[] } & Record<string, unknown>;
};

export const RECENT_ORDERS = 10;

export const HOME_LISTS_MS = 30000;

type RawItem = string | { product_id?: string; ID?: string; Data?: string; score?: number; reason?: string; Reason?: string | null };

type RawReco = (Omit<Partial<RecoResponse>, "items"> & { items?: RawItem[] }) | RawItem[] | null | undefined;

export const HOME_KEYS: Record<Exclude<RecoEndpoint, "similar">, { key: string; feature: Feature }> = {
	"popular": { key: "MOST_BOUGHT_ISLAND", feature: "popular" },
	"usual": { key: "MOST_BOUGHT_VILLAGER", feature: "usual" },
	"buy-it-again": { key: "BUY_IT_AGAIN", feature: "buy_it_again" },
	"for-you": { key: "FOR_YOU", feature: "for_you" }
};

const TO_TELEMETRY_FEATURE: Partial<Record<string, TelemetryFeature>> = {
	popular: "POPULAR",
	cold_start: "POPULAR",
	usual: "USUAL",
	buy_it_again: "BUY_IT_AGAIN",
	for_you: "FOR_YOU",
	similar: "SIMILAR",
	replace: "SIMILAR"
};

const FROM_TELEMETRY_FEATURE: Record<TelemetryFeature, Feature> = {
	POPULAR: "popular",
	USUAL: "usual",
	BUY_IT_AGAIN: "buy_it_again",
	FOR_YOU: "for_you",
	SIMILAR: "similar"
};

const TELEMETRY_TYPES: Record<TelemetryEvent, EventType> = {
	CART_ADD: "add_to_cart",
	CART_REMOVE: "remove_from_cart",
	SEARCH: "search",
	CLICK_RECOMMEND: "reco_clicked",
	CLICK_ARTICLE: "product_view",
	DISMISS: "reco_dismissed"
};

export function toTelemetry(event: StoreEvent): Telemetry | null {
	const payload = event.payload as Record<string, unknown>;
	const feature = TO_TELEMETRY_FEATURE[String(payload.feature ?? payload.source ?? "")] ?? null;
	const product = typeof payload.product_id === "string" ? payload.product_id : null;
	switch (event.type) {
		case "add_to_cart":
			return product ? { Event: "CART_ADD", Data: product, Feature: feature } : null;
		case "remove_from_cart":
			return product ? { Event: "CART_REMOVE", Data: product, Feature: null } : null;
		case "search":
			return typeof payload.query === "string" ? { Event: "SEARCH", Data: payload.query, Feature: null } : null;
		case "reco_clicked":
			return product ? { Event: "CLICK_RECOMMEND", Data: product, Feature: feature } : null;
		case "product_view":
			return product ? { Event: "CLICK_ARTICLE", Data: product, Feature: feature } : null;
		case "reco_dismissed":
			return product ? { Event: "DISMISS", Data: product, Feature: feature } : null;
		default:
			return null;
	}
}

export function fromTelemetry(villagerId: string, telemetry: User["Telemetry"]): StoreEvent[] {
	return TELEMETRY_EVENTS.flatMap((name) => [...(telemetry?.[name] ?? [])].reverse().map((entry, index): StoreEvent => {
		const feature = entry.Feature ? FROM_TELEMETRY_FEATURE[entry.Feature] : undefined;
		const type = TELEMETRY_TYPES[name];
		const payload: Record<string, unknown> = type === "search" ? { query: entry.Data } : { product_id: entry.Data };
		if (feature) {
			payload[type === "add_to_cart" || type === "product_view" ? "source" : "feature"] = feature;
		}
		return { event_id: `${name}-${index}`, type, villager_id: villagerId, timestamp: "", payload };
	}));
}

let localRequests = 0;

export function toReco(raw: RawReco, feature: Feature): RecoResponse {
	const list: RawItem[] = Array.isArray(raw) ? raw : raw?.items ?? [];
	const items: RecoItem[] = list
		.map((item, index): RecoItem | null => {
			const productId = typeof item === "string" ? item : item.product_id ?? item.ID ?? item.Data;
			if (!productId) {
				return null;
			}
			const reason = typeof item === "string" ? "" : item.reason ?? item.Reason ?? "";
			const score = typeof item === "string" || item.score === undefined ? 1 - index / Math.max(1, list.length) : item.score;
			return { product_id: productId, score, reason };
		})
		.filter((item): item is RecoItem => item !== null);
	const meta = Array.isArray(raw) ? {} : raw ?? {};
	const status: RecoStatus = meta.status ?? (items.length ? "ok" : "empty_low_confidence");
	return {
		request_id: meta.request_id ?? `r-site-${Date.now().toString(36)}-${++localRequests}`,
		feature: meta.feature ?? feature,
		villager_id: meta.villager_id,
		status,
		items,
		model_version: meta.model_version
	};
}

const abortable = <T>(promise: Promise<T>, signal: AbortSignal) => new Promise<T>((resolve, reject) => {
	if (signal.aborted) {
		reject(new DOMException("Aborted", "AbortError"));
		return;
	}
	signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
	promise.then(resolve, reject);
});

type LocalSettings = {
	isNew: boolean;
	onboarded: boolean;
	consents: Consents;
	display: Display;
};

const settingsKey = (id: string) => `fs.http.settings.${id}`;

const outboxKey = (id: string) => `fs.http.outbox.${id}`;

const defaultSettings = (isNew: boolean): LocalSettings => ({
	isNew,
	onboarded: false,
	consents: { personalization: false, analytics: false },
	display: { textSize: "normal", fewerSuggestions: false }
});

const BASIS: Record<string, string> = { g: "per kg", ml: "per L", piece: "per piece" };

const list = (value: string[] | string | null | undefined) => (Array.isArray(value) ? value : (value ?? "").split("|").map((v) => v.trim()).filter(Boolean));

const unwrap = <T>(body: unknown): T => (body && typeof body === "object" && "data" in body ? (body as { data: T }).data : (body as T));

const errorCodes: Record<number, string> = { 400: "invalid_parameter", 401: "unauthorized", 403: "forbidden", 404: "not_found", 422: "invalid_parameter" };

export function toApiError(body: unknown, status: number) {
	const data = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
	const detail = data.detail;
	const message = typeof data.message === "string" ? data.message
		: typeof data.data === "string" ? data.data
		: typeof detail === "string" ? detail
		: Array.isArray(detail) ? detail.map((d) => (d && typeof d === "object" && "msg" in d ? String(d.msg) : String(d))).join("; ")
		: `Request failed with status ${status}`;
	const code = typeof data.error === "string" ? data.error : errorCodes[status] ?? (status >= 500 ? "server_error" : "http_error");
	return new ApiError(code, message, status);
}

const expiredToken = (error: unknown) => error instanceof ApiError && error.status !== undefined && [400, 401].includes(error.status) && /token/i.test(error.message);

const routeMissing = (error: unknown) => error instanceof ApiError && (error.status === 404 || error.status === 405) && /^not found$|method not allowed/i.test(error.message);

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const RETRY_MS = 1100;

const normalizeId = (id: string) => {
	const trimmed = id.trim();
	return /^v-\d+$/i.test(trimmed) ? trimmed.toUpperCase() : trimmed;
};

export function toProduct(article: Article): Product {
	return {
		id: article.ID,
		name: article.Name,
		brand: article.Brand,
		category: article.Category,
		subcategory: article.Subcategory,
		description: article.Description,
		size: article.Size,
		unit: article.Unit,
		price: article.Price,
		unitPrice: article.Price_Unit,
		unitPriceBasis: BASIS[article.Unit] ?? `per ${article.Unit}`,
		labels: list(article.Labels),
		allergens: list(article.Allergens),
		stock: article.Stock,
		nutrition: {
			energyKcal: article.Energy ?? null,
			fat: article.Fat ?? null,
			saturatedFat: article.Saturated ?? null,
			sugars: article.Sugars ?? null,
			salt: article.Salt ?? null,
			protein: article.Protein ?? null,
			fiber: article.Fiber ?? null
		},
		nutriscore: article.Nutriscore || null
	};
}

export function toOrder(order: UserOrder, prices: Map<string, number>): Order {
	const lines = Object.entries(order.Articles ?? {}).map(([productId, quantity]) => ({ productId, quantity, unitPrice: prices.get(productId) ?? 0 }));
	return {
		id: order.ID,
		date: order.Date,
		lines,
		total: lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0)
	};
}

export type HttpOptions = { catalogFile?: string | null; retryMs?: number };

export class HttpStore implements StoreApi {
	readonly mode = "http" as const;
	private base: string;
	private fetcher: typeof fetch;
	private redirect: (url: string) => void;
	private catalogFile: string | null;
	private retryMs: number;
	private token: string | null = null;
	private villagerId: string | null = null;
	private prices = new Map<string, number>();
	private homeLists: { limit: number; at: number; lists: Promise<Record<string, RawReco>> } | null = null;
	private telemetryQueue: Promise<unknown> = Promise.resolve();
	private draining = false;

	constructor(base: string, fetcher: typeof fetch = (...args) => fetch(...args), redirect = (url: string) => window.location.assign(url), options: HttpOptions = {}) {
		this.base = base;
		this.fetcher = fetcher;
		this.redirect = redirect;
		this.catalogFile = options.catalogFile === undefined ? null : options.catalogFile;
		this.retryMs = options.retryMs ?? RETRY_MS;
	}

	private headers(body: unknown): Record<string, string> {
		const headers: Record<string, string> = {};
		if (body !== undefined) {
			headers["Content-Type"] = "application/json";
		}
		if (this.token) {
			headers.Authorization = this.token;
		}
		return headers;
	}

	private async send<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
		let response: Response;
		try {
			response = await this.fetcher(`${this.base}${path}`, {
				method,
				signal,
				headers: this.headers(body),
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
			throw toApiError(data, response.status);
		}
		return unwrap<T>(data);
	}

	private async request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
		try {
			return await this.send<T>(method, path, body, signal);
		} catch (error) {
			if (signal?.aborted) {
				throw error;
			}
			if (expiredToken(error) && this.villagerId) {
				await this.login(this.villagerId);
				return this.send<T>(method, path, body, signal);
			}
			if (error instanceof ApiError && error.status !== undefined && error.status >= 500 && method === "GET" && this.token) {
				await wait(this.retryMs);
				return this.send<T>(method, path, body, signal);
			}
			throw error;
		}
	}

	private async login(villagerId: string) {
		this.token = await this.send<string>("POST", "/api/v1/user/login", { ID: villagerId });
		this.villagerId = villagerId;
	}

	private queueTelemetry(item: Telemetry, keepalive = false) {
		const run = this.telemetryQueue.then(async () => {
			if (!keepalive) {
				return this.request<unknown>("POST", "/api/v1/telemetry", item);
			}
			const response = await this.fetcher(`${this.base}/api/v1/telemetry`, { method: "POST", keepalive: true, headers: this.headers(item), body: JSON.stringify(item) });
			if (!response.ok) {
				throw new ApiError("telemetry_failed", `Telemetry failed with status ${response.status}`, response.status);
			}
		});
		this.telemetryQueue = run.catch(() => undefined);
		return run;
	}

	async drainOutbox() {
		const id = this.villagerId;
		if (this.draining || !id || !this.token) {
			return;
		}
		this.draining = true;
		try {
			for (let item = readJson<Telemetry[]>(outboxKey(id), [])[0]; item && this.villagerId === id; item = readJson<Telemetry[]>(outboxKey(id), [])[0]) {
				try {
					await this.queueTelemetry(item, true);
				} catch {
					break;
				}
				const rest = readJson<Telemetry[]>(outboxKey(id), []).slice(1);
				if (rest.length) {
					writeJson(outboxKey(id), rest);
				} else {
					removeKey(outboxKey(id));
				}
			}
		} finally {
			this.draining = false;
		}
	}

	private settings(id: string, isNew = false) {
		return readJson<LocalSettings>(settingsKey(id), defaultSettings(isNew));
	}

	private async currentVillager(isNew = false): Promise<Villager> {
		const user = await this.request<User>("GET", "/api/v1/user/info");
		const settings = this.settings(user.ID, isNew);
		const consents: Consents = settings.onboarded
			? { personalization: user.Consent_Personalization ?? settings.consents.personalization, analytics: user.Consent_Analytics ?? settings.consents.analytics }
			: settings.consents;
		return {
			id: user.ID,
			isNew: settings.isNew,
			onboarded: settings.onboarded,
			preferences: { diets: user.Diets ?? [], allergens: user.Allergies ?? [], favoriteCategories: user.Categories ?? [] },
			consents,
			display: settings.display
		};
	}

	private async catalogFromFile(): Promise<Product[]> {
		const response = await this.fetcher(this.catalogFile!);
		if (!response.ok || !response.headers.get("Content-Type")?.includes("json")) {
			throw new ApiError("catalog_unavailable", "The store server has no catalog route yet, and the catalog file is missing. Run npm run mock:data.");
		}
		const file = (await response.json()) as { products: (Product & Record<string, unknown>)[] };
		return file.products.map(({ buyersRecent: _r, buyersTotal: _t, unitsRecent: _ur, unitsTotal: _ut, coBought: _c, ...product }) => product as Product);
	}

	async loadCatalog() {
		let products: Product[];
		try {
			const first = await this.request<ArticlePage>("GET", "/api/v1/articles?page=0");
			const rest = await Promise.all(Array.from({ length: Math.max(0, (first.page_total ?? 1) - 1) }, (_, i) => this.request<ArticlePage>("GET", `/api/v1/articles?page=${i + 1}`)));
			const seen = new Set<string>();
			products = [first, ...rest].flatMap((page) => page.info ?? []).filter((article) => !seen.has(article.ID) && seen.add(article.ID)).map(toProduct);
		} catch (error) {
			if (!routeMissing(error) || !this.catalogFile) {
				throw error;
			}
			products = await this.catalogFromFile();
		}
		this.prices = new Map(products.map((product) => [product.id, product.price]));
		return products;
	}

	async signIn(villagerId: string) {
		this.homeLists = null;
		await this.login(normalizeId(villagerId));
		const villager = await this.currentVillager();
		void this.drainOutbox();
		return villager;
	}

	async createVillager() {
		this.homeLists = null;
		this.token = await this.send<string>("POST", "/api/v1/user/register");
		const villager = await this.currentVillager(true);
		this.villagerId = villager.id;
		return villager;
	}

	async saveProfile(villager: Villager) {
		this.homeLists = null;
		const { id, isNew, onboarded, consents, display, preferences } = villager;
		writeJson(settingsKey(id), { isNew, onboarded, consents, display });
		await this.request<void>("PUT", "/api/v1/user/info", {
			Diets: preferences.diets,
			Allergies: preferences.allergens,
			Categories: preferences.favoriteCategories,
			Consent_Personalization: consents.personalization,
			Consent_Analytics: consents.analytics
		});
		return villager;
	}

	private loadHomeLists(limit: number) {
		const now = Date.now();
		if (!this.homeLists || this.homeLists.limit !== limit || now - this.homeLists.at > HOME_LISTS_MS) {
			const lists = this.request<Record<string, RawReco>>("GET", `/api/v1/recommendations?limit=${limit}`);
			const entry = { limit, at: now, lists };
			lists.catch(() => {
				if (this.homeLists === entry) {
					this.homeLists = null;
				}
			});
			this.homeLists = entry;
		}
		return this.homeLists.lists;
	}

	async recommend(_villagerId: string, query: RecoQuery, signal: AbortSignal): Promise<RecoResponse> {
		if (query.endpoint === "similar") {
			const params = new URLSearchParams({ limit: String(query.limit) });
			const article = await this.request<{ Similar?: RawReco }>("GET", `/api/v1/article/${encodeURIComponent(query.productId ?? "")}?${params}`, undefined, signal);
			const response = toReco(article?.Similar, query.context ? "replace" : "similar");
			return { ...response, items: response.items.filter((item) => item.product_id !== query.productId).slice(0, query.limit) };
		}
		const { key, feature } = HOME_KEYS[query.endpoint];
		const lists = await abortable(this.loadHomeLists(query.limit), signal);
		const response = toReco(lists?.[key], feature);
		return { ...response, items: response.items.slice(0, query.limit) };
	}

	async rerank(): Promise<RerankResponse> {
		throw new ApiError("not_available", "Search results are already ordered by the articles route");
	}

	private async knownPrices() {
		if (!this.prices.size) {
			await this.loadCatalog();
		}
		return this.prices;
	}

	async checkout(_villagerId: string, lines: CartLine[]): Promise<Order> {
		this.homeLists = null;
		const prices = await this.knownPrices();
		const articles: Record<string, number> = {};
		for (const line of lines) {
			articles[line.productId] = (articles[line.productId] ?? 0) + line.quantity;
		}
		let result: string | UserOrder | null;
		try {
			result = await this.request<string | UserOrder | null>("POST", "/api/v1/checkout", { Articles: articles });
		} catch (error) {
			if (routeMissing(error)) {
				throw new ApiError("checkout_unavailable", "Ordering online is not open yet. Your cart is kept, please try again later.", 404);
			}
			throw error;
		}
		if (typeof result === "string" && /^https?:\/\//.test(result)) {
			this.redirect(result);
			return new Promise<Order>(() => undefined);
		}
		if (result && typeof result === "object") {
			return toOrder(result, prices);
		}
		const orderLines = lines.map((line) => ({ productId: line.productId, quantity: line.quantity, unitPrice: prices.get(line.productId) ?? 0 }));
		return {
			id: typeof result === "string" ? result : `O-${Date.now().toString(36).toUpperCase()}`,
			date: new Date().toISOString(),
			lines: orderLines,
			total: orderLines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0)
		};
	}

	async getMyData(): Promise<MyData> {
		const [villager, data, prices] = await Promise.all([this.currentVillager(), this.request<UserData>("GET", "/api/v1/user/data"), this.knownPrices()]);
		const wrapped = "User" in data && data.User ? data : null;
		const user = wrapped ? wrapped.User : (data as User);
		const ids = [...(user.Orders ?? [])].sort().reverse().slice(0, RECENT_ORDERS);
		const settled = await Promise.allSettled(ids.map((id) => this.request<UserOrder>("GET", `/api/v1/order/${encodeURIComponent(id)}`)));
		const orders = settled.flatMap((result) => (result.status === "fulfilled" && result.value?.ID && result.value.Date ? [result.value] : []));
		const sent = wrapped?.Sent_To_Recommendation?.Events;
		const stored = fromTelemetry(user.ID, user.Telemetry);
		const batches: SentBatch[] = Array.isArray(sent)
			? sent.map((log): SentBatch => ({ batch: log.Batch, result: log.Result, at: log.At }))
			: stored.length ? [{ batch: { batch_id: "stored", sent_at: "", simulated: false, channel: "reco", events: stored }, result: "accepted", at: "" }] : [];
		return {
			villager,
			orders: orders.map((order) => toOrder(order, prices)).sort((a, b) => b.date.localeCompare(a.date)),
			orderCount: user.Orders?.length ?? orders.length,
			batches
		};
	}

	async sendEvents(batch: EventBatch) {
		if (batch.channel !== "reco" || !this.token) {
			return;
		}
		const items = batch.events.map(toTelemetry).filter((item): item is Telemetry => item !== null);
		let firstError: unknown = null;
		let failed = 0;
		for (const item of items) {
			try {
				await this.queueTelemetry(item);
			} catch (error) {
				failed++;
				firstError ??= error;
			}
		}
		if (items.length && failed === items.length) {
			throw firstError;
		}
	}

	sendOnExit(batch: EventBatch) {
		if (!this.token || !this.villagerId) {
			return false;
		}
		if (batch.channel !== "reco") {
			return true;
		}
		const items = batch.events.map(toTelemetry).filter((item): item is Telemetry => item !== null);
		if (items.length) {
			writeJson(outboxKey(this.villagerId), [...readJson<Telemetry[]>(outboxKey(this.villagerId), []), ...items]);
			void this.drainOutbox();
		}
		return true;
	}

	async erase(villagerId: string) {
		await this.request<void>("DELETE", "/api/v1/user");
		removeKey(settingsKey(villagerId));
		removeKey(outboxKey(villagerId));
		this.token = null;
		this.villagerId = null;
	}
}

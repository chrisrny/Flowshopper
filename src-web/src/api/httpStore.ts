import { readJson, removeKey, writeJson } from "~/lib/storage";
import type { Allergen, CartLine, Category, Consents, Diet, Display, EventBatch, Feature, Order, Product, RecoEndpoint, RecoItem, RecoQuery, RecoResponse, RecoStatus, RerankResponse, SentBatch, Villager } from "~/types";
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

export type User = {
	ID: string;
	Diets: Diet[];
	Allergies: Allergen[];
	Categories: Category[];
	Orders: string[];
	Consent_Personalization?: boolean;
	Consent_Analytics?: boolean;
};

export type UserOrder = { ID: string; UID?: string; Date: string; Articles: Record<string, number> };

export type EventLog = { Batch: EventBatch; Result: "accepted" | "failed"; At: string };

export type UserData = {
	User: User;
	Sent_To_Recommendation?: { Events?: EventLog[] } & Record<string, unknown>;
};

export const RECENT_ORDERS = 10;

export const HOME_LISTS_MS = 30000;

type RawItem = string | { product_id?: string; ID?: string; score?: number; reason?: string; Reason?: string };

type RawReco = (Omit<Partial<RecoResponse>, "items"> & { items?: RawItem[] }) | RawItem[] | null | undefined;

export const HOME_KEYS: Record<Exclude<RecoEndpoint, "similar">, { key: string; feature: Feature }> = {
	"popular": { key: "Popular", feature: "popular" },
	"usual": { key: "Usual", feature: "usual" },
	"buy-it-again": { key: "Buy_Again", feature: "buy_it_again" },
	"for-you": { key: "For_You", feature: "for_you" }
};

let localRequests = 0;

export function toReco(raw: RawReco, feature: Feature): RecoResponse {
	const list: RawItem[] = Array.isArray(raw) ? raw : raw?.items ?? [];
	const items: RecoItem[] = list
		.map((item, index): RecoItem | null => {
			const productId = typeof item === "string" ? item : item.product_id ?? item.ID;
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

const defaultSettings = (isNew: boolean): LocalSettings => ({
	isNew,
	onboarded: false,
	consents: { personalization: false, analytics: false },
	display: { textSize: "normal", fewerSuggestions: false }
});

const BASIS: Record<string, string> = { g: "per kg", ml: "per L", piece: "per piece" };

const list = (value: string[] | string | null | undefined) => (Array.isArray(value) ? value : (value ?? "").split("|").map((v) => v.trim()).filter(Boolean));

const unwrap = <T>(body: unknown): T => (body && typeof body === "object" && "data" in body ? (body as { data: T }).data : (body as T));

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

export class HttpStore implements StoreApi {
	readonly mode = "http" as const;
	private base: string;
	private fetcher: typeof fetch;
	private redirect: (url: string) => void;
	private token: string | null = null;
	private prices = new Map<string, number>();
	private homeLists: { limit: number; at: number; lists: Promise<Record<string, RawReco>> } | null = null;

	constructor(base: string, fetcher: typeof fetch = (...args) => fetch(...args), redirect = (url: string) => window.location.assign(url)) {
		this.base = `${base}/api/v1`;
		this.fetcher = fetcher;
		this.redirect = redirect;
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

	private async request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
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
			throw new ApiError(data?.error ?? "http_error", data?.message ?? `Request failed with status ${response.status}`, response.status);
		}
		return unwrap<T>(data);
	}

	private settings(id: string, isNew = false) {
		return readJson<LocalSettings>(settingsKey(id), defaultSettings(isNew));
	}

	private async currentVillager(isNew = false): Promise<Villager> {
		const user = await this.request<User>("GET", "/user/info");
		const settings = this.settings(user.ID, isNew);
		const consents: Consents = {
			personalization: user.Consent_Personalization ?? settings.consents.personalization,
			analytics: user.Consent_Analytics ?? settings.consents.analytics
		};
		return {
			id: user.ID,
			isNew: settings.isNew,
			onboarded: settings.onboarded,
			preferences: { diets: user.Diets ?? [], allergens: user.Allergies ?? [], favoriteCategories: user.Categories ?? [] },
			consents,
			display: settings.display
		};
	}

	async loadCatalog() {
		const first = await this.request<ArticlePage>("GET", "/articles?page=0");
		const rest = await Promise.all(Array.from({ length: Math.max(0, (first.page_total ?? 1) - 1) }, (_, i) => this.request<ArticlePage>("GET", `/articles?page=${i + 1}`)));
		const seen = new Set<string>();
		const products = [first, ...rest].flatMap((page) => page.info ?? []).filter((article) => !seen.has(article.ID) && seen.add(article.ID)).map(toProduct);
		this.prices = new Map(products.map((product) => [product.id, product.price]));
		return products;
	}

	async signIn(villagerId: string) {
		this.homeLists = null;
		this.token = await this.request<string>("POST", "/user/login", { ID: villagerId.trim().toUpperCase() });
		return this.currentVillager();
	}

	async createVillager() {
		this.homeLists = null;
		this.token = await this.request<string>("POST", "/user/register");
		return this.currentVillager(true);
	}

	async saveProfile(villager: Villager) {
		this.homeLists = null;
		const { id, isNew, onboarded, consents, display, preferences } = villager;
		writeJson(settingsKey(id), { isNew, onboarded, consents, display });
		await this.request<void>("PUT", "/user/info", {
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
			const lists = this.request<Record<string, RawReco>>("GET", `/recommendations?limit=${limit}`);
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
			const article = await this.request<{ Similar?: RawReco }>("GET", `/article/${encodeURIComponent(query.productId ?? "")}?${params}`, undefined, signal);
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
		const result = await this.request<string | UserOrder | null>("POST", "/checkout", { Articles: articles });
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
		const [villager, data, prices] = await Promise.all([this.currentVillager(), this.request<UserData>("GET", "/user/data"), this.knownPrices()]);
		const ids = [...(data.User?.Orders ?? [])].sort().reverse().slice(0, RECENT_ORDERS);
		const orders = await Promise.all(ids.map((id) => this.request<UserOrder>("GET", `/order/${encodeURIComponent(id)}`)));
		const sent = data.Sent_To_Recommendation?.Events;
		return {
			villager,
			orders: orders.map((order) => toOrder(order, prices)).sort((a, b) => b.date.localeCompare(a.date)),
			orderCount: data.User?.Orders?.length ?? orders.length,
			batches: Array.isArray(sent) ? sent.map((log): SentBatch => ({ batch: log.Batch, result: log.Result, at: log.At })) : []
		};
	}

	sendEvents(batch: EventBatch) {
		return this.request<void>("POST", "/events", batch);
	}

	sendOnExit(batch: EventBatch) {
		if (!this.token) {
			return false;
		}
		this.fetcher(`${this.base}/events`, { method: "POST", keepalive: true, headers: this.headers(batch), body: JSON.stringify(batch) }).catch(() => undefined);
		return true;
	}

	async erase(villagerId: string) {
		await this.request<void>("DELETE", "/user");
		removeKey(settingsKey(villagerId));
		this.token = null;
	}
}

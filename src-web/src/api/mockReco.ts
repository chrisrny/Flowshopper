import type { Consents, Feature, Preferences, Product, RecoItem, RecoQuery, RecoResponse, RecoStatus, RerankResponse } from "~/types";
import { baseName, isEdible } from "~/lib/product";

export type HistoryEntry = [productId: string, orders: number, inRecent: number, firstDay: number, lastDay: number, quantity: number];

export type History = {
	orders: number;
	recentOrders: number;
	lastOrderDay: number;
	referenceDay: number;
	products: HistoryEntry[];
};

export type MockProduct = Product & {
	buyersRecent: number;
	buyersTotal: number;
	coBought: string[];
};

export type RecoContext = {
	products: Map<string, MockProduct>;
	history: History | null;
	preferences: Preferences;
	consents: Consents;
	villagerId?: string;
};

const MODEL = "mock-web-0.1.0";

let counter = 0;
export const requestId = () => `r-mock-${Date.now().toString(36)}-${(counter++).toString(36)}`;

export function fitsVillager(product: Product, preferences: Preferences) {
	if (product.allergens.some((a) => (preferences.allergens as string[]).includes(a))) {
		return false;
	}
	if (!isEdible(product)) {
		return true;
	}
	return preferences.diets.every((diet) => {
		if (diet === "vegetarian") {
			return product.labels.includes("vegetarian") || product.labels.includes("vegan");
		}
		return product.labels.includes(diet);
	});
}

function respond(feature: Feature, status: RecoStatus, items: RecoItem[], villagerId?: string): RecoResponse {
	return { request_id: requestId(), feature, villager_id: villagerId, status, items, model_version: MODEL };
}

function available(ctx: RecoContext, exclude: Set<string> = new Set()) {
	return [...ctx.products.values()].filter((p) => p.stock > 0 && !exclude.has(p.id) && fitsVillager(p, ctx.preferences));
}

function byPopularity(a: MockProduct, b: MockProduct) {
	return b.buyersRecent - a.buyersRecent || b.buyersTotal - a.buyersTotal || a.id.localeCompare(b.id);
}

function popularReason(p: MockProduct) {
	if (p.buyersRecent > 0) {
		return `Bought by ${p.buyersRecent} villagers this month`;
	}
	return `Bought by ${p.buyersTotal} villagers this year`;
}

function popularItems(ctx: RecoContext, limit: number) {
	const list = available(ctx).sort(byPopularity).slice(0, limit);
	const top = list[0]?.buyersRecent || 1;
	return list.map((p) => ({ product_id: p.id, score: round(p.buyersRecent / top), reason: popularReason(p) }));
}

function coldStartItems(ctx: RecoContext, limit: number): RecoItem[] {
	const favorites = ctx.preferences.favoriteCategories as string[];
	if (!favorites.length) {
		return popularItems(ctx, limit).map((item) => ({ ...item, reason: "Popular on the island" }));
	}
	const picks: MockProduct[] = [];
	const pools = favorites.map((category) => available(ctx).filter((p) => p.subcategory === category).sort(byPopularity));
	for (let i = 0; picks.length < limit && pools.some((pool) => pool.length > i); i++) {
		for (const pool of pools) {
			if (pool[i] && picks.length < limit) {
				picks.push(pool[i]);
			}
		}
	}
	return picks.map((p, i) => ({ product_id: p.id, score: round(1 - i / (limit * 2)), reason: `Popular in your favorite category: ${p.subcategory}` }));
}

const round = (n: number) => Math.round(n * 100) / 100;

function hasHistory(ctx: RecoContext): ctx is RecoContext & { history: History } {
	return !!ctx.history && ctx.history.orders > 0;
}

export function formatInterval(days: number) {
	if (days <= 1.5) {
		return "every day";
	}
	if (days < 10) {
		return Math.round(days) === 7 ? "every week" : `every ${Math.round(days)} days`;
	}
	const weeks = Math.round(days / 7);
	return weeks === 1 ? "every week" : `every ${weeks} weeks`;
}

function usual(ctx: RecoContext, limit: number): RecoResponse {
	if (!hasHistory(ctx)) {
		return respond("usual", "empty_not_enough_history", [], ctx.villagerId);
	}
	const h = ctx.history;
	const items = h.products
		.filter(([id, orders]) => orders >= 2 && ctx.products.get(id) && ctx.products.get(id)!.stock > 0 && fitsVillager(ctx.products.get(id)!, ctx.preferences))
		.sort((a, b) => b[2] - a[2] || b[1] - a[1])
		.slice(0, limit)
		.map(([id, orders, recent]) => ({
			product_id: id,
			score: round(recent ? recent / h.recentOrders : orders / h.orders),
			reason: recent ? `In ${recent} of your last ${h.recentOrders} orders` : `In ${orders} of your ${h.orders} orders`
		}));
	return respond("usual", items.length ? "ok" : "empty_not_enough_history", items, ctx.villagerId);
}

function buyItAgain(ctx: RecoContext, limit: number): RecoResponse {
	if (!hasHistory(ctx) || ctx.history.orders < 3) {
		return respond("buy_it_again", "empty_not_enough_history", [], ctx.villagerId);
	}
	const h = ctx.history;
	const scored = h.products
		.filter(([id, orders]) => orders >= 3 && ctx.products.get(id) && ctx.products.get(id)!.stock > 0 && fitsVillager(ctx.products.get(id)!, ctx.preferences))
		.map(([id, orders, , first, last]) => {
			const interval = (last - first) / (orders - 1);
			const since = h.referenceDay - last;
			const due = interval > 0 ? since / interval : 0;
			const regularity = orders / h.orders;
			const score = round(Math.min(1, due) * 0.6 + Math.min(1, regularity) * 0.4);
			return { id, interval, since, due, score };
		})
		.filter((c) => c.interval >= 1 && c.interval <= 60 && c.due >= 0.7 && c.due <= 3 && c.score >= 0.5)
		.sort((a, b) => b.score - a.score)
		.slice(0, limit);
	if (!scored.length) {
		return respond("buy_it_again", "empty_low_confidence", [], ctx.villagerId);
	}
	return respond("buy_it_again", "ok", scored.map((c) => ({
		product_id: c.id,
		score: c.score,
		reason: `You usually buy it ${formatInterval(c.interval)}, last time was ${c.since === 1 ? "1 day" : `${c.since} days`} ago`
	})), ctx.villagerId);
}

const tokens = (text: string) => new Set(text.toLowerCase().split(/[^a-z]+/).filter((t) => t.length > 2));

function overlap(a: Set<string>, b: Set<string>) {
	let common = 0;
	for (const t of a) {
		if (b.has(t)) {
			common++;
		}
	}
	return common / (a.size + b.size - common || 1);
}

const scoreRank: Record<string, number> = { A: 5, B: 4, C: 3, D: 2, E: 1 };

function similar(ctx: RecoContext, productId: string, limit: number, context?: RecoQuery["context"]): RecoResponse {
	const feature: Feature = context ? "replace" : "similar";
	const source = ctx.products.get(productId);
	if (!source) {
		return respond(feature, "empty_low_confidence", [], ctx.villagerId);
	}
	const sourceBase = baseName(source);
	const sourceName = tokens(sourceBase);
	const sourceText = tokens(source.description);
	const candidates = available(ctx, new Set([source.id]))
		.filter((p) => p.subcategory === source.subcategory)
		.filter((p) => !(baseName(p) === sourceBase && p.brand === source.brand))
		.map((p) => {
			const name = overlap(sourceName, tokens(baseName(p)));
			const text = overlap(sourceText, tokens(p.description));
			const sameBasis = p.unitPriceBasis === source.unitPriceBasis;
			const price = sameBasis ? 1 - Math.min(1, Math.abs(p.unitPrice - source.unitPrice) / Math.max(p.unitPrice, source.unitPrice)) : 0;
			const labels = overlap(new Set(source.labels), new Set(p.labels));
			const score = round(name * 0.45 + text * 0.25 + price * 0.2 + labels * 0.1);
			return { p, name, sameBasis, score };
		})
		.filter((c) => c.score >= (context ? 0.02 : 0.12))
		.sort((a, b) => b.score - a.score)
		.slice(0, limit);
	if (!candidates.length) {
		return respond(feature, "empty_low_confidence", [], ctx.villagerId);
	}
	const avoided = source.allergens.filter((a) => (ctx.preferences.allergens as string[]).includes(a));
	return respond(feature, "ok", candidates.map(({ p, name, sameBasis, score }) => {
		const parts: string[] = [];
		parts.push(name >= 0.3 ? "Same kind of product" : `Also in ${p.subcategory}`);
		if (context === "allergen" && avoided.length) {
			parts.push(`without ${avoided.join(" or ")}`);
		}
		if (context === "out_of_stock") {
			parts.push("in stock");
		}
		if (sameBasis && p.unitPrice < source.unitPrice * 0.95) {
			parts.push(`cheaper: ${Math.round(p.unitPrice)} bells ${p.unitPriceBasis} instead of ${Math.round(source.unitPrice)}`);
		}
		if (p.nutriscore && source.nutriscore && scoreRank[p.nutriscore] > scoreRank[source.nutriscore]) {
			parts.push(`Nutri-Score ${p.nutriscore}`);
		}
		return { product_id: p.id, score, reason: parts.join(", ") };
	}), ctx.villagerId);
}

function forYou(ctx: RecoContext, limit: number): RecoResponse {
	if (!hasHistory(ctx)) {
		return respond("for_you", "fallback_popular", coldStartItems(ctx, limit), ctx.villagerId);
	}
	const bought = new Set(ctx.history.products.map(([id]) => id));
	const anchors = ctx.history.products.slice(0, 12).map(([id]) => ctx.products.get(id)).filter((p): p is MockProduct => !!p);
	const found = new Map<string, { score: number; anchor: MockProduct }>();
	anchors.forEach((anchor, rank) => {
		anchor.coBought.forEach((id, position) => {
			const product = ctx.products.get(id);
			if (!product || bought.has(id) || product.stock <= 0 || !fitsVillager(product, ctx.preferences)) {
				return;
			}
			const weight = (1 - rank / anchors.length) * (1 - position / 10);
			const previous = found.get(id);
			found.set(id, { score: (previous?.score ?? 0) + weight, anchor: previous?.anchor ?? anchor });
		});
	});
	const ranked = [...found.entries()].sort((a, b) => b[1].score - a[1].score).slice(0, limit);
	if (!ranked.length) {
		return respond("for_you", "empty_low_confidence", [], ctx.villagerId);
	}
	const top = ranked[0][1].score;
	return respond("for_you", "ok", ranked.map(([id, { score, anchor }]) => ({
		product_id: id,
		score: round(score / top),
		reason: `Villagers who buy your usual ${shortName(anchor)} also buy this`
	})), ctx.villagerId);
}

export function shortName(product: Product) {
	return baseName(product).toLowerCase();
}

export function recommend(ctx: RecoContext, query: RecoQuery): RecoResponse {
	const personal = query.endpoint === "usual" || query.endpoint === "buy-it-again" || query.endpoint === "for-you";
	if (personal && !ctx.consents.personalization) {
		const feature: Feature = query.endpoint === "usual" ? "usual" : query.endpoint === "for-you" ? "for_you" : "buy_it_again";
		return respond(feature, "fallback_popular", popularItems(ctx, query.limit), ctx.villagerId);
	}
	switch (query.endpoint) {
		case "popular":
			return respond("popular", "ok", popularItems(ctx, query.limit), ctx.villagerId);
		case "usual":
			return usual(ctx, query.limit);
		case "buy-it-again":
			return buyItAgain(ctx, query.limit);
		case "similar":
			return similar(ctx, query.productId ?? "", query.limit, query.context);
		case "for-you":
			return forYou(ctx, query.limit);
	}
}

export function rerank(ctx: RecoContext, productIds: string[]): RerankResponse {
	if (!hasHistory(ctx) || !ctx.consents.personalization) {
		return { request_id: requestId(), feature: "search", villager_id: ctx.villagerId, status: "fallback_popular", product_ids: [...productIds] };
	}
	const weight = new Map(ctx.history.products.map(([id, orders]) => [id, orders]));
	const ordered = productIds
		.map((id, index) => ({ id, index, w: weight.get(id) ?? 0 }))
		.sort((a, b) => b.w - a.w || a.index - b.index)
		.map((x) => x.id);
	return { request_id: requestId(), feature: "search", villager_id: ctx.villagerId, status: "ok", product_ids: ordered };
}

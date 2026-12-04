import { useEffect, useId, useRef, type ReactNode } from "react";
import { Link } from "react-router";
import { useDismissed, useRecommendations, type RecoState } from "~/hooks/recommendations";
import { baseName, formatBells } from "~/lib/product";
import { useAnnounce } from "~/state/announcer";
import { useCart } from "~/state/cart";
import { useTrack } from "~/state/events";
import { useSession } from "~/state/session";
import { useStore } from "~/state/store";
import type { Product, RecoQuery, RecoResponse, Source } from "~/types";
import { ProductTile } from "~/components/AisleIcon";
import { NutriScore, QuickAdd, StockLine } from "~/components/ProductParts";

export type Shown = { product: Product; reason: string; rank: number; badge?: string };

export function sourceFor(response: RecoResponse, personalization: boolean): Source {
	if (response.status === "fallback_popular") {
		return personalization ? "cold_start" : "popular";
	}
	return response.feature;
}

type ListOptions = {
	query: RecoQuery | null;
	exclude?: string[];
	show?: number;
	onShown?: (productIds: string[]) => void;
};

export type SuggestionList = {
	state: RecoState;
	response: RecoResponse | null;
	shown: Shown[];
	source: Source;
	headingId: string;
	dismiss: (product: Product) => void;
	open: (product: Product, rank: number) => void;
};

export function useSuggestionList({ query, exclude = [], show, onShown }: ListOptions): SuggestionList {
	const state = useRecommendations(query);
	const { products } = useStore();
	const { villager } = useSession();
	const { dismissed, dismiss: hide } = useDismissed();
	const track = useTrack();
	const announce = useAnnounce();
	const headingId = useId();
	const reported = useRef<string | null>(null);

	const response = state.phase === "ready" ? state.response : null;
	const shown: Shown[] = response
		? response.items
			.filter((item) => !dismissed.has(item.product_id) && !exclude.includes(item.product_id))
			.map((item) => ({ product: products.get(item.product_id), reason: item.reason }))
			.filter((item): item is { product: Product; reason: string } => !!item.product)
			.slice(0, show ?? Infinity)
			.map((item, index) => ({ ...item, rank: index + 1 }))
		: [];
	const source = response ? sourceFor(response, villager?.consents.personalization ?? false) : "none";
	const shownKey = shown.map((s) => s.product.id).join(",");
	const settled = state.phase === "ready" || state.phase === "unavailable";

	useEffect(() => {
		if (settled) {
			onShown?.(shownKey ? shownKey.split(",") : []);
		}
	}, [settled, shownKey, onShown]);

	useEffect(() => {
		if (!response || !shownKey || reported.current === response.request_id) {
			return;
		}
		reported.current = response.request_id;
		track("reco_shown", { feature: source, request_id: response.request_id, product_ids: shownKey.split(",") });
	}, [response, shownKey, source, track]);

	const dismiss = (product: Product) => {
		hide(product.id);
		if (response) {
			track("reco_dismissed", { feature: source, request_id: response.request_id, product_id: product.id });
		}
		announce(`${baseName(product)} hidden. It will not be suggested again.`);
		requestAnimationFrame(() => (document.getElementById(headingId) ?? document.querySelector<HTMLElement>("main h1"))?.focus());
	};

	const open = (product: Product, rank: number) => {
		if (response) {
			track("reco_clicked", { feature: source, request_id: response.request_id, product_id: product.id, rank });
		}
	};

	return { state, response, shown, source, headingId, dismiss, open };
}

export function ProductMini({ item, list, dismissable }: { item: Shown; list: SuggestionList; dismissable: boolean }) {
	const { product, reason, rank, badge } = item;
	return (
		<li className="mini">
			<ProductTile aisle={product.subcategory} size={60} className="mini-tile">
				{badge && <span className="tile-badge">{badge}</span>}
				<QuickAdd product={product} source={list.source} requestId={list.response?.request_id ?? null} />
			</ProductTile>
			<h3 className="mini-name">
				<Link to={`/product/${product.id}`} state={{ source: list.source, requestId: list.response?.request_id }} onClick={() => list.open(product, rank)}>
					{product.name}
				</Link>
			</h3>
			<p className="mini-price"><span className="price-main">{formatBells(product.price)}</span> <span className="price-unit">({Math.round(product.unitPrice).toLocaleString("en-US")} {product.unitPriceBasis.replace("per ", "/ ")})</span></p>
			<div className="mini-meta">
				<NutriScore value={product.nutriscore} compact />
				<StockLine product={product} compact />
			</div>
			{reason && <p className="reason"><span className="visually-hidden">Why: </span>{reason}</p>}
			{dismissable && (
				<button type="button" className="link-button mini-dismiss" onClick={() => list.dismiss(product)}>
					Not for me <span className="visually-hidden">{product.name}</span>
				</button>
			)}
		</li>
	);
}

type RowProps = ListOptions & {
	title: string;
	description?: ReactNode;
	fallbackTitle?: string;
	fallbackDescription?: ReactNode;
	addAllLabel?: string;
	dismissable?: boolean;
	ranked?: boolean;
	className?: string;
};

export function Suggestions({ title, description, fallbackTitle, fallbackDescription, addAllLabel, dismissable = true, ranked = false, className = "", ...options }: RowProps) {
	const list = useSuggestionList(options);
	const cart = useCart();
	const { state, response, headingId } = list;

	if (state.phase === "idle" || state.phase === "unavailable") {
		return null;
	}

	if (state.phase === "loading") {
		return (
			<section className={`panel suggestions ${className}`} aria-labelledby={headingId} aria-busy="true">
				<h2 id={headingId}>{title}</h2>
				<ul className="mini-row" aria-hidden="true">
					{[0, 1, 2].map((n) => <li key={n} className="mini mini-skeleton"><div className="tile mini-tile" /><span /><span /></li>)}
				</ul>
				<p className="visually-hidden">Looking for suggestions…</p>
			</section>
		);
	}

	if (!list.shown.length || !response) {
		return null;
	}

	const seen = new Set<string>();
	const shown = ranked
		? list.shown.map((item) => {
			if (seen.has(item.product.subcategory)) {
				return item;
			}
			seen.add(item.product.subcategory);
			return { ...item, badge: `Most popular in ${item.product.subcategory}` };
		})
		: list.shown;
	const fallback = response.status === "fallback_popular";
	const addable = shown.filter((s) => s.product.stock > cart.quantityOf(s.product.id));
	const intro = fallback && fallbackDescription ? fallbackDescription : description;

	return (
		<section className={`panel suggestions ${className}`} aria-labelledby={headingId}>
			<div className="section-head">
				<h2 id={headingId} tabIndex={-1}>{fallback && fallbackTitle ? fallbackTitle : title}</h2>
				{intro && <p className="section-description">{intro}</p>}
				{addAllLabel && addable.length > 1 && (
					<button
						type="button"
						className="button button-buy"
						onClick={() => cart.add(addable.map((s) => ({ productId: s.product.id, source: list.source, requestId: response.request_id })))}
					>
						{addAllLabel} ({addable.length})
					</button>
				)}
			</div>
			<ul className="mini-row">
				{shown.map((item) => <ProductMini key={item.product.id} item={item} list={list} dismissable={dismissable} />)}
			</ul>
		</section>
	);
}

export function SuggestionCard({ title, addAllLabel, emptyNote, footer, ...options }: ListOptions & { title: string; addAllLabel: string; emptyNote?: ReactNode; footer?: ReactNode }) {
	const list = useSuggestionList(options);
	const cart = useCart();
	const { state, response, headingId, shown } = list;

	if (state.phase === "idle" || state.phase === "unavailable" || (state.phase === "ready" && !shown.length && !emptyNote)) {
		return null;
	}

	const addable = shown.filter((s) => s.product.stock > cart.quantityOf(s.product.id));

	return (
		<section className="home-card" aria-labelledby={headingId} aria-busy={state.phase === "loading"}>
			<h2 id={headingId} tabIndex={-1}>{title}</h2>
			{state.phase === "loading" ? (
				<p className="muted">Looking for suggestions…</p>
			) : !shown.length ? (
				<p>{emptyNote}</p>
			) : (
				<>
					<ul className="card-list">
						{shown.map(({ product, reason, rank }) => (
							<li key={product.id} className="card-list-item">
								<ProductTile aisle={product.subcategory} size={28} className="card-list-tile" />
								<div className="card-list-text">
									<Link to={`/product/${product.id}`} state={{ source: list.source, requestId: response?.request_id }} onClick={() => list.open(product, rank)}>
										{baseName(product)}
									</Link>
									{reason && <span className="card-list-reason">{reason}</span>}
								</div>
								<QuickAdd product={product} source={list.source} requestId={response?.request_id ?? null} small />
							</li>
						))}
					</ul>
					{addable.length > 1 && (
						<button
							type="button"
							className="button button-buy button-block-center"
							onClick={() => cart.add(addable.map((s) => ({ productId: s.product.id, source: list.source, requestId: response!.request_id })))}
						>
							{addAllLabel} ({addable.length})
						</button>
					)}
				</>
			)}
			{footer}
		</section>
	);
}

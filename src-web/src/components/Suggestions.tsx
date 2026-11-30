import { useEffect, useId, useRef, type ReactNode } from "react";
import { Link } from "react-router";
import { useDismissed, useRecommendations } from "~/hooks/recommendations";
import { baseName } from "~/lib/product";
import { useAnnounce } from "~/state/announcer";
import { useCart } from "~/state/cart";
import { useTrack } from "~/state/events";
import { useSession } from "~/state/session";
import { useStore } from "~/state/store";
import type { Product, RecoQuery, RecoResponse, Source } from "~/types";
import { AddToCart, AllergenLine, NutriScore, Price } from "./ProductParts";

type Props = {
	query: RecoQuery | null;
	title: string;
	description?: ReactNode;
	fallbackTitle?: string;
	fallbackDescription?: ReactNode;
	addAllLabel?: string;
	exclude?: string[];
	show?: number;
	onShown?: (productIds: string[]) => void;
	className?: string;
};

type Shown = { product: Product; reason: string; rank: number };

export function sourceFor(response: RecoResponse, personalization: boolean): Source {
	if (response.status === "fallback_popular") {
		return personalization ? "cold_start" : "popular";
	}
	return response.feature;
}

export function Suggestions({ query, title, description, fallbackTitle, fallbackDescription, addAllLabel, exclude = [], show, onShown, className }: Props) {
	const state = useRecommendations(query);
	const { products } = useStore();
	const { villager } = useSession();
	const { dismissed, dismiss } = useDismissed();
	const track = useTrack();
	const announce = useAnnounce();
	const cart = useCart();
	const headingId = useId();
	const reported = useRef<string | null>(null);

	const response = state.phase === "ready" ? state.response : null;
	const shown: Shown[] = response
		? response.items
			.filter((item) => !dismissed.has(item.product_id) && !exclude.includes(item.product_id))
			.map((item, index) => ({ product: products.get(item.product_id), reason: item.reason, rank: index + 1 }))
			.filter((item): item is Shown => !!item.product)
			.slice(0, show ?? Infinity)
			.map((item, index) => ({ ...item, rank: index + 1 }))
		: [];
	const personalization = villager?.consents.personalization ?? false;
	const source = response ? sourceFor(response, personalization) : "none";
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

	if (state.phase === "idle" || state.phase === "unavailable") {
		return null;
	}

	if (state.phase === "loading") {
		return (
			<section className={`suggestions ${className ?? ""}`} aria-labelledby={headingId} aria-busy="true">
				<h2 id={headingId}>{title}</h2>
				<p className="muted">Looking for suggestions…</p>
			</section>
		);
	}

	if (!shown.length || !response) {
		return null;
	}

	const fallback = response.status === "fallback_popular";
	const addable = shown.filter((s) => s.product.stock > cart.quantityOf(s.product.id));

	return (
		<section className={`suggestions ${className ?? ""}`} aria-labelledby={headingId}>
			<div className="section-head">
				<h2 id={headingId} tabIndex={-1}>{fallback && fallbackTitle ? fallbackTitle : title}</h2>
				{(fallback && fallbackDescription) || description ? <p className="section-description">{fallback && fallbackDescription ? fallbackDescription : description}</p> : null}
				{addAllLabel && addable.length > 1 && (
					<button
						type="button"
						className="button"
						onClick={() => cart.add(addable.map((s) => ({ productId: s.product.id, source, requestId: response.request_id })))}
					>
						{addAllLabel} ({addable.length})
					</button>
				)}
			</div>
			<ul className="suggestion-list">
				{shown.map(({ product, reason, rank }) => (
					<li key={product.id} className="card suggestion">
						<h3 className="card-title">
							<Link
								to={`/product/${product.id}`}
								state={{ source, requestId: response.request_id }}
								onClick={() => track("reco_clicked", { feature: source, request_id: response.request_id, product_id: product.id, rank })}
							>
								{product.name}
							</Link>
						</h3>
						<p className="reason"><span className="reason-label">Why: </span>{reason}</p>
						<Price product={product} />
						<NutriScore value={product.nutriscore} />
						<AllergenLine product={product} />
						<div className="card-actions">
							<AddToCart product={product} source={source} requestId={response.request_id} compact />
							<button
								type="button"
								className="button button-quiet"
								onClick={() => {
									dismiss(product.id);
									track("reco_dismissed", { feature: source, request_id: response.request_id, product_id: product.id });
									announce(`${baseName(product)} hidden. It will not be suggested again.`);
									requestAnimationFrame(() => (document.getElementById(headingId) ?? document.querySelector<HTMLElement>("main h1"))?.focus());
								}}
							>
								Not for me<span className="visually-hidden">: {product.name}</span>
							</button>
						</div>
					</li>
				))}
			</ul>
		</section>
	);
}

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { PageTitle } from "~/components/Layout";
import { ProductCard } from "~/components/ProductCard";
import { config } from "~/config";
import { rerankSafely } from "~/lib/reco";
import { searchProducts, sortProducts, type SortKey } from "~/lib/search";
import { useAnnounce } from "~/state/announcer";
import { useTrack } from "~/state/events";
import { useVillager } from "~/state/session";
import { useStore } from "~/state/store";
import { CATEGORIES } from "~/types";

const PAGE = 24;
const RERANK_MAX = 60;

const SORTS: { value: SortKey; label: string }[] = [
	{ value: "best", label: "Best match for me" },
	{ value: "price", label: "Price, lowest first" },
	{ value: "unit_price", label: "Price per kg, L or piece, lowest first" },
	{ value: "name", label: "Name, A to Z" }
];

export function SearchPage() {
	const [params, setParams] = useSearchParams();
	const { list, store } = useStore();
	const villager = useVillager();
	const track = useTrack();
	const announce = useAnnounce();
	const id = useId();

	const q = params.get("q") ?? "";
	const aisle = params.get("aisle") ?? "";
	const sort = (params.get("sort") as SortKey) || "best";
	const hideAllergens = params.get("allergens") !== "show";
	const declared = villager.preferences.allergens as string[];

	const [draft, setDraft] = useState({ q, aisle, sort, hideAllergens });
	const [order, setOrder] = useState<{ key: string; ids: string[]; requestId: string | null } | null>(null);
	const [visible, setVisible] = useState(PAGE);
	const tracked = useRef<string | null>(null);

	useEffect(() => {
		setDraft({ q, aisle, sort, hideAllergens });
		setVisible(PAGE);
	}, [q, aisle, sort, hideAllergens]);

	const matches = useMemo(() => {
		const found = searchProducts(list, q, aisle);
		const filtered = hideAllergens && declared.length ? found.filter((p) => !p.allergens.some((a) => declared.includes(a))) : found;
		return sortProducts(filtered, sort);
	}, [list, q, aisle, sort, hideAllergens, declared]);

	const searchKey = `${q}|${aisle}|${sort}|${hideAllergens}|${matches.length}`;
	const active = q !== "" || aisle !== "";

	useEffect(() => {
		if (!store || sort !== "best" || !active || !villager.consents.personalization || matches.length < 2) {
			setOrder(null);
			return;
		}
		let current = true;
		const head = matches.slice(0, RERANK_MAX).map((p) => p.id);
		rerankSafely(store, villager.id, head, config.rerankTimeoutMs).then((result) => {
			if (current) {
				setOrder({ key: searchKey, ids: result.productIds, requestId: result.requestId });
			}
		});
		return () => {
			current = false;
		};
	}, [store, searchKey, active, villager.id, villager.consents.personalization]);

	const results = useMemo(() => {
		if (!order || order.key !== searchKey) {
			return sort === "best" ? [...matches.filter((p) => p.stock > 0), ...matches.filter((p) => p.stock <= 0)] : matches;
		}
		const byId = new Map(matches.map((p) => [p.id, p]));
		const head = order.ids.map((pid) => byId.get(pid)).filter((p) => !!p);
		const ordered = [...head, ...matches.slice(order.ids.length)];
		return [...ordered.filter((p) => p.stock > 0), ...ordered.filter((p) => p.stock <= 0)];
	}, [matches, order, searchKey, sort]);

	useEffect(() => {
		if (!active) {
			return;
		}
		const key = `${q}|${aisle}`;
		if (tracked.current !== key) {
			tracked.current = key;
			if (q) {
				track("search", { query: q, result_product_ids: matches.slice(0, 20).map((p) => p.id) });
			}
			announce(`${matches.length} ${matches.length === 1 ? "product" : "products"} found.`);
		}
	}, [active, q, aisle, matches, track, announce]);

	const submit = (event: FormEvent) => {
		event.preventDefault();
		const next = new URLSearchParams();
		if (draft.q.trim()) {
			next.set("q", draft.q.trim());
		}
		if (draft.aisle) {
			next.set("aisle", draft.aisle);
		}
		if (draft.sort !== "best") {
			next.set("sort", draft.sort);
		}
		if (!draft.hideAllergens) {
			next.set("allergens", "show");
		}
		tracked.current = null;
		setParams(next);
	};

	const requestId = order?.key === searchKey ? order.requestId : null;
	const title = q ? `Results for “${q}”` : aisle ? aisle : "Search the store";

	return (
		<div className="stack-large">
			<PageTitle title={q ? `Search: ${q}` : "Search"}>{title}</PageTitle>
			<form role="search" className="card search-form" onSubmit={submit}>
				<div className="field field-grow">
					<label htmlFor={`${id}-q`}>What are you looking for?</label>
					<input id={`${id}-q`} type="search" className="input input-large" value={draft.q} onChange={(e) => setDraft({ ...draft, q: e.target.value })} />
				</div>
				<div className="field">
					<label htmlFor={`${id}-aisle`}>Aisle</label>
					<select id={`${id}-aisle`} className="input" value={draft.aisle} onChange={(e) => setDraft({ ...draft, aisle: e.target.value })}>
						<option value="">All aisles</option>
						{CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
					</select>
				</div>
				<div className="field">
					<label htmlFor={`${id}-sort`}>Sort by</label>
					<select id={`${id}-sort`} className="input" value={draft.sort} onChange={(e) => setDraft({ ...draft, sort: e.target.value as SortKey })}>
						{SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
					</select>
				</div>
				{declared.length > 0 && (
					<div className="choice choice-wide">
						<input id={`${id}-hide`} type="checkbox" checked={draft.hideAllergens} onChange={(e) => setDraft({ ...draft, hideAllergens: e.target.checked })} />
						<label htmlFor={`${id}-hide`}>Hide products with my allergens</label>
					</div>
				)}
				<div className="search-submit">
					<button type="submit" className="button button-primary button-large">Search</button>
				</div>
			</form>
			{active ? (
				<section aria-labelledby={`${id}-results`} className="stack">
					<h2 id={`${id}-results`}>{results.length} {results.length === 1 ? "product" : "products"}</h2>
					{results.length === 0 && <p>Nothing matches. Try another word, or choose “All aisles”.</p>}
					<ul className="product-grid">
						{results.slice(0, visible).map((product) => (
							<li key={product.id}>
								<ProductCard
									product={product}
									source={requestId ? "search" : "none"}
									requestId={requestId}
									headingLevel="h3"
								/>
							</li>
						))}
					</ul>
					{results.length > visible && (
						<div>
							<button type="button" className="button button-large" onClick={() => setVisible(visible + PAGE)}>
								Show {Math.min(PAGE, results.length - visible)} more
							</button>
						</div>
					)}
				</section>
			) : (
				<section className="stack" aria-labelledby={`${id}-aisles`}>
					<h2 id={`${id}-aisles`}>Browse an aisle</h2>
					<ul className="aisle-list">
						{CATEGORIES.map((c) => (
							<li key={c}>
								<Link className="button button-block" to={`/search?${new URLSearchParams({ aisle: c })}`}>{c}</Link>
							</li>
						))}
					</ul>
				</section>
			)}
		</div>
	);
}

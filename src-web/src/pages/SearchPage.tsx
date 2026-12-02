import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { PageTitle } from "~/components/Layout";
import { ProductCard } from "~/components/ProductCard";
import { config } from "~/config";
import { labelName, listWords } from "~/lib/product";
import { rerankSafely } from "~/lib/reco";
import { searchProducts, sortProducts, type SortKey } from "~/lib/search";
import { useAnnounce } from "~/state/announcer";
import { useTrack } from "~/state/events";
import { useVillager } from "~/state/session";
import { useStore } from "~/state/store";
import type { Product } from "~/types";

const PAGE = 24;
const RERANK_MAX = 60;
const DIET_LABELS = ["vegetarian", "vegan", "gluten_free", "lactose_free", "organic"];
const SCORES = ["A", "B", "C", "D", "E"];

const SORTS: { value: SortKey; label: string }[] = [
	{ value: "best", label: "Best match for me" },
	{ value: "price", label: "Price, lowest first" },
	{ value: "unit_price", label: "Price per kg, L or piece" },
	{ value: "name", label: "Name, A to Z" }
];

const list = (value: string | null) => (value ? value.split(",").filter(Boolean) : []);

export function SearchPage() {
	const [params, setParams] = useSearchParams();
	const { list: catalog, store } = useStore();
	const villager = useVillager();
	const track = useTrack();
	const announce = useAnnounce();
	const id = useId();

	const q = params.get("q") ?? "";
	const aisle = params.get("aisle") ?? "";
	const sort = (params.get("sort") as SortKey) || "best";
	const hideAllergens = params.get("allergens") !== "show";
	const diets = list(params.get("diet"));
	const scores = list(params.get("ns"));
	const inStock = params.get("stock") === "1";
	const min = Number(params.get("min") ?? "") || 0;
	const max = Number(params.get("max") ?? "") || 0;
	const declared = villager.preferences.allergens as string[];

	const [priceDraft, setPriceDraft] = useState({ min: params.get("min") ?? "", max: params.get("max") ?? "" });
	const [order, setOrder] = useState<{ key: string; ids: string[]; requestId: string | null } | null>(null);
	const [visible, setVisible] = useState(PAGE);
	const [filtersOpen, setFiltersOpen] = useState(false);
	const tracked = useRef<string | null>(null);

	const update = (changes: Record<string, string | null>) => {
		const next = new URLSearchParams(params);
		for (const [key, value] of Object.entries(changes)) {
			if (value === null || value === "") {
				next.delete(key);
			} else {
				next.set(key, value);
			}
		}
		setParams(next, { replace: true });
	};

	const toggleIn = (key: string, values: string[], value: string) => update({ [key]: (values.includes(value) ? values.filter((v) => v !== value) : [...values, value]).join(",") });

	useEffect(() => {
		setVisible(PAGE);
		setPriceDraft({ min: params.get("min") ?? "", max: params.get("max") ?? "" });
	}, [params]);

	const found = useMemo(() => searchProducts(catalog, q), [catalog, q]);
	const allergenHidden = useMemo(() => (hideAllergens && declared.length ? found.filter((p) => p.allergens.some((a) => declared.includes(a))).length : 0), [found, hideAllergens, declared]);

	const matches = useMemo(() => {
		const keep = (p: Product) =>
			(!aisle || p.subcategory === aisle)
			&& (!hideAllergens || !p.allergens.some((a) => declared.includes(a)))
			&& diets.every((d) => p.labels.includes(d) || (d === "vegetarian" && p.labels.includes("vegan")))
			&& (!scores.length || (p.nutriscore !== null && scores.includes(p.nutriscore)))
			&& (!inStock || p.stock > 0)
			&& (!min || p.price >= min)
			&& (!max || p.price <= max);
		return sortProducts(found.filter(keep), sort);
	}, [found, aisle, hideAllergens, declared, diets.join(), scores.join(), inStock, min, max, sort]);

	const aisleCounts = useMemo(() => {
		const counts = new Map<string, number>();
		for (const p of found) {
			counts.set(p.subcategory, (counts.get(p.subcategory) ?? 0) + 1);
		}
		return [...counts.entries()].sort((a, b) => b[1] - a[1]);
	}, [found]);

	const searchKey = `${params.toString()}|${matches.length}`;
	const active = q !== "" || aisle !== "";

	useEffect(() => {
		if (!store || sort !== "best" || !active || !villager.consents.personalization || matches.length < 2) {
			setOrder(null);
			return;
		}
		let current = true;
		rerankSafely(store, villager.id, matches.slice(0, RERANK_MAX).map((p) => p.id), config.rerankTimeoutMs).then((result) => {
			if (current) {
				setOrder({ key: searchKey, ids: result.productIds, requestId: result.requestId });
			}
		});
		return () => {
			current = false;
		};
	}, [store, searchKey, active, villager.id, villager.consents.personalization]);

	const reordered = !!order && order.key === searchKey && !!order.requestId;
	const results = useMemo(() => {
		let ordered = matches;
		if (order && order.key === searchKey) {
			const byId = new Map(matches.map((p) => [p.id, p]));
			ordered = [...order.ids.map((pid) => byId.get(pid)).filter((p): p is Product => !!p), ...matches.slice(order.ids.length)];
		}
		return sort === "best" ? [...ordered.filter((p) => p.stock > 0), ...ordered.filter((p) => p.stock <= 0)] : ordered;
	}, [matches, order, searchKey, sort]);

	useEffect(() => {
		const key = searchKey;
		if (active && tracked.current !== key) {
			const first = tracked.current === null || !tracked.current.startsWith(`${q}|`);
			tracked.current = key;
			if (q && first) {
				track("search", { query: q, result_product_ids: matches.slice(0, 20).map((p) => p.id) });
			}
			announce(`${matches.length} ${matches.length === 1 ? "product" : "products"} found.`);
		}
	}, [active, q, searchKey, matches, track, announce]);

	const applyPrice = (event: FormEvent) => {
		event.preventDefault();
		update({ min: priceDraft.min.trim(), max: priceDraft.max.trim() });
	};

	const filterCount = diets.length + scores.length + (inStock ? 1 : 0) + (min ? 1 : 0) + (max ? 1 : 0) + (aisle ? 1 : 0) + (!hideAllergens && declared.length ? 1 : 0);
	const title = q ? `Results for “${q}”` : aisle ? aisle : "All aisles";

	const filters = (
		<div className="filters">
			{declared.length > 0 && (
				<div className="filter-allergens">
					<div className="choice-plain">
						<input id={`${id}-hide`} type="checkbox" checked={hideAllergens} onChange={(e) => update({ allergens: e.target.checked ? null : "show" })} />
						<label htmlFor={`${id}-hide`}>Hide products with my allergens</label>
					</div>
					<p className="help">{capitalize(listWords(declared))}.{hideAllergens && allergenHidden > 0 ? ` ${allergenHidden} ${allergenHidden === 1 ? "product" : "products"} hidden.` : ""}</p>
				</div>
			)}
			<fieldset className="filter-group">
				<legend>Aisle</legend>
				<div className="choice-plain">
					<input id={`${id}-aisle-all`} type="radio" name={`${id}-aisle`} checked={!aisle} onChange={() => update({ aisle: null })} />
					<label htmlFor={`${id}-aisle-all`}>All aisles <span className="muted">({found.length})</span></label>
				</div>
				{aisleCounts.map(([name, count]) => (
					<div className="choice-plain" key={name}>
						<input id={`${id}-aisle-${name}`} type="radio" name={`${id}-aisle`} checked={aisle === name} onChange={() => update({ aisle: name })} />
						<label htmlFor={`${id}-aisle-${name}`}>{name} <span className="muted">({count})</span></label>
					</div>
				))}
			</fieldset>
			<fieldset className="filter-group">
				<legend>Diet and labels</legend>
				{DIET_LABELS.map((label) => (
					<div className="choice-plain" key={label}>
						<input id={`${id}-diet-${label}`} type="checkbox" checked={diets.includes(label)} onChange={() => toggleIn("diet", diets, label)} />
						<label htmlFor={`${id}-diet-${label}`}>{labelName(label)}</label>
					</div>
				))}
			</fieldset>
			<fieldset className="filter-group">
				<legend>Nutri-Score</legend>
				<div className="score-buttons">
					{SCORES.map((score) => (
						<button key={score} type="button" className={`score-button score-${score.toLowerCase()}`} aria-pressed={scores.includes(score)} aria-label={`Nutri-Score ${score}`} onClick={() => toggleIn("ns", scores, score)}>
							{score}
						</button>
					))}
				</div>
			</fieldset>
			<form className="filter-group" onSubmit={applyPrice}>
				<fieldset className="fieldset-plain">
					<legend>Price in bells</legend>
					<div className="price-range">
						<label htmlFor={`${id}-min`} className="visually-hidden">Minimum price in bells</label>
						<input id={`${id}-min`} className="input input-small" inputMode="numeric" placeholder="Min" value={priceDraft.min} onChange={(e) => setPriceDraft({ ...priceDraft, min: e.target.value })} />
						<span aria-hidden="true">–</span>
						<label htmlFor={`${id}-max`} className="visually-hidden">Maximum price in bells</label>
						<input id={`${id}-max`} className="input input-small" inputMode="numeric" placeholder="Max" value={priceDraft.max} onChange={(e) => setPriceDraft({ ...priceDraft, max: e.target.value })} />
						<button type="submit" className="button">Go</button>
					</div>
				</fieldset>
			</form>
			<div className="filter-group">
				<div className="choice-plain">
					<input id={`${id}-stock`} type="checkbox" checked={inStock} onChange={(e) => update({ stock: e.target.checked ? "1" : null })} />
					<label htmlFor={`${id}-stock`}>In stock only</label>
				</div>
			</div>
			{filterCount > 0 && (
				<button type="button" className="link-button" onClick={() => update({ aisle: null, diet: null, ns: null, stock: null, min: null, max: null, allergens: null })}>Clear all filters</button>
			)}
		</div>
	);

	return (
		<div className="search-page">
			<div className="results-bar">
				<PageTitle title={q ? `Search: ${q}` : "Search"} className="results-title">{title}</PageTitle>
				<p className="results-count" aria-live="off">{results.length} {results.length === 1 ? "result" : "results"}</p>
				<div className="results-sort">
					<label htmlFor={`${id}-sort`}>Sort by</label>
					<select id={`${id}-sort`} className="input" value={sort} onChange={(e) => update({ sort: e.target.value === "best" ? null : e.target.value })}>
						{SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
					</select>
				</div>
			</div>
			<div className="search-layout">
				<button type="button" className="button filters-toggle" aria-expanded={filtersOpen} aria-controls={`${id}-filters`} onClick={() => setFiltersOpen(!filtersOpen)}>
					Filters{filterCount > 0 ? ` (${filterCount})` : ""}
				</button>
				<aside id={`${id}-filters`} className={`filters-side${filtersOpen ? " is-open" : ""}`} aria-label="Filters">{filters}</aside>
				<section aria-labelledby={`${id}-results`} className="results">
					<h2 id={`${id}-results`} className="visually-hidden">{results.length} {results.length === 1 ? "product" : "products"}</h2>
					{results.length === 0 && <p className="panel">Nothing matches. Try another word, or remove a filter.</p>}
					<ul className="product-grid">
						{results.slice(0, visible).map((product) => (
							<li key={product.id}>
								<ProductCard product={product} source={reordered ? "search" : "none"} requestId={reordered ? order!.requestId : null} headingLevel="h3" />
							</li>
						))}
					</ul>
					{results.length > visible && (
						<div className="show-more">
							<button type="button" className="button button-large" onClick={() => setVisible(visible + PAGE)}>
								Show {Math.min(PAGE, results.length - visible)} more
							</button>
						</div>
					)}
				</section>
			</div>
		</div>
	);
}

function capitalize(value: string) {
	return value.charAt(0).toUpperCase() + value.slice(1);
}

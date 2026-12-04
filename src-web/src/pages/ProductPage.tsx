import { useEffect, useRef } from "react";
import { Link, useLocation, useParams } from "react-router";
import { ProductTile } from "~/components/AisleIcon";
import { PageTitle } from "~/components/Layout";
import { AddToCart, AllergenLine, CompareToggle, Labels, NutriScore, Price, QuantityControl, StockLine } from "~/components/ProductParts";
import { Suggestions } from "~/components/Suggestions";
import { useSuggestionLimit } from "~/hooks/recommendations";
import { allergenNote, listWords } from "~/lib/product";
import { useCart } from "~/state/cart";
import { useTrack } from "~/state/events";
import { useVillager } from "~/state/session";
import { useStore } from "~/state/store";
import type { Nutrition, Product, Source } from "~/types";
import { NotFoundPage } from "~/pages/NotFoundPage";

const ROWS: { key: keyof Nutrition; label: string; unit: string }[] = [
	{ key: "energyKcal", label: "Energy", unit: "kcal" },
	{ key: "fat", label: "Fat", unit: "g" },
	{ key: "saturatedFat", label: "of which saturates", unit: "g" },
	{ key: "sugars", label: "Sugars", unit: "g" },
	{ key: "salt", label: "Salt", unit: "g" },
	{ key: "protein", label: "Protein", unit: "g" },
	{ key: "fiber", label: "Fiber", unit: "g" }
];

function NutritionTable({ product }: { product: Product }) {
	const rows = ROWS.filter((row) => product.nutrition[row.key] !== null);
	if (!rows.length) {
		return null;
	}
	const per = product.unit === "ml" ? "100 ml" : "100 g";
	return (
		<table className="data-table">
			<caption>Nutrition values per {per}</caption>
			<thead>
				<tr>
					<th scope="col">Nutrient</th>
					<th scope="col">Per {per}</th>
				</tr>
			</thead>
			<tbody>
				{rows.map((row) => (
					<tr key={row.key}>
						<th scope="row">{row.label}</th>
						<td>{product.nutrition[row.key]} {row.unit}</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}

export function ProductPage() {
	const { id = "" } = useParams();
	const location = useLocation();
	const { products, status } = useStore();
	const villager = useVillager();
	const cart = useCart();
	const track = useTrack();
	const limit = useSuggestionLimit();
	const viewed = useRef<string | null>(null);
	const product = products.get(id);
	const state = (location.state ?? {}) as { source?: Source; requestId?: string | null };
	const source = state.source ?? "none";

	useEffect(() => {
		if (product && viewed.current !== product.id) {
			viewed.current = product.id;
			track("product_view", { product_id: product.id, source, ...(state.requestId ? { request_id: state.requestId } : {}) });
		}
	}, [product, source, state.requestId, track]);

	if (!product) {
		return status === "ready" ? <NotFoundPage what="This product is not in the catalog." /> : <p>Loading…</p>;
	}

	const note = allergenNote(product, villager.preferences.allergens);
	const outOfStock = product.stock <= 0;
	const context = outOfStock ? "out_of_stock" : note.kind === "contains_declared" ? "allergen" : undefined;
	const inCart = cart.quantityOf(product.id);

	return (
		<div className="stack-large product-page">
			<nav aria-label="Breadcrumb" className="breadcrumb">
				<ol>
					<li><Link to="/">Home</Link></li>
					<li><Link to={`/search?${new URLSearchParams({ aisle: product.subcategory })}`}>{product.subcategory}</Link></li>
					<li aria-current="page">{product.name}</li>
				</ol>
			</nav>
			<div className="product-layout">
				<div className="product-media">
					<ProductTile aisle={product.subcategory} size={120} className="product-hero-tile">
						{product.nutriscore && <span className="tile-badge tile-badge-light"><NutriScore value={product.nutriscore} compact /></span>}
					</ProductTile>
				</div>
				<div className="product-info">
					<p className="muted product-brand">{product.brand}</p>
					<PageTitle title={product.name} className="product-title">{product.name}</PageTitle>
					<div className="card-badges">
						<Labels product={product} />
					</div>
					<AllergenLine product={product} />
				</div>
				<aside className="buy-box" aria-label="Buy">
					<Price product={product} large />
					<StockLine product={product} showInStock />
					{inCart > 0 ? (
						<div className="buy-box-row">
							<span className="in-cart">In your cart:</span>
							<QuantityControl product={product} quantity={inCart} onChange={(value) => cart.setQuantity(product.id, value)} />
						</div>
					) : (
						<AddToCart product={product} source={source} requestId={state.requestId ?? null} />
					)}
					<CompareToggle product={product} />
					<p className="help">Payments run in test mode: no real money is taken.</p>
				</aside>
				<div className="product-details">
					<p className="description">{product.description}</p>
					<NutritionTable product={product} />
				</div>
			</div>
			{context ? (
				<Suggestions
					key={`${product.id}-${context}`}
					query={{ endpoint: "similar", villagerId: villager.id, productId: product.id, context, limit }}
					title="Replace with…"
					description={context === "out_of_stock"
						? "This product is out of stock. These products are close to it."
						: `This product contains ${listWords(note.declared)}, which you asked to avoid. These products are close to it.`}
					className="suggestions-highlight"
					dismissable
				/>
			) : (
				<Suggestions
					key={product.id}
					query={{ endpoint: "similar", villagerId: villager.id, productId: product.id, limit }}
					title="You might also like"
				/>
			)}
		</div>
	);
}

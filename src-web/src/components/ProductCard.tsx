import { Link } from "react-router";
import { formatBells } from "~/lib/product";
import type { Product, Source } from "~/types";
import { ProductTile } from "~/components/AisleIcon";
import { AddToCart, AllergenLine, CompareToggle, Labels, NutriScore, StockLine } from "~/components/ProductParts";

type Props = {
	product: Product;
	source?: Source;
	requestId?: string | null;
	headingLevel?: "h2" | "h3";
	tag?: string;
	onOpen?: () => void;
};

export function ProductCard({ product, source = "none", requestId = null, headingLevel = "h2", tag, onOpen }: Props) {
	const Heading = headingLevel;
	return (
		<article className="product-card">
			<ProductTile aisle={product.subcategory} size={64} className="product-card-tile">
				{tag && <span className="tile-badge tile-badge-dark">{tag}</span>}
			</ProductTile>
			<Heading className="product-card-name">
				<Link to={`/product/${product.id}`} state={{ source, requestId }} onClick={onOpen}>{product.name}</Link>
			</Heading>
			<p className="mini-price"><span className="price-main">{formatBells(product.price)}</span> <span className="price-unit">({Math.round(product.unitPrice).toLocaleString("en-US")} {product.unitPriceBasis.replace("per ", "/ ")})</span></p>
			<div className="mini-meta">
				<NutriScore value={product.nutriscore} compact />
				<Labels product={product} />
			</div>
			<AllergenLine product={product} />
			<StockLine product={product} showInStock />
			<div className="product-card-actions">
				<AddToCart product={product} source={source} requestId={requestId} compact />
				<CompareToggle product={product} />
			</div>
		</article>
	);
}

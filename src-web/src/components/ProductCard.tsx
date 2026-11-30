import { Link } from "react-router";
import type { Product, Source } from "~/types";
import { AddToCart, AllergenLine, CompareToggle, Labels, NutriScore, Price, StockLine } from "./ProductParts";

type Props = {
	product: Product;
	source?: Source;
	requestId?: string | null;
	headingLevel?: "h2" | "h3";
	onOpen?: () => void;
};

export function ProductCard({ product, source = "none", requestId = null, headingLevel = "h2", onOpen }: Props) {
	const Heading = headingLevel;
	return (
		<article className="card product-card">
			<Heading className="card-title">
				<Link to={`/product/${product.id}`} state={{ source, requestId }} onClick={onOpen}>{product.name}</Link>
			</Heading>
			<p className="card-meta">{product.subcategory}</p>
			<Price product={product} />
			<div className="card-badges">
				<NutriScore value={product.nutriscore} />
				<Labels product={product} />
			</div>
			<AllergenLine product={product} />
			<StockLine product={product} />
			<div className="card-actions">
				<AddToCart product={product} source={source} requestId={requestId} />
				<CompareToggle product={product} />
			</div>
		</article>
	);
}

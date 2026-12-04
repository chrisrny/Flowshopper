import { useId } from "react";
import { Link } from "react-router";
import { ProductTile } from "~/components/AisleIcon";
import { PageTitle } from "~/components/Layout";
import { AllergenLine, QuantityControl } from "~/components/ProductParts";
import { Suggestions } from "~/components/Suggestions";
import { useSuggestionLimit } from "~/hooks/recommendations";
import { formatBells, formatSize } from "~/lib/product";
import { useCart } from "~/state/cart";
import { useVillager } from "~/state/session";
import { useStore } from "~/state/store";

export function CartPage() {
	const cart = useCart();
	const { products } = useStore();
	const villager = useVillager();
	const limit = useSuggestionLimit();
	const id = useId();
	const blocked = cart.lines.some((line) => (products.get(line.productId)?.stock ?? 0) < line.quantity);

	return (
		<div className="stack-large">
			<PageTitle title="Cart">Your cart</PageTitle>
			{cart.lines.length === 0 ? (
				<p className="lead">Your cart is empty. <Link to="/search">Search the store</Link> or add your usual products below.</p>
			) : (
				<section aria-labelledby={`${id}-lines`} className="cart-layout">
					<h2 id={`${id}-lines`} className="visually-hidden">Products in your cart</h2>
					<ul className="cart-list">
						{cart.lines.map((line) => {
							const product = products.get(line.productId);
							if (!product) {
								return null;
							}
							const short = product.stock < line.quantity;
							return (
								<li key={line.productId} className="cart-line">
									<ProductTile aisle={product.subcategory} size={36} className="cart-tile" />
									<div className="cart-line-main">
										<h3 className="card-title"><Link to={`/product/${product.id}`}>{product.name}</Link></h3>
										<p className="muted">{formatSize(product)} · {formatBells(product.price)} each</p>
										<AllergenLine product={product} />
										{short && (
											<p className="stock stock-out">
												<strong>{product.stock === 0 ? "Out of stock." : `Only ${product.stock} left.`}</strong>{" "}
												<Link to={`/product/${product.id}`}>See products to replace it</Link>
											</p>
										)}
									</div>
									<div className="cart-line-side">
										<QuantityControl product={product} quantity={line.quantity} onChange={(value) => cart.setQuantity(product.id, value)} />
										<p className="line-total">{formatBells(product.price * line.quantity)}</p>
										<button type="button" className="button button-quiet" onClick={() => cart.remove(product.id)}>
											Remove <span className="visually-hidden">{product.name}</span>
										</button>
									</div>
								</li>
							);
						})}
					</ul>
					<div className="cart-summary">
						<p className="cart-total">Total: <strong>{formatBells(cart.total)}</strong> for {cart.count} {cart.count === 1 ? "item" : "items"}</p>
						{blocked && <p className="error">Some products are no longer available in this quantity. Change them before paying.</p>}
						{blocked ? (
							<button type="button" className="button button-buy button-large" disabled>Go to payment</button>
						) : (
							<Link className="button button-buy button-large" to="/checkout">Go to payment</Link>
						)}
					</div>
				</section>
			)}
			{villager.consents.personalization && (
				<Suggestions
					query={{ endpoint: "usual", villagerId: villager.id, limit: Math.max(limit, 5) }}
					title="Your usual products"
					description="Add the products you buy most often, in one step."
					addAllLabel="Add my usual cart"
					dismissable={false}
					exclude={cart.lines.map((line) => line.productId)}
				/>
			)}
		</div>
	);
}

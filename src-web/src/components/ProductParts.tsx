import { useId } from "react";
import { allergenNote, baseName, formatBells, formatSize, formatUnitPrice, labelName } from "~/lib/product";
import { useCart, type CartAdd } from "~/state/cart";
import { useCompare } from "~/state/compare";
import { useSession } from "~/state/session";
import type { Product } from "~/types";

export function NutriScore({ value, compact = false }: { value: string | null; compact?: boolean }) {
	if (!value) {
		return null;
	}
	return (
		<span className={`nutriscore nutriscore-${value.toLowerCase()}${compact ? " nutriscore-compact" : ""}`}>
			<span>Nutri-Score</span> <strong>{value}</strong>
		</span>
	);
}

export function Price({ product, large = false }: { product: Product; large?: boolean }) {
	return (
		<p className={large ? "price price-large" : "price"}>
			<span className="price-main">{formatBells(product.price)}</span>
			<span className="price-unit">{formatSize(product)} · {formatUnitPrice(product)}</span>
		</p>
	);
}

export function AllergenLine({ product }: { product: Product }) {
	const { villager } = useSession();
	const note = allergenNote(product, villager?.preferences.allergens ?? []);
	return (
		<p className={`allergen allergen-${note.kind}`}>
			{note.kind === "contains_declared" && <strong>Warning: </strong>}
			{note.text}
		</p>
	);
}

export function Labels({ product }: { product: Product }) {
	if (!product.labels.length) {
		return null;
	}
	return (
		<ul className="labels" aria-label="Labels">
			{product.labels.map((label) => <li key={label}>{labelName(label)}</li>)}
		</ul>
	);
}

export function StockLine({ product, compact = false, showInStock = false }: { product: Product; compact?: boolean; showInStock?: boolean }) {
	const Tag = compact ? "span" : "p";
	if (product.stock <= 0) {
		return <Tag className="stock stock-out">Out of stock</Tag>;
	}
	if (product.stock <= 5) {
		return <Tag className="stock stock-low">Only {product.stock} left</Tag>;
	}
	return showInStock ? <Tag className="stock stock-in">In stock</Tag> : null;
}

export function QuickAdd({ product, source = "none", requestId = null, small = false }: { product: Product; source?: CartAdd["source"]; requestId?: string | null; small?: boolean }) {
	const cart = useCart();
	const inCart = cart.quantityOf(product.id);
	const full = product.stock <= 0 || inCart >= product.stock;
	return (
		<button
			type="button"
			className={`quick-add${small ? " quick-add-small" : ""}`}
			disabled={full}
			onClick={() => cart.add({ productId: product.id, source, requestId })}
		>
			<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true" focusable="false"><path d="M12 5v14M5 12h14" /></svg>
			<span className="visually-hidden">{full ? `${product.name}: no more in stock` : `Add ${product.name} to cart`}</span>
			{inCart > 0 && <span className="quick-add-count" aria-hidden="true">{inCart}</span>}
		</button>
	);
}

export function AddToCart({ product, source = "none", requestId = null, quantity = 1, compact = false }: Omit<CartAdd, "productId"> & { product: Product; compact?: boolean }) {
	const cart = useCart();
	const inCart = cart.quantityOf(product.id);
	if (product.stock <= 0) {
		return <button type="button" className="button" disabled>Out of stock<span className="visually-hidden">: {product.name}</span></button>;
	}
	const full = inCart >= product.stock;
	return (
		<div className={`add-to-cart${compact ? " add-to-cart-compact" : ""}`}>
			<button
				type="button"
				className="button button-buy"
				disabled={full}
				onClick={() => cart.add({ productId: product.id, quantity, source, requestId })}
			>
				{full ? "No more in stock" : "Add to cart"}
				<span className="visually-hidden">: {product.name}</span>
			</button>
			{inCart > 0 && !compact && <span className="in-cart">In your cart: {inCart}</span>}
		</div>
	);
}

export function CompareToggle({ product }: { product: Product }) {
	const compare = useCompare();
	const id = useId();
	const checked = compare.has(product.id);
	return (
		<div className="compare-toggle">
			<input
				id={id}
				type="checkbox"
				checked={checked}
				onChange={() => compare.toggle(product.id, baseName(product))}
			/>
			<label htmlFor={id}>Compare <span className="visually-hidden">{product.name}</span></label>
		</div>
	);
}

export function QuantityControl({ product, quantity, onChange }: { product: Product; quantity: number; onChange: (value: number) => void }) {
	const name = product.name;
	return (
		<div className="quantity" role="group" aria-label={`Quantity of ${name}`}>
			<button type="button" className="button button-square" onClick={() => onChange(quantity - 1)} aria-label={quantity === 1 ? `Remove ${name}` : `One less ${name}`}>
				<span aria-hidden="true">−</span>
			</button>
			<span className="quantity-value" aria-live="off">{quantity}</span>
			<button type="button" className="button button-square" onClick={() => onChange(quantity + 1)} disabled={quantity >= product.stock} aria-label={`One more ${name}`}>
				<span aria-hidden="true">+</span>
			</button>
		</div>
	);
}

import { useEffect, useRef } from "react";
import { Link } from "react-router";
import { PageTitle } from "~/components/Layout";
import { useCart } from "~/state/cart";
import { useStore } from "~/state/store";

export function PaymentSuccessPage() {
	const cart = useCart();
	const { refreshCatalog } = useStore();
	const done = useRef(false);

	useEffect(() => {
		if (done.current) {
			return;
		}
		done.current = true;
		cart.clear();
		void refreshCatalog();
	}, [cart, refreshCatalog]);

	return (
		<div className="narrow stack">
			<PageTitle title="Payment received">Thank you, your payment went through</PageTitle>
			<p className="lead">Your order is confirmed as soon as the payment service tells the store, usually within a few seconds.</p>
			<p>It will then appear on your <Link to="/my-data">orders and data</Link> page.</p>
			<p><Link to="/">Back to the home page</Link></p>
		</div>
	);
}

export function PaymentCancelPage() {
	const cart = useCart();
	return (
		<div className="narrow stack">
			<PageTitle title="Payment cancelled">Payment cancelled</PageTitle>
			<p className="lead">Nothing was charged. Your cart is kept{cart.count ? `, with ${cart.count} ${cart.count === 1 ? "item" : "items"}` : ""}.</p>
			<p><Link to="/cart">Back to my cart</Link></p>
		</div>
	);
}

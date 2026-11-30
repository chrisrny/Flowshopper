import { useState } from "react";
import { Link } from "react-router";
import { ApiError } from "~/api/store";
import { PageTitle } from "~/components/Layout";
import { formatBells } from "~/lib/product";
import { useAnnounce } from "~/state/announcer";
import { useCart } from "~/state/cart";
import { useVillager } from "~/state/session";
import { useStore } from "~/state/store";
import type { Order } from "~/types";

export function CheckoutPage() {
	const cart = useCart();
	const { store, products, refreshCatalog } = useStore();
	const villager = useVillager();
	const announce = useAnnounce();
	const [order, setOrder] = useState<Order | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	if (order) {
		return (
			<div className="narrow stack">
				<PageTitle title="Order confirmed">Thank you, your order is confirmed</PageTitle>
				<p className="lead">Order number <strong>{order.id}</strong>, {formatBells(order.total)}.</p>
				<p><Link to="/">Back to the home page</Link></p>
			</div>
		);
	}

	if (!cart.lines.length) {
		return (
			<div className="narrow stack">
				<PageTitle title="Payment">Payment</PageTitle>
				<p>Your cart is empty. <Link to="/">Back to the home page</Link></p>
			</div>
		);
	}

	const pay = async () => {
		if (!store) {
			return;
		}
		setBusy(true);
		setError(null);
		try {
			const confirmed = await store.checkout(villager.id, cart.lines);
			cart.clear();
			await refreshCatalog();
			setOrder(confirmed);
			announce("Your order is confirmed.");
		} catch (cause) {
			setError(cause instanceof ApiError ? cause.message : "The payment did not go through. Nothing was charged. Please try again.");
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="narrow stack">
			<PageTitle title="Payment">Payment</PageTitle>
			<table className="data-table">
				<caption>Your order</caption>
				<thead>
					<tr>
						<th scope="col">Product</th>
						<th scope="col">Quantity</th>
						<th scope="col">Price</th>
					</tr>
				</thead>
				<tbody>
					{cart.lines.map((line) => {
						const product = products.get(line.productId);
						return (
							<tr key={line.productId}>
								<th scope="row">{product?.name ?? line.productId}</th>
								<td>{line.quantity}</td>
								<td>{formatBells((product?.price ?? 0) * line.quantity)}</td>
							</tr>
						);
					})}
				</tbody>
				<tfoot>
					<tr>
						<th scope="row" colSpan={2}>Total</th>
						<td><strong>{formatBells(cart.total)}</strong></td>
					</tr>
				</tfoot>
			</table>
			<p className="notice">Test mode: no real money is taken. The order is only confirmed once the payment is accepted.</p>
			{error && <p className="error" role="alert">{error}</p>}
			<div className="card-actions">
				<button type="button" className="button button-primary button-large" onClick={pay} disabled={busy}>
					{busy ? "Paying…" : `Pay ${formatBells(cart.total)}`}
				</button>
				<Link to="/cart">Back to my cart</Link>
			</div>
		</div>
	);
}

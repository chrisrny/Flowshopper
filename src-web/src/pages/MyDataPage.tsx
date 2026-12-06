import { useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import type { MyData } from "~/api/store";
import { PageTitle } from "~/components/Layout";
import { dietName, formatBells, listWords } from "~/lib/product";
import { useEventControls } from "~/state/events";
import { useSession, useVillager } from "~/state/session";
import { useStore } from "~/state/store";
import type { StoreEvent } from "~/types";

const ACTIONS: Record<StoreEvent["type"], string> = {
	product_view: "Looked at a product",
	add_to_cart: "Added to the cart",
	remove_from_cart: "Removed from the cart",
	search: "Searched",
	reco_shown: "Was shown suggestions",
	reco_clicked: "Opened a suggestion",
	reco_dismissed: "Said “Not for me”",
	feature_used: "Used a part of the store"
};

const FEATURES: Record<string, string> = {
	popular: "Popular on the island",
	usual: "Your usual products",
	buy_it_again: "Don't forget…",
	similar: "You might also like",
	replace: "Replace with…",
	for_you: "Picked for you",
	cold_start: "To get you started",
	search: "Search"
};

const describe = (event: StoreEvent, productName?: string) => {
	const parts = [ACTIONS[event.type]];
	if (typeof event.payload.query === "string") {
		parts.push(`“${event.payload.query}”`);
	}
	if (productName) {
		parts.push(`: ${productName}`);
	}
	if (typeof event.payload.feature === "string" && FEATURES[event.payload.feature]) {
		parts.push(`(${FEATURES[event.payload.feature]})`);
	}
	return parts.join(" ").replace(" :", ":");
};

const orNone = (list: string[]) => (list.length ? listWords(list) : "None");

export function MyDataPage() {
	const villager = useVillager();
	const { store, products } = useStore();
	const { erase } = useSession();
	const events = useEventControls();
	const navigate = useNavigate();
	const [data, setData] = useState<MyData | null>(null);
	const [error, setError] = useState(false);
	const [confirming, setConfirming] = useState(false);
	const [erasing, setErasing] = useState(false);
	const confirmButton = useRef<HTMLButtonElement>(null);
	const id = useId();

	useEffect(() => {
		if (!store) {
			return;
		}
		events.flush().finally(() => store.getMyData(villager.id).then(setData, () => setError(true)));
	}, [store, villager, events]);

	useEffect(() => {
		if (confirming) {
			confirmButton.current?.focus();
		}
	}, [confirming]);

	const recorded = data
		? data.batches
			.flatMap((entry) => entry.batch.events.map((event) => ({ event, channel: entry.batch.channel })))
			.sort((a, b) => b.event.timestamp.localeCompare(a.event.timestamp))
			.slice(0, 30)
		: [];
	const timed = recorded.some(({ event }) => event.timestamp);

	const runErase = async () => {
		setErasing(true);
		events.discard();
		try {
			await erase();
			navigate("/", { replace: true, state: { notice: "Your data has been erased, here and on the recommendation service." } });
		} catch {
			setErasing(false);
			setError(true);
		}
	};

	return (
		<div className="narrow stack-large">
			<PageTitle title="My data">My data</PageTitle>
			<p className="lead">Everything the store keeps about you, and what it sends to the recommendation service.</p>
			{error && <p className="error" role="alert">Your data could not be loaded or erased. Please try again.</p>}
			<section className="card stack" aria-labelledby={`${id}-profile`}>
				<h2 id={`${id}-profile`}>What you told us</h2>
				<dl className="facts">
					<dt>Villager number</dt>
					<dd>{villager.id}</dd>
					<dt>Allergies to avoid</dt>
					<dd>{orNone(villager.preferences.allergens)}</dd>
					<dt>Diets</dt>
					<dd>{orNone(villager.preferences.diets.map(dietName))}</dd>
					<dt>Favorite aisles</dt>
					<dd>{orNone(villager.preferences.favoriteCategories)}</dd>
					<dt>Suggestions based on my orders</dt>
					<dd>{villager.consents.personalization ? "Yes" : "No"}</dd>
					<dt>Statistics on how I use the store</dt>
					<dd>{villager.consents.analytics ? "Yes" : "No"}</dd>
				</dl>
				<p><Link to="/profile">Change these choices</Link></p>
			</section>
			<section className="card stack" aria-labelledby={`${id}-orders`}>
				<h2 id={`${id}-orders`}>Your orders</h2>
				{!data ? <p className="muted">Loading…</p> : (
					<>
						{data.pastOrders === undefined
							? <p>Orders: <strong>{data.orderCount ?? data.orders.length}</strong>.{data.orders.length > 0 && ` The ${data.orders.length} most recent:`}</p>
							: <p>Orders from before the online store: <strong>{data.pastOrders}</strong>. Orders placed online: <strong>{data.orders.length}</strong>.</p>}
						{data.orders.length > 0 && (
							<ul>
								{data.orders.map((order) => (
									<li key={order.id}>
										{new Date(order.date).toLocaleDateString("en-GB")}: {order.lines.length} {order.lines.length === 1 ? "product" : "products"}, {formatBells(order.total)}
									</li>
								))}
							</ul>
						)}
					</>
				)}
			</section>
			<section className="card stack" aria-labelledby={`${id}-events`}>
				<h2 id={`${id}-events`}>What the store recorded</h2>
				<p>These are only recorded with your agreement, and only for the purpose you agreed to.</p>
				{data && recorded.length > 0 && !timed && <p className="muted">Newest first. The store does not keep the time of each action.</p>}
				{!data ? <p className="muted">Loading…</p> : recorded.length === 0 ? <p>Nothing recorded yet.</p> : (
					<table className="data-table">
						<caption>Last {recorded.length} recorded actions</caption>
						<thead>
							<tr>
								{timed && <th scope="col">When</th>}
								<th scope="col">What</th>
								<th scope="col">Used for</th>
							</tr>
						</thead>
						<tbody>
							{recorded.map(({ event, channel }) => (
								<tr key={event.event_id}>
									{timed && <td>{event.timestamp ? new Date(event.timestamp).toLocaleString("en-GB") : "Not recorded"}</td>}
									<td>{describe(event, typeof event.payload.product_id === "string" ? products.get(event.payload.product_id)?.name : undefined)}</td>
									<td>{channel === "reco" ? "Suggestions" : "Statistics"}</td>
								</tr>
							))}
						</tbody>
					</table>
				)}
			</section>
			<section className="card stack card-danger" aria-labelledby={`${id}-erase`}>
				<h2 id={`${id}-erase`}>Erase my data</h2>
				<p>This deletes your profile, your cart, your orders and what the store recorded, here and on the recommendation service. You will be signed out. This cannot be undone.</p>
				{!confirming ? (
					<div>
						<button type="button" className="button button-danger" onClick={() => setConfirming(true)}>Erase my data</button>
					</div>
				) : (
					<div className="stack" role="group" aria-labelledby={`${id}-confirm`}>
						<p id={`${id}-confirm`}><strong>Are you sure you want to erase all your data?</strong></p>
						<div className="card-actions">
							<button ref={confirmButton} type="button" className="button button-danger" onClick={runErase} disabled={erasing}>
								{erasing ? "Erasing…" : "Yes, erase everything"}
							</button>
							<button type="button" className="button" onClick={() => setConfirming(false)} disabled={erasing}>No, keep my data</button>
						</div>
					</div>
				)}
			</section>
		</div>
	);
}

import { useEffect, useRef, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { formatBells } from "~/lib/product";
import { useCart } from "~/state/cart";
import { useCompare } from "~/state/compare";
import { useSession } from "~/state/session";

export function Layout({ children }: { children: ReactNode }) {
	const { villager, signOut } = useSession();
	const { count, total } = useCart();
	const compare = useCompare();
	const location = useLocation();
	const main = useRef<HTMLElement>(null);
	const first = useRef(true);

	useEffect(() => {
		if (first.current) {
			first.current = false;
			return;
		}
		const heading = main.current?.querySelector<HTMLElement>("h1");
		(heading ?? main.current)?.focus();
	}, [location.pathname]);

	return (
		<>
			<a className="skip-link" href="#main">Skip to main content</a>
			<header className="site-header">
				<div className="site-header-inner">
					<Link to="/" className="brand">Flowshopper</Link>
					{villager && (
						<nav aria-label="Main">
							<ul className="nav-list">
								<li><NavLink to="/" end>Home</NavLink></li>
								<li><NavLink to="/search">Search</NavLink></li>
								<li>
									<NavLink to="/compare">
										{compare.ids.length > 0 ? `Compare (${compare.ids.length})` : "Compare"}
									</NavLink>
								</li>
								<li>
									<NavLink to="/cart" className="nav-cart">
										Cart <span className="nav-count">{count} {count === 1 ? "item" : "items"}, {formatBells(total)}</span>
									</NavLink>
								</li>
								<li><NavLink to="/profile">My profile</NavLink></li>
								<li><NavLink to="/my-data">My data</NavLink></li>
								<li><button type="button" className="link-button" onClick={signOut}>Sign out</button></li>
							</ul>
						</nav>
					)}
				</div>
			</header>
			<main id="main" ref={main} tabIndex={-1}>
				{children}
			</main>
			<footer className="site-footer">
				<p>Prices are in bells. Payments run in test mode: no real money is taken.</p>
				{villager && <p>Signed in as villager {villager.id}.</p>}
			</footer>
		</>
	);
}

export function PageTitle({ children, title }: { children: ReactNode; title: string }) {
	useEffect(() => {
		document.title = `${title} | Flowshopper`;
	}, [title]);
	return <h1 tabIndex={-1}>{children}</h1>;
}

import { useEffect, useRef, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { baseName, formatBells } from "~/lib/product";
import { useCart } from "~/state/cart";
import { COMPARE_MAX, useCompare } from "~/state/compare";
import { useSession } from "~/state/session";
import { useStore } from "~/state/store";
import { HeaderSearch } from "~/components/HeaderSearch";

const BAR_AISLES = ["Bakery", "Dairy & Eggs", "Fruits & Vegetables", "Meat & Fish", "Pantry", "Frozen", "Water & Soft Drinks", "Cleaning", "Baby", "Pet"];

export function LogoMark() {
	return (
		<span className="logo-mark" aria-hidden="true">
			<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" focusable="false">
				<path d="M3 15c2 0 2-1.5 4.5-1.5S10 15 12 15s2.5-1.5 4.5-1.5S19 15 21 15" />
				<path d="M3 19c2 0 2-1.5 4.5-1.5S10 19 12 19s2.5-1.5 4.5-1.5S19 19 21 19" />
				<path d="M12 11V4" />
				<path d="M12 6c2-2.5 5-2.5 7-1-2.5.5-4.5 1.5-7 4" />
				<path d="M12 6c-2-2.5-5-2.5-7-1 2.5.5 4.5 1.5 7 4" />
			</svg>
		</span>
	);
}

function CartIcon() {
	return (
		<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
			<path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6" />
			<circle cx="10" cy="20.5" r="1.2" />
			<circle cx="17" cy="20.5" r="1.2" />
		</svg>
	);
}

export function Layout({ children }: { children: ReactNode }) {
	const { villager, signOut } = useSession();
	const { count, total } = useCart();
	const { products } = useStore();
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

	const items = `${count} ${count === 1 ? "item" : "items"}, ${formatBells(total)}`;
	const showCartBar = !!villager && count > 0 && !["/cart", "/checkout"].includes(location.pathname);
	const showCompare = !!villager && compare.ids.length > 0 && (location.pathname === "/search" || location.pathname.startsWith("/product/"));
	const compareNames = compare.ids.map((pid) => products.get(pid)).filter((p) => !!p).map((p) => baseName(p!)).join(" · ");

	return (
		<>
			<a className="skip-link" href="#main">Skip to main content</a>
			<header className="site-header" id="top">
				<div className="header-row">
					<Link to="/" className="brand">
						<LogoMark />
						<span>Flowshopper</span>
					</Link>
					{villager && (
						<>
							<HeaderSearch />
							<nav aria-label="Account" className="account-nav">
								<NavLink to="/profile" className="header-link">
									<span className="header-link-small">Hello, {villager.id}</span> My profile
								</NavLink>
								<NavLink to="/my-data" className="header-link">
									<span className="header-link-small">Orders and</span> My data
								</NavLink>
								<button type="button" className="header-link header-signout" onClick={signOut}>Sign out</button>
								<NavLink to="/cart" className="header-link header-cart">
									<span className="cart-icon">
										<CartIcon />
										<span className="cart-badge" aria-hidden="true">{count}</span>
									</span>
									Cart <span className="visually-hidden">{items}</span>
									<span className="header-cart-total" aria-hidden="true">{formatBells(total)}</span>
								</NavLink>
							</nav>
						</>
					)}
				</div>
				{villager && (
					<nav aria-label="Aisles" className="aisle-bar">
						<ul>
							<li>
								<NavLink to="/search" end className="aisle-bar-all">
									<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true" focusable="false"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
									All aisles
								</NavLink>
							</li>
							{BAR_AISLES.map((aisle) => (
								<li key={aisle}><Link to={`/search?${new URLSearchParams({ aisle })}`}>{aisle}</Link></li>
							))}
							<li className="aisle-bar-end">
								<NavLink to="/compare">{compare.ids.length > 0 ? `Compare (${compare.ids.length})` : "Compare"}</NavLink>
							</li>
						</ul>
					</nav>
				)}
			</header>
			<main id="main" ref={main} tabIndex={-1} className={showCompare || showCartBar ? "has-bottom-bars" : undefined}>
				{children}
			</main>
			{(showCompare || showCartBar) && (
				<div className="bottom-bars">
					{showCompare && (
						<div className="compare-bar" role="region" aria-label="Comparison">
							<span className="compare-bar-count">{compare.ids.length} of {COMPARE_MAX} products selected</span>
							<span className="compare-bar-names">{compareNames}</span>
							<Link to="/compare" className="button button-buy">Compare now</Link>
						</div>
					)}
					{showCartBar && (
						<Link to="/cart" className="cart-bar">
							<span><CartIcon /> {items}</span>
							<span className="cart-bar-action">View cart</span>
						</Link>
					)}
				</div>
			)}
			<footer className="site-footer">
				<a href="#top" className="back-to-top">Back to top</a>
				<div className="footer-inner">
					<div className="footer-columns">
						<div>
							<h2>Shop</h2>
							<ul>
								<li><Link to="/search">All aisles</Link></li>
								<li><Link to="/compare">Compare products</Link></li>
								<li><Link to="/cart">Your cart</Link></li>
							</ul>
						</div>
						<div>
							<h2>Your account</h2>
							<ul>
								<li><Link to="/profile">My profile</Link></li>
								<li><Link to="/my-data">Your orders and data</Link></li>
							</ul>
						</div>
						<div>
							<h2>Your choices</h2>
							<ul>
								<li><Link to="/profile">Allergies and diets</Link></li>
								<li><Link to="/profile">Suggestions and text size</Link></li>
							</ul>
						</div>
						<div>
							<h2>Flowshopper</h2>
							<p>Prices are in bells. Payments run in test mode: no real money is taken.</p>
							{villager && <p>Signed in as villager {villager.id}.</p>}
						</div>
					</div>
				</div>
			</footer>
		</>
	);
}

export function PageTitle({ children, title, className }: { children: ReactNode; title: string; className?: string }) {
	useEffect(() => {
		document.title = `${title} | Flowshopper`;
	}, [title]);
	return <h1 tabIndex={-1} className={className}>{children}</h1>;
}

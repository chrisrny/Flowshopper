import { useCallback, useState } from "react";
import { Link } from "react-router";
import { ProductTile } from "~/components/AisleIcon";
import { HeroCarousel } from "~/components/HeroCarousel";
import { PageTitle } from "~/components/Layout";
import { SuggestionCard, Suggestions } from "~/components/Suggestions";
import { useSuggestionLimit } from "~/hooks/recommendations";
import { useVillager } from "~/state/session";

const DEFAULT_AISLES = ["Bakery", "Dairy & Eggs", "Fruits & Vegetables", "Water & Soft Drinks"];

function AisleCard({ favorites }: { favorites: string[] }) {
	const aisles = [...favorites, ...DEFAULT_AISLES.filter((a) => !favorites.includes(a))].slice(0, 4);
	return (
		<section className="home-card" aria-labelledby="home-aisles">
			<h2 id="home-aisles">{favorites.length ? "Your favorite aisles" : "Shop by aisle"}</h2>
			<ul className="tile-grid">
				{aisles.map((aisle) => (
					<li key={aisle}>
						<Link to={`/search?${new URLSearchParams({ aisle })}`} className="tile-link">
							<ProductTile aisle={aisle} size={40} className="tile-grid-tile" />
							<span>{aisle}</span>
						</Link>
					</li>
				))}
			</ul>
			<Link to="/search" className="card-footer-link">See all aisles</Link>
		</section>
	);
}

function AccountCard({ id, personal }: { id: string; personal: boolean }) {
	return (
		<section className="home-card" aria-labelledby="home-account">
			<h2 id="home-account">Your account</h2>
			<p>Villager number <strong>{id}</strong></p>
			<ul className="account-links">
				<li><Link to="/profile">Allergies, diets and favorite aisles</Link></li>
				<li><Link to="/profile">{personal ? "Suggestions based on your orders: on" : "Turn on suggestions based on your orders"}</Link></li>
				<li><Link to="/my-data">Your orders and data</Link></li>
				<li><Link to="/compare">Compare products</Link></li>
			</ul>
		</section>
	);
}

export function HomePage() {
	const villager = useVillager();
	const limit = useSuggestionLimit();
	const personal = villager.consents.personalization;
	const base = { villagerId: villager.id, limit: 10 };
	const rowSize = villager.display.fewerSuggestions ? 3 : limit === 3 ? 4 : 6;
	const cardSize = Math.min(4, limit);
	const [again, setAgain] = useState<string[] | null>(null);
	const [usual, setUsual] = useState<string[] | null>(null);
	const onAgain = useCallback((ids: string[]) => setAgain((prev) => (prev?.join() === ids.join() ? prev : ids)), []);
	const onUsual = useCallback((ids: string[]) => setUsual((prev) => (prev?.join() === ids.join() ? prev : ids)), []);
	const personalReady = !personal || (again !== null && usual !== null);

	return (
		<div className="home">
			<HeroCarousel heading={<PageTitle title="Home" className="hero-hello">Hello, villager {villager.id}</PageTitle>} />
			<div className="home-body">
				<div className="home-cards">
					{personal && (
						<>
							<SuggestionCard
								query={{ ...base, endpoint: "buy-it-again" }}
								title="Don't forget…"
								addAllLabel="Add them all to my cart"
								show={cardSize}
								onShown={onAgain}
							/>
							<SuggestionCard
								query={{ ...base, endpoint: "usual" }}
								title="Your usual products"
								addAllLabel="Add my usual products"
								exclude={again ?? []}
								show={cardSize}
								onShown={onUsual}
							/>
						</>
					)}
					<AisleCard favorites={villager.preferences.favoriteCategories} />
					<AccountCard id={villager.id} personal={personal} />
				</div>
				{personal ? (
					<Suggestions
						query={{ ...base, endpoint: "for-you" }}
						title="Picked for you"
						description="Products you have never bought, that you may like"
						fallbackTitle="To get you started"
						fallbackDescription="Popular products in your favorite aisles. Your suggestions will get better with your first orders."
						show={rowSize}
					/>
				) : (
					<p className="notice">
						These suggestions are the same for every villager. To get suggestions based on your orders, turn them on in <Link to="/profile">My profile</Link>.
					</p>
				)}
				<Suggestions
					query={personalReady ? { ...base, endpoint: "popular" } : null}
					title="Popular on the island"
					description="Bought by the most villagers this month"
					exclude={personal ? [...(again ?? []), ...(usual ?? [])] : []}
					show={rowSize}
					dismissable={false}
					ranked
				/>
			</div>
		</div>
	);
}

import { useCallback, useState } from "react";
import { Link } from "react-router";
import { PageTitle } from "~/components/Layout";
import { SearchBox } from "~/components/SearchBox";
import { Suggestions } from "~/components/Suggestions";
import { useSuggestionLimit } from "~/hooks/recommendations";
import { useVillager } from "~/state/session";

export function HomePage() {
	const villager = useVillager();
	const limit = useSuggestionLimit();
	const personal = villager.consents.personalization;
	const base = { villagerId: villager.id, limit: limit + 5 };
	const [again, setAgain] = useState<string[] | null>(null);
	const [usual, setUsual] = useState<string[] | null>(null);
	const onAgain = useCallback((ids: string[]) => setAgain((prev) => (prev?.join() === ids.join() ? prev : ids)), []);
	const onUsual = useCallback((ids: string[]) => setUsual((prev) => (prev?.join() === ids.join() ? prev : ids)), []);
	const personalReady = !personal || (again !== null && usual !== null);

	return (
		<div className="stack-large">
			<div className="stack">
				<PageTitle title="Home">Hello, villager {villager.id}</PageTitle>
				<SearchBox />
			</div>
			{personal ? (
				<>
					<Suggestions
						query={{ ...base, endpoint: "buy-it-again" }}
						title="Don't forget…"
						description="Products you may be running out of."
						addAllLabel="Add them all to my cart"
						className="suggestions-highlight"
						show={limit}
						onShown={onAgain}
					/>
					<Suggestions
						query={{ ...base, endpoint: "usual" }}
						title="Your usual products"
						addAllLabel="Add my usual products"
						exclude={again ?? []}
						show={limit}
						onShown={onUsual}
					/>
					<Suggestions
						query={{ ...base, endpoint: "for-you" }}
						title="Picked for you"
						description="Products you have never bought, that you may like."
						fallbackTitle="To get you started"
						fallbackDescription="Popular products in your favorite aisles. Your suggestions will get better with your first orders."
						show={limit}
					/>
				</>
			) : (
				<p className="notice">
					These suggestions are the same for every villager. To get suggestions based on your orders, turn them on in <Link to="/profile">My profile</Link>.
				</p>
			)}
			<Suggestions
				query={personalReady ? { ...base, endpoint: "popular" } : null}
				title="Popular on the island"
				exclude={personal ? [...(again ?? []), ...(usual ?? [])] : []}
				show={limit}
			/>
		</div>
	);
}

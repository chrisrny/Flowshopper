import { useNavigate } from "react-router";
import { PageTitle } from "~/components/Layout";
import { PreferencesForm } from "~/components/PreferencesForm";
import { useTrack } from "~/state/events";
import { useSession, useVillager } from "~/state/session";

export function WelcomePage() {
	const villager = useVillager();
	const { save } = useSession();
	const track = useTrack();
	const navigate = useNavigate();
	const known = villager.preferences.allergens.length + villager.preferences.diets.length + villager.preferences.favoriteCategories.length > 0;

	return (
		<div className="narrow stack">
			<PageTitle title="Your first visit">Before you start</PageTitle>
			<p className="lead">Tell us only what you want us to know. Everything here is optional, and you can change it later in My profile.</p>
			<PreferencesForm
				villager={villager}
				submitLabel="Save and start shopping"
				intro={known ? <p className="notice">We filled in what you told us before. Please check it is still right.</p> : undefined}
				onSubmit={async (next) => {
					const saved = await save(next);
					if (saved.consents.analytics) {
						track("feature_used", { feature: "first_visit_preferences" });
					}
					navigate("/", { replace: true });
				}}
			/>
		</div>
	);
}

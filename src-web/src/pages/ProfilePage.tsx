import { useState } from "react";
import { PageTitle } from "~/components/Layout";
import { PreferencesForm } from "~/components/PreferencesForm";
import { useAnnounce } from "~/state/announcer";
import { useTrackAs } from "~/state/events";
import { useSession, useVillager } from "~/state/session";

export function ProfilePage() {
	const villager = useVillager();
	const { save } = useSession();
	const announce = useAnnounce();
	const trackAs = useTrackAs();
	const [saved, setSaved] = useState(false);

	return (
		<div className="narrow stack">
			<PageTitle title="My profile">My profile</PageTitle>
			<p className="lead">Villager number <strong>{villager.id}</strong>. Change what we know about you at any time.</p>
			{saved && <p className="notice">Your changes are saved.</p>}
			<PreferencesForm
				key={villager.id}
				villager={villager}
				submitLabel="Save my changes"
				onSubmit={async (next) => {
					const stored = await save(next);
					setSaved(true);
					announce("Your changes are saved.");
					trackAs(stored, "feature_used", { feature: "profile_saved" });
				}}
			/>
		</div>
	);
}

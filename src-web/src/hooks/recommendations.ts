import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { config, SUGGESTIONS_DEFAULT, SUGGESTIONS_FEWER } from "~/config";
import { fetchRecommendations } from "~/lib/reco";
import { dismissProduct, getDismissed, subscribeDismissed } from "~/lib/dismissed";
import { useSession } from "~/state/session";
import { useStore } from "~/state/store";
import type { RecoQuery, RecoResponse } from "~/types";

export type RecoState =
	| { phase: "idle" }
	| { phase: "loading" }
	| { phase: "unavailable" }
	| { phase: "ready"; response: RecoResponse };

const PHONE_QUERY = "(max-width: 40rem)";

export function useSuggestionLimit() {
	const { villager } = useSession();
	const [phone, setPhone] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.(PHONE_QUERY).matches);
	useEffect(() => {
		const media = window.matchMedia?.(PHONE_QUERY);
		if (!media) {
			return;
		}
		const update = () => setPhone(media.matches);
		media.addEventListener("change", update);
		return () => media.removeEventListener("change", update);
	}, []);
	return villager?.display.fewerSuggestions || phone ? SUGGESTIONS_FEWER : SUGGESTIONS_DEFAULT;
}

export function useRecommendations(query: RecoQuery | null): RecoState {
	const { store } = useStore();
	const { villager } = useSession();
	const [state, setState] = useState<RecoState>({ phase: query ? "loading" : "idle" });
	const key = query ? JSON.stringify(query) : null;
	const villagerId = villager?.id;
	const personalization = villager?.consents.personalization;
	const preferencesKey = villager ? JSON.stringify(villager.preferences) : "";

	useEffect(() => {
		if (!key || !store || !villagerId) {
			setState({ phase: "idle" });
			return;
		}
		let active = true;
		setState({ phase: "loading" });
		fetchRecommendations(store, villagerId, JSON.parse(key) as RecoQuery, config.recoTimeoutMs).then((result) => {
			if (!active) {
				return;
			}
			setState(result.kind === "ok" ? { phase: "ready", response: result.response } : { phase: "unavailable" });
		});
		return () => {
			active = false;
		};
	}, [key, store, villagerId, personalization, preferencesKey]);

	return state;
}

export function useDismissed() {
	const { villager } = useSession();
	const id = villager?.id ?? "";
	const dismissed = useSyncExternalStore(subscribeDismissed, () => getDismissed(id));
	const dismiss = useCallback((productId: string) => dismissProduct(id, productId), [id]);
	return { dismissed, dismiss };
}

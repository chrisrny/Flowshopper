import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { clearDismissed } from "~/lib/dismissed";
import { clearFailedBatches } from "~/lib/events";
import { readJson, removeKey, writeJson } from "~/lib/storage";
import type { Villager } from "~/types";
import { useStore } from "~/state/store";

const SESSION_KEY = "fs.session";

type SessionState = {
	villager: Villager | null;
	status: "restoring" | "signed_out" | "signed_in";
	signIn: (villagerId: string) => Promise<Villager>;
	createVillager: () => Promise<Villager>;
	save: (villager: Villager) => Promise<Villager>;
	signOut: () => void;
	erase: () => Promise<void>;
};

const SessionContext = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
	const { store } = useStore();
	const [villager, setVillager] = useState<Villager | null>(null);
	const [status, setStatus] = useState<SessionState["status"]>("restoring");

	useEffect(() => {
		if (!store) {
			return;
		}
		const saved = readJson<string | null>(SESSION_KEY, null);
		if (!saved) {
			setStatus("signed_out");
			return;
		}
		store.signIn(saved).then(
			(found) => {
				setVillager(found);
				setStatus("signed_in");
			},
			() => {
				removeKey(SESSION_KEY);
				setStatus("signed_out");
			}
		);
	}, [store]);

	useEffect(() => {
		const root = document.documentElement;
		root.dataset.textSize = villager?.display.textSize ?? "normal";
	}, [villager?.display.textSize]);

	const enter = useCallback((found: Villager) => {
		writeJson(SESSION_KEY, found.id);
		setVillager(found);
		setStatus("signed_in");
		return found;
	}, []);

	const signIn = useCallback(async (villagerId: string) => {
		if (!store) {
			throw new Error("The store is not ready");
		}
		return enter(await store.signIn(villagerId));
	}, [store, enter]);

	const createVillager = useCallback(async () => {
		if (!store) {
			throw new Error("The store is not ready");
		}
		return enter(await store.createVillager());
	}, [store, enter]);

	const save = useCallback(async (next: Villager) => {
		if (!store) {
			throw new Error("The store is not ready");
		}
		const saved = await store.saveProfile(next);
		setVillager(saved);
		return saved;
	}, [store]);

	const signOut = useCallback(() => {
		removeKey(SESSION_KEY);
		setVillager(null);
		setStatus("signed_out");
	}, []);

	const erase = useCallback(async () => {
		if (!store || !villager) {
			return;
		}
		await store.erase(villager.id);
		removeKey(`fs.cart.${villager.id}`);
		clearDismissed(villager.id);
		clearFailedBatches(villager.id);
		signOut();
	}, [store, villager, signOut]);

	const value = useMemo(() => ({ villager, status, signIn, createVillager, save, signOut, erase }), [villager, status, signIn, createVillager, save, signOut, erase]);

	return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
	const value = useContext(SessionContext);
	if (!value) {
		throw new Error("useSession must be used inside SessionProvider");
	}
	return value;
}

export function useVillager() {
	const { villager } = useSession();
	if (!villager) {
		throw new Error("useVillager needs a signed-in villager");
	}
	return villager;
}

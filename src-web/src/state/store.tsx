import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getStore, type StoreApi } from "~/api/store";
import type { Product } from "~/types";

type StoreState = {
	store: StoreApi | null;
	products: Map<string, Product>;
	list: Product[];
	status: "loading" | "ready" | "error";
	error: string | null;
	refreshCatalog: () => Promise<boolean>;
};

const StoreContext = createContext<StoreState | null>(null);

export function StoreProvider({ children, store: injected }: { children: ReactNode; store?: StoreApi }) {
	const [store, setStore] = useState<StoreApi | null>(injected ?? null);
	const [list, setList] = useState<Product[]>([]);
	const [status, setStatus] = useState<StoreState["status"]>("loading");
	const [error, setError] = useState<string | null>(null);

	const load = useCallback(async (api: StoreApi) => {
		try {
			setList(await api.loadCatalog());
			setStatus("ready");
			setError(null);
			return true;
		} catch (cause) {
			setStatus((current) => (current === "ready" ? "ready" : "error"));
			setError(cause instanceof Error ? cause.message : "The catalog could not be loaded");
			return false;
		}
	}, []);

	useEffect(() => {
		let active = true;
		(async () => {
			const api = injected ?? (await getStore());
			if (!active) {
				return;
			}
			setStore(api);
			await load(api);
		})();
		return () => {
			active = false;
		};
	}, [injected, load]);

	const refreshCatalog = useCallback(async () => (store ? load(store) : false), [store, load]);

	const value = useMemo<StoreState>(() => ({
		store,
		list,
		products: new Map(list.map((p) => [p.id, p])),
		status,
		error,
		refreshCatalog
	}), [store, list, status, error, refreshCatalog]);

	return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
	const value = useContext(StoreContext);
	if (!value) {
		throw new Error("useStore must be used inside StoreProvider");
	}
	return value;
}

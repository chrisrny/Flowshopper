import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useAnnounce } from "~/state/announcer";

export const COMPARE_MAX = 3;

type CompareState = {
	ids: string[];
	has: (productId: string) => boolean;
	toggle: (productId: string, name: string) => boolean;
	clear: () => void;
};

const CompareContext = createContext<CompareState | null>(null);

export function CompareProvider({ children }: { children: ReactNode }) {
	const [ids, setIds] = useState<string[]>([]);
	const announce = useAnnounce();

	const has = useCallback((productId: string) => ids.includes(productId), [ids]);

	const toggle = useCallback((productId: string, name: string) => {
		if (ids.includes(productId)) {
			setIds(ids.filter((id) => id !== productId));
			announce(`${name} removed from the comparison.`);
			return true;
		}
		if (ids.length >= COMPARE_MAX) {
			announce(`You can compare up to ${COMPARE_MAX} products. Remove one first.`);
			return false;
		}
		setIds([...ids, productId]);
		announce(`${name} added to the comparison. ${ids.length + 1} of ${COMPARE_MAX}.`);
		return true;
	}, [ids, announce]);

	const clear = useCallback(() => setIds([]), []);

	const value = useMemo(() => ({ ids, has, toggle, clear }), [ids, has, toggle, clear]);

	return <CompareContext.Provider value={value}>{children}</CompareContext.Provider>;
}

export function useCompare() {
	const value = useContext(CompareContext);
	if (!value) {
		throw new Error("useCompare must be used inside CompareProvider");
	}
	return value;
}

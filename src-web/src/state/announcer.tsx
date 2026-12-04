import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

type Announce = (message: string) => void;

const AnnouncerContext = createContext<Announce>(() => undefined);

export function AnnouncerProvider({ children, delayMs = 500 }: { children: ReactNode; delayMs?: number }) {
	const [message, setMessage] = useState("");
	const queue = useRef<string[]>([]);
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

	const announce = useCallback<Announce>((next) => {
		queue.current.push(next);
		if (timer.current) {
			clearTimeout(timer.current);
		}
		timer.current = setTimeout(() => {
			const unique = [...new Set(queue.current)];
			queue.current = [];
			const text = unique.length > 3 ? `${unique.slice(-1)[0]} (and ${unique.length - 1} other updates)` : unique.join(". ");
			setMessage((previous) => (previous === text ? `${text} ` : text));
		}, delayMs);
	}, [delayMs]);

	useEffect(() => () => {
		if (timer.current) {
			clearTimeout(timer.current);
		}
	}, []);

	const value = useMemo(() => announce, [announce]);

	return (
		<AnnouncerContext.Provider value={value}>
			{children}
			<div className="visually-hidden" role="status" aria-live="polite" aria-atomic="true" data-testid="announcer">
				{message}
			</div>
		</AnnouncerContext.Provider>
	);
}

export function useAnnounce() {
	return useContext(AnnouncerContext);
}

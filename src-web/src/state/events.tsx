import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";
import { config } from "~/config";
import { EventQueue } from "~/lib/events";
import { readJson, writeJson } from "~/lib/storage";
import type { EventBatch, EventType } from "~/types";
import { useSession } from "./session";
import { useStore } from "./store";

type Track = (type: EventType, payload: Record<string, unknown>) => boolean;

type EventControls = {
	track: Track;
	flush: () => Promise<void>;
	discard: () => void;
};

const EventsContext = createContext<EventControls>({ track: () => false, flush: async () => undefined, discard: () => undefined });

const FAILED_KEY = "fs.events.failed";

export function EventsProvider({ children }: { children: ReactNode }) {
	const { store } = useStore();
	const { villager } = useSession();
	const queue = useRef<EventQueue | null>(null);

	useEffect(() => {
		if (!store) {
			return;
		}
		const created = new EventQueue({
			send: (batch) => store.sendEvents(batch),
			sendOnExit: (batch) => store.sendOnExit(batch),
			batchSize: config.eventBatchSize,
			flushMs: config.eventFlushMs,
			onFailed: (batch: EventBatch) => {
				writeJson(FAILED_KEY, [{ batch, at: new Date().toISOString() }, ...readJson<unknown[]>(FAILED_KEY, [])].slice(0, 50));
			}
		});
		created.start();
		queue.current = created;
		return () => {
			created.flushOnExit();
			created.stop();
			queue.current = null;
		};
	}, [store]);

	const personalization = villager?.consents.personalization ?? false;
	const analytics = villager?.consents.analytics ?? false;
	const villagerId = villager?.id ?? null;

	useEffect(() => {
		queue.current?.setVillager(villagerId, { personalization, analytics });
	}, [villagerId, personalization, analytics, store]);

	const track = useCallback<Track>((type, payload) => queue.current?.track(type, payload) ?? false, []);
	const flush = useCallback(async () => {
		await queue.current?.flush();
	}, []);
	const discard = useCallback(() => queue.current?.discard(), []);
	const value = useMemo(() => ({ track, flush, discard }), [track, flush, discard]);

	return <EventsContext.Provider value={value}>{children}</EventsContext.Provider>;
}

export function useTrack() {
	return useContext(EventsContext).track;
}

export function useEventControls() {
	return useContext(EventsContext);
}

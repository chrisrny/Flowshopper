import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";
import { config } from "~/config";
import { EventQueue, recordFailedBatch } from "~/lib/events";
import type { EventType, Villager } from "~/types";
import { useSession } from "~/state/session";
import { useStore } from "~/state/store";

type Track = (type: EventType, payload: Record<string, unknown>) => boolean;

type TrackAs = (villager: Villager, type: EventType, payload: Record<string, unknown>) => boolean;

type EventControls = {
	track: Track;
	trackAs: TrackAs;
	flush: () => Promise<void>;
	discard: () => void;
};

const EventsContext = createContext<EventControls>({ track: () => false, trackAs: () => false, flush: async () => undefined, discard: () => undefined });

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
			onFailed: recordFailedBatch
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
	const trackAs = useCallback<TrackAs>((saved, type, payload) => {
		queue.current?.setVillager(saved.id, saved.consents);
		return queue.current?.track(type, payload) ?? false;
	}, []);
	const flush = useCallback(async () => {
		await queue.current?.flush();
	}, []);
	const discard = useCallback(() => queue.current?.discard(), []);
	const value = useMemo(() => ({ track, trackAs, flush, discard }), [track, trackAs, flush, discard]);

	return <EventsContext.Provider value={value}>{children}</EventsContext.Provider>;
}

export function useTrack() {
	return useContext(EventsContext).track;
}

export function useTrackAs() {
	return useContext(EventsContext).trackAs;
}

export function useEventControls() {
	return useContext(EventsContext);
}

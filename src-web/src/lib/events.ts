import type { Consents, EventBatch, EventChannel, EventType, StoreEvent } from "~/types";
import { readJson, removeKey, writeJson } from "~/lib/storage";

const MAX_FAILED = 50;

const failedKey = (villagerId: string) => `fs.events.failed.${villagerId}`;

export function recordFailedBatch(batch: EventBatch) {
	const villagerId = batch.events[0]?.villager_id;
	if (!villagerId) {
		return;
	}
	const key = failedKey(villagerId);
	writeJson(key, [{ batch, at: new Date().toISOString() }, ...readJson<unknown[]>(key, [])].slice(0, MAX_FAILED));
}

export function readFailedBatches(villagerId: string) {
	return readJson<{ batch: EventBatch; at: string }[]>(failedKey(villagerId), []);
}

export function clearFailedBatches(villagerId: string) {
	removeKey(failedKey(villagerId));
}

export type EventQueueOptions = {
	send: (batch: EventBatch) => Promise<void>;
	sendOnExit: (batch: EventBatch) => boolean;
	batchSize: number;
	flushMs: number;
	maxAttempts?: number;
	onFailed?: (batch: EventBatch, error: unknown) => void;
};

type Pending = { event: StoreEvent; attempts: number };

const CHANNEL: Record<EventType, EventChannel> = {
	product_view: "reco",
	add_to_cart: "reco",
	remove_from_cart: "reco",
	search: "reco",
	reco_shown: "reco",
	reco_clicked: "reco",
	reco_dismissed: "reco",
	feature_used: "analytics"
};

export function channelOf(type: EventType): EventChannel {
	return CHANNEL[type];
}

const consentFor = (channel: EventChannel, consents: Consents) => (channel === "reco" ? consents.personalization : consents.analytics);

const randomId = (prefix: string) => {
	const value = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
	return `${prefix}-${value}`;
};

export class EventQueue {
	private options: Required<Omit<EventQueueOptions, "onFailed">> & Pick<EventQueueOptions, "onFailed">;
	private pending: Record<EventChannel, Pending[]> = { reco: [], analytics: [] };
	private villagerId: string | null = null;
	private consents: Consents = { personalization: false, analytics: false };
	private timer: ReturnType<typeof setInterval> | null = null;
	private flushing = false;
	private onHidden = () => {
		if (document.visibilityState === "hidden") {
			this.flushOnExit();
		}
	};
	private onPageHide = () => this.flushOnExit();

	constructor(options: EventQueueOptions) {
		this.options = { maxAttempts: 3, ...options };
	}

	setVillager(villagerId: string | null, consents: Consents) {
		if (villagerId !== this.villagerId) {
			this.flushOnExit();
			this.discard();
		}
		this.villagerId = villagerId;
		this.consents = { ...consents };
		for (const channel of ["reco", "analytics"] as const) {
			if (!villagerId || !consentFor(channel, this.consents)) {
				this.pending[channel] = [];
			}
		}
	}

	track(type: EventType, payload: Record<string, unknown>): boolean {
		const channel = channelOf(type);
		if (!this.villagerId || !consentFor(channel, this.consents)) {
			return false;
		}
		this.pending[channel].push({
			event: { event_id: randomId("e"), type, villager_id: this.villagerId, timestamp: new Date().toISOString(), payload },
			attempts: 0
		});
		if (this.size() >= this.options.batchSize) {
			void this.flush();
		}
		return true;
	}

	discard() {
		this.pending = { reco: [], analytics: [] };
	}

	size() {
		return this.pending.reco.length + this.pending.analytics.length;
	}

	private take(channel: EventChannel, count = Infinity) {
		return this.pending[channel].splice(0, count);
	}

	private batch(channel: EventChannel, items: Pending[]): EventBatch {
		return {
			batch_id: randomId("b"),
			sent_at: new Date().toISOString(),
			simulated: false,
			channel,
			events: items.map((item) => item.event)
		};
	}

	async flush() {
		if (this.flushing) {
			return;
		}
		this.flushing = true;
		try {
			for (const channel of ["reco", "analytics"] as const) {
				const items = this.take(channel, this.options.batchSize);
				if (!items.length) {
					continue;
				}
				const batch = this.batch(channel, items);
				try {
					await this.options.send(batch);
				} catch (error) {
					const retry = items.map((item) => ({ ...item, attempts: item.attempts + 1 })).filter((item) => item.attempts < this.options.maxAttempts);
					if (retry.length < items.length) {
						this.options.onFailed?.(this.batch(channel, items.filter((item) => item.attempts + 1 >= this.options.maxAttempts)), error);
					}
					this.pending[channel].unshift(...retry);
				}
			}
		} finally {
			this.flushing = false;
		}
	}

	flushOnExit() {
		for (const channel of ["reco", "analytics"] as const) {
			const items = this.take(channel);
			if (items.length && !this.options.sendOnExit(this.batch(channel, items))) {
				this.pending[channel].unshift(...items);
			}
		}
	}

	start() {
		this.stop();
		this.timer = setInterval(() => void this.flush(), this.options.flushMs);
		if (typeof document !== "undefined") {
			document.addEventListener("visibilitychange", this.onHidden);
			window.addEventListener("pagehide", this.onPageHide);
		}
	}

	stop() {
		if (this.timer) {
			clearInterval(this.timer);
			this.timer = null;
		}
		if (typeof document !== "undefined") {
			document.removeEventListener("visibilitychange", this.onHidden);
			window.removeEventListener("pagehide", this.onPageHide);
		}
	}
}

import { describe, expect, it, vi } from "vitest";
import { channelOf, clearFailedBatches, EventQueue, readFailedBatches, recordFailedBatch } from "~/lib/events";
import type { EventBatch } from "~/types";

const yes = { personalization: true, analytics: true };

function setup(send = vi.fn(async (_batch: EventBatch) => undefined)) {
	const sendOnExit = vi.fn((_batch: EventBatch) => true);
	const onFailed = vi.fn();
	const queue = new EventQueue({ send, sendOnExit, batchSize: 3, flushMs: 1000, onFailed });
	return { queue, send, sendOnExit, onFailed };
}

describe("event queue", () => {
	it("records nothing before consent", () => {
		const { queue } = setup();
		expect(queue.track("product_view", { product_id: "FS-0001" })).toBe(false);
		queue.setVillager("V-0001", { personalization: false, analytics: true });
		expect(queue.track("product_view", { product_id: "FS-0001" })).toBe(false);
		expect(queue.track("feature_used", { feature: "search" })).toBe(true);
		expect(queue.size()).toBe(1);
	});

	it("routes events to the right purpose", () => {
		expect(channelOf("add_to_cart")).toBe("reco");
		expect(channelOf("feature_used")).toBe("analytics");
	});

	it("sends batches in the contract envelope once the batch is full", async () => {
		const { queue, send } = setup();
		queue.setVillager("V-0001", yes);
		queue.track("product_view", { product_id: "FS-0001" });
		queue.track("add_to_cart", { product_id: "FS-0001", quantity: 1, source: "none" });
		expect(send).not.toHaveBeenCalled();
		queue.track("search", { query: "milk", result_product_ids: [] });
		await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
		const batch = send.mock.calls[0][0];
		expect(batch).toMatchObject({ simulated: false, channel: "reco" });
		expect(batch.batch_id).toMatch(/^b-/);
		expect(batch.events).toHaveLength(3);
		expect(new Set(batch.events.map((e) => e.event_id)).size).toBe(3);
		expect(batch.events[0]).toMatchObject({ type: "product_view", villager_id: "V-0001" });
		expect(queue.size()).toBe(0);
	});

	it("retries failed batches, then reports them", async () => {
		const send = vi.fn(async () => {
			throw new Error("down");
		});
		const { queue, onFailed } = setup(send);
		queue.setVillager("V-0001", yes);
		queue.track("product_view", { product_id: "FS-0001" });
		await queue.flush();
		expect(queue.size()).toBe(1);
		await queue.flush();
		await queue.flush();
		expect(queue.size()).toBe(0);
		expect(onFailed).toHaveBeenCalledTimes(1);
		expect(send).toHaveBeenCalledTimes(3);
	});

	it("drops pending events when consent is withdrawn and on discard", () => {
		const { queue } = setup();
		queue.setVillager("V-0001", yes);
		queue.track("product_view", { product_id: "FS-0001" });
		queue.track("feature_used", { feature: "x" });
		queue.setVillager("V-0001", { personalization: false, analytics: true });
		expect(queue.size()).toBe(1);
		queue.discard();
		expect(queue.size()).toBe(0);
	});

	it("hands pending events over when the page is hidden or the villager changes", () => {
		const { queue, sendOnExit } = setup();
		queue.setVillager("V-0001", yes);
		queue.start();
		queue.track("product_view", { product_id: "FS-0001" });
		Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
		document.dispatchEvent(new Event("visibilitychange"));
		expect(sendOnExit).toHaveBeenCalledTimes(1);
		queue.track("product_view", { product_id: "FS-0002" });
		queue.setVillager("V-0002", yes);
		expect(sendOnExit).toHaveBeenCalledTimes(2);
		expect(sendOnExit.mock.calls[1][0].events[0].villager_id).toBe("V-0001");
		queue.stop();
		Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
	});

	it("keeps events when sending on exit is not possible", () => {
		const sendOnExit = vi.fn(() => false);
		const queue = new EventQueue({ send: async () => undefined, sendOnExit, batchSize: 10, flushMs: 1000 });
		queue.setVillager("V-0001", yes);
		queue.track("product_view", { product_id: "FS-0001" });
		queue.flushOnExit();
		expect(queue.size()).toBe(1);
	});

	it("flushes on a timer", async () => {
		vi.useFakeTimers();
		const { queue, send } = setup();
		queue.setVillager("V-0001", yes);
		queue.start();
		queue.track("product_view", { product_id: "FS-0001" });
		await vi.advanceTimersByTimeAsync(1000);
		expect(send).toHaveBeenCalledTimes(1);
		queue.stop();
	});

	it("never sends a previous villager's events in the next session", () => {
		const sendOnExit = vi.fn(() => false);
		const queue = new EventQueue({ send: async () => undefined, sendOnExit, batchSize: 10, flushMs: 1000 });
		queue.setVillager("V-0001", yes);
		queue.track("product_view", { product_id: "FS-0001" });
		queue.setVillager("V-0002", yes);
		expect(sendOnExit).toHaveBeenCalledTimes(1);
		expect(queue.size()).toBe(0);
	});

	it("keeps failed batches per villager and erases them", () => {
		const batch = (villager: string) => ({ batch_id: "b", sent_at: "", simulated: false, channel: "reco" as const, events: [{ event_id: "e", type: "product_view" as const, villager_id: villager, timestamp: "", payload: {} }] });
		recordFailedBatch(batch("V-0001"));
		recordFailedBatch(batch("V-0002"));
		recordFailedBatch({ ...batch("V-0003"), events: [] });
		expect(readFailedBatches("V-0001")).toHaveLength(1);
		clearFailedBatches("V-0001");
		expect(readFailedBatches("V-0001")).toHaveLength(0);
		expect(readFailedBatches("V-0002")).toHaveLength(1);
	});
});

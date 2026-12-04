import { readJson, removeKey, writeJson } from "~/lib/storage";

const keyFor = (villagerId: string) => `fs.dismissed.${villagerId}`;
const listeners = new Set<() => void>();
const cache = new Map<string, Set<string>>();
const empty = new Set<string>();

export function subscribeDismissed(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function getDismissed(villagerId: string) {
	if (!villagerId) {
		return empty;
	}
	let set = cache.get(villagerId);
	if (!set) {
		set = new Set(readJson<string[]>(keyFor(villagerId), []));
		cache.set(villagerId, set);
	}
	return set;
}

export function dismissProduct(villagerId: string, productId: string) {
	if (!villagerId) {
		return;
	}
	const next = new Set([...getDismissed(villagerId), productId]);
	cache.set(villagerId, next);
	writeJson(keyFor(villagerId), [...next].slice(-200));
	listeners.forEach((listener) => listener());
}

export function clearDismissed(villagerId: string) {
	cache.delete(villagerId);
	removeKey(keyFor(villagerId));
	listeners.forEach((listener) => listener());
}

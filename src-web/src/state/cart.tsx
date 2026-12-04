import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { baseName } from "~/lib/product";
import { readJson, writeJson } from "~/lib/storage";
import type { CartLine, Source } from "~/types";
import { useAnnounce } from "~/state/announcer";
import { useTrack } from "~/state/events";
import { useSession } from "~/state/session";
import { useStore } from "~/state/store";

export type CartAdd = { productId: string; quantity?: number; source?: Source; requestId?: string | null };

type CartState = {
	lines: CartLine[];
	count: number;
	total: number;
	quantityOf: (productId: string) => number;
	add: (items: CartAdd | CartAdd[]) => number;
	setQuantity: (productId: string, quantity: number) => void;
	remove: (productId: string) => void;
	clear: () => void;
};

const CartContext = createContext<CartState | null>(null);

const keyFor = (villagerId: string) => `fs.cart.${villagerId}`;

export function CartProvider({ children }: { children: ReactNode }) {
	const { villager } = useSession();
	const { products } = useStore();
	const track = useTrack();
	const announce = useAnnounce();
	const [lines, setLines] = useState<CartLine[]>([]);
	const villagerId = villager?.id ?? null;

	useEffect(() => {
		setLines(villagerId ? readJson<CartLine[]>(keyFor(villagerId), []) : []);
	}, [villagerId]);

	const commit = useCallback((next: CartLine[]) => {
		setLines(next);
		if (villagerId) {
			writeJson(keyFor(villagerId), next);
		}
	}, [villagerId]);

	const count = lines.reduce((sum, line) => sum + line.quantity, 0);
	const total = lines.reduce((sum, line) => sum + (products.get(line.productId)?.price ?? 0) * line.quantity, 0);

	const quantityOf = useCallback((productId: string) => lines.find((l) => l.productId === productId)?.quantity ?? 0, [lines]);

	const add = useCallback((input: CartAdd | CartAdd[]) => {
		const items = Array.isArray(input) ? input : [input];
		const next = [...lines];
		const added: string[] = [];
		for (const item of items) {
			const product = products.get(item.productId);
			if (!product || product.stock <= 0) {
				continue;
			}
			const quantity = item.quantity ?? 1;
			const index = next.findIndex((l) => l.productId === item.productId);
			const current = index >= 0 ? next[index].quantity : 0;
			const allowed = Math.min(quantity, product.stock - current);
			if (allowed <= 0) {
				continue;
			}
			if (index >= 0) {
				next[index] = { ...next[index], quantity: current + allowed };
			} else {
				next.push({ productId: item.productId, quantity: allowed, source: item.source ?? "none" });
			}
			added.push(baseName(product));
			track("add_to_cart", {
				product_id: item.productId,
				quantity: allowed,
				source: item.source ?? "none",
				...(item.requestId ? { request_id: item.requestId } : {})
			});
		}
		if (added.length) {
			commit(next);
			const items = next.reduce((sum, l) => sum + l.quantity, 0);
			const what = added.length === 1 ? added[0] : `${added.length} products`;
			announce(`${what} added to your cart. ${items} ${items === 1 ? "item" : "items"} in your cart.`);
		}
		return added.length;
	}, [lines, products, commit, track, announce]);

	const setQuantity = useCallback((productId: string, quantity: number) => {
		const product = products.get(productId);
		const current = lines.find((l) => l.productId === productId);
		if (!current) {
			return;
		}
		const capped = Math.max(0, Math.min(quantity, product?.stock ?? quantity));
		if (capped === current.quantity) {
			return;
		}
		if (capped < current.quantity) {
			track("remove_from_cart", { product_id: productId, quantity: current.quantity - capped });
		} else {
			track("add_to_cart", { product_id: productId, quantity: capped - current.quantity, source: "none" });
		}
		commit(capped === 0 ? lines.filter((l) => l.productId !== productId) : lines.map((l) => (l.productId === productId ? { ...l, quantity: capped } : l)));
		const name = product ? baseName(product) : productId;
		announce(capped === 0 ? `${name} removed from your cart.` : `${name}: quantity ${capped}.`);
	}, [lines, products, commit, track, announce]);

	const remove = useCallback((productId: string) => setQuantity(productId, 0), [setQuantity]);

	const clear = useCallback(() => commit([]), [commit]);

	const value = useMemo(() => ({ lines, count, total, quantityOf, add, setQuantity, remove, clear }), [lines, count, total, quantityOf, add, setQuantity, remove, clear]);

	return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
	const value = useContext(CartContext);
	if (!value) {
		throw new Error("useCart must be used inside CartProvider");
	}
	return value;
}

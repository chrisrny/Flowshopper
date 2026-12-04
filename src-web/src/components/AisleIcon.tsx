import type { ReactNode } from "react";

type Kind = "bread" | "milk" | "produce" | "meat" | "jar" | "frozen" | "bottle" | "spray" | "paper" | "paw" | "baby" | "candy";

const AISLES: Record<string, { kind: Kind; tint: string }> = {
	"Bakery": { kind: "bread", tint: "#F3E3C8" },
	"Dairy & Eggs": { kind: "milk", tint: "#E2ECF3" },
	"Fruits & Vegetables": { kind: "produce", tint: "#E3EFD8" },
	"Meat & Fish": { kind: "meat", tint: "#F4DEDA" },
	"Pantry": { kind: "jar", tint: "#F2E4DA" },
	"Snacks & Sweets": { kind: "candy", tint: "#F6E1EA" },
	"Frozen": { kind: "frozen", tint: "#DFE9F6" },
	"Juices & Smoothies": { kind: "bottle", tint: "#F7E7C9" },
	"Water & Soft Drinks": { kind: "bottle", tint: "#DCEDEC" },
	"Cleaning": { kind: "spray", tint: "#ECE6F3" },
	"Hygiene": { kind: "spray", tint: "#E6EEF0" },
	"Hair & Body": { kind: "spray", tint: "#EFE5F0" },
	"Oral Care": { kind: "spray", tint: "#E4F0EC" },
	"Paper & Kitchen": { kind: "paper", tint: "#EEEAE2" },
	"Baby": { kind: "baby", tint: "#F8E8DD" },
	"Pet": { kind: "paw", tint: "#EAE6DA" }
};

// SVG path data (the "d" attribute) of each aisle icon, drawn as outlines on a 24×24 grid.
// Each string becomes one <path>: M moves the pen, L/H/V draw lines, A draws arcs, C/c/s draw curves.
const PATHS: Record<Kind, string[]> = {
	bread: ["M5 11a4 4 0 0 1 3-7h8a4 4 0 0 1 3 7v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z", "M9 9v2M12 8v3M15 9v2"],
	milk: ["M8 2h8M9 2v3l-3 4v12a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V9l-3-4V2", "M6 13h12"],
	produce: ["M12 7c-3-2-8-1-8 5 0 5 3 9 6 9 1 0 1.5-.5 2-.5s1 .5 2 .5c3 0 6-4 6-9 0-6-5-7-8-5z", "M12 7c0-2 1-4 3-5"],
	meat: ["M3 12c3-5 9-7 14-4l3-2-1 4 1 4-3-2c-5 3-11 1-14-4z", "M15 11h.01"],
	jar: ["M6 3h12v4H6z", "M7 7h10v12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2z", "M7 12h10"],
	frozen: ["M12 2v20M3.5 7l17 10M20.5 7l-17 10", "M9 4l3 3 3-3M9 20l3-3 3 3"],
	bottle: ["M10 2h4v4l2 3v12a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V9l2-3z", "M8 13h8"],
	spray: ["M9 3h5l1 4H8z", "M8 7h7l2 4v9a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-9z", "M17 4h2M18 3v2"],
	paper: ["M5 5a3 3 0 0 1 6 0v14a3 3 0 0 1-6 0z", "M8 2h9a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3H8"],
	paw: ["M12 13c-3 0-5 3-5 5s2 3 5 3 5-1 5-3-2-5-5-5z", "M6 10a1.5 2 0 1 0 0-.1M18 10a1.5 2 0 1 0 0-.1M9.5 6a1.5 2 0 1 0 0-.1M14.5 6a1.5 2 0 1 0 0-.1"],
	baby: ["M9 3h6v3H9z", "M8 6h8l1 3v11a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V9z", "M7 12h10"],
	candy: ["M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0", "M7 12 3 9v6zM17 12l4-3v6z"]
};

export function aisleTint(aisle: string) {
	return AISLES[aisle]?.tint ?? "#EEEAE2";
}

export function AisleIcon({ aisle, size = 40 }: { aisle: string; size?: number }) {
	const kind = AISLES[aisle]?.kind ?? "jar";
	return (
		<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={size > 48 ? 1.3 : 1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
			{PATHS[kind].map((d) => <path key={d} d={d} />)}
		</svg>
	);
}

export function ProductTile({ aisle, size = 56, className = "", children }: { aisle: string; size?: number; className?: string; children?: ReactNode }) {
	return (
		<div className={`tile ${className}`} style={{ background: aisleTint(aisle) }}>
			<AisleIcon aisle={aisle} size={size} />
			{children}
		</div>
	);
}

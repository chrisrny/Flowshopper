import "@testing-library/jest-dom/vitest";
import { afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";

afterEach(() => {
	cleanup();
	localStorage.clear();
	vi.useRealTimers();
});

if (!window.matchMedia) {
	Object.defineProperty(window, "matchMedia", {
		value: (query: string) => ({
			matches: false,
			media: query,
			addEventListener: () => undefined,
			removeEventListener: () => undefined
		})
	});
}

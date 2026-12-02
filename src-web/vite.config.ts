import { defineConfig, type Plugin } from "vitest/config";
import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
import { resolve } from "node:path";

const root = import.meta.dirname;
const tests = resolve(root, "../test/web");
const anchor = resolve(root, "package.json");

const resolveTestDependencies: Plugin = {
	name: "resolve-test-dependencies",
	enforce: "pre",
	resolveId(source, importer, options) {
		const bare = !/^[./~\0]/.test(source) && !source.includes(":");
		if (!importer || !importer.startsWith(tests) || !bare) {
			return null;
		}
		return this.resolve(source, anchor, { ...options, skipSelf: true });
	}
};

export default defineConfig({
	plugins: [
		react(),
		tsconfigPaths({ projects: ["./tsconfig.json", resolve(tests, "tsconfig.json")] }),
		resolveTestDependencies
	],
	server: {
		port: Number(process.env.WEB_PORT ?? 5173),
		fs: { allow: [root, tests] }
	},
	test: {
		root,
		dir: tests,
		include: ["unit/**/*.test.{ts,tsx}"],
		environment: "jsdom",
		setupFiles: [resolve(tests, "setup.ts")],
		coverage: {
			provider: "v8",
			include: ["src/**/*.{ts,tsx}"],
			exclude: ["src/main.tsx", "src/**/*.d.ts"],
			reporter: ["text-summary", "lcov"],
			thresholds: { lines: 60, functions: 60, branches: 60, statements: 60 }
		}
	}
});

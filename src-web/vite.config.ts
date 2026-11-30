import { defineConfig, type Plugin } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

const src = fileURLToPath(new URL("./src", import.meta.url));
const tests = fileURLToPath(new URL("../test/web", import.meta.url));
const anchor = fileURLToPath(new URL("./package.json", import.meta.url));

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
	plugins: [react(), resolveTestDependencies],
	resolve: {
		alias: { "~": src }
	},
	server: {
		port: Number(process.env.WEB_PORT ?? 5173),
		fs: { allow: [".", tests] }
	},
	test: {
		root: ".",
		dir: tests,
		include: ["unit/**/*.test.{ts,tsx}"],
		environment: "jsdom",
		setupFiles: [`${tests}/setup.ts`],
		coverage: {
			provider: "v8",
			include: ["src/**/*.{ts,tsx}"],
			exclude: ["src/main.tsx", "src/**/*.d.ts"],
			reporter: ["text-summary", "lcov"],
			thresholds: { lines: 60, functions: 60, branches: 60, statements: 60 }
		}
	}
});

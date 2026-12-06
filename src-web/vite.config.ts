import { loadEnv } from "vite";
import { defineConfig, type Plugin } from "vitest/config";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const tests = fileURLToPath(new URL("../test/web", import.meta.url));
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

export default defineConfig(({ mode }) => {
	const env = { ...loadEnv(mode, root, ""), ...process.env };
	const proxy = { "/api": { target: env.API_PROXY || "http://localhost:8000", changeOrigin: true } };
	return {
		plugins: [react(), resolveTestDependencies],
		resolve: {
			alias: {
				"~": fileURLToPath(new URL("./src", import.meta.url)),
				"~test": tests
			}
		},
		server: {
			port: Number(env.WEB_PORT || 5173),
			fs: { allow: [root, tests] },
			proxy
		},
		preview: {
			proxy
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
	};
});

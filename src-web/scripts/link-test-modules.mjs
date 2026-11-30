import { existsSync, lstatSync, symlinkSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const target = join(root, "node_modules");
const link = resolve(root, "../test/web/node_modules");

if (!existsSync(link) && !(() => {
	try {
		return lstatSync(link).isSymbolicLink();
	} catch {
		return false;
	}
})()) {
	symlinkSync(target, link, process.platform === "win32" ? "junction" : "dir");
}

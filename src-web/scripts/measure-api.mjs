const base = (process.argv[2] ?? "http://localhost:8000").replace(/\/$/, "");
const villager = process.argv[3] ?? "V-0042";
const calls = Number(process.argv[4] ?? 200);

async function call(method, path, token, body) {
	const headers = { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: token } : {}) };
	const start = performance.now();
	const response = await fetch(`${base}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
	const text = await response.text();
	const ms = performance.now() - start;
	if (!response.ok) {
		throw new Error(`${method} ${path} answered ${response.status}: ${text.slice(0, 120)}`);
	}
	return { ms, text };
}

const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];

const token = JSON.parse((await call("POST", "/api/v1/user/login", null, { ID: villager })).text).data;
await new Promise((resolve) => setTimeout(resolve, 1500));

const routes = [
	["POST", "/api/v1/user/login", null, { ID: villager }],
	["GET", "/api/v1/user/info", token],
	["GET", "/api/v1/user/data", token],
	["GET", "/api/v1/articles?page=0", null],
	["GET", "/api/v1/articles?page=0", token],
	["GET", "/api/v1/article/FS-0001", token],
	["GET", "/api/v1/recommendations", token],
	["POST", "/api/v1/telemetry", token, { Event: "SEARCH", Data: "measure", Feature: null }]
];

console.log(`${calls} calls per route on ${base}, as ${villager}`);
console.log("| Route | Median (ms) | 95th percentile (ms) |");
console.log("|---|---|---|");
for (const [method, path, auth, body] of routes) {
	const times = [];
	for (let i = 0; i < calls; i++) {
		times.push((await call(method, path, auth, body)).ms);
	}
	times.sort((a, b) => a - b);
	const label = `${method} ${path}${auth ? " (signed in)" : ""}`;
	console.log(`| \`${label}\` | ${percentile(times, 0.5).toFixed(1)} | ${percentile(times, 0.95).toFixed(1)} |`);
}

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dataDir = resolve(root, process.env.MOCK_DATA_DIR ?? "../assets");
const outDir = join(root, "public", "mock");
const ifMissing = process.argv.includes("--if-missing");

if (ifMissing && existsSync(join(outDir, "catalog.json"))) {
	process.exit(0);
}

function parseCsv(text) {
	const rows = [];
	let row = [];
	let field = "";
	let quoted = false;
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (quoted) {
			if (c === "\"" && text[i + 1] === "\"") {
				field += "\"";
				i++;
			} else if (c === "\"") {
				quoted = false;
			} else {
				field += c;
			}
		} else if (c === "\"") {
			quoted = true;
		} else if (c === ",") {
			row.push(field);
			field = "";
		} else if (c === "\n" || c === "\r") {
			if (c === "\r" && text[i + 1] === "\n") {
				i++;
			}
			row.push(field);
			rows.push(row);
			row = [];
			field = "";
		} else {
			field += c;
		}
	}
	if (field !== "" || row.length) {
		row.push(field);
		rows.push(row);
	}
	const [header, ...body] = rows.filter((r) => r.length > 1 || r[0] !== "");
	return body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ""])));
}

function csvFiles(dir, depth = 2) {
	if (!existsSync(dir)) {
		return [];
	}
	return readdirSync(dir).flatMap((entry) => {
		const path = join(dir, entry);
		if (statSync(path).isDirectory()) {
			return depth > 0 ? csvFiles(path, depth - 1) : [];
		}
		return entry.toLowerCase().endsWith(".csv") ? [path] : [];
	});
}

const found = csvFiles(dataDir);

function read(label, pattern) {
	const path = found.find((file) => pattern.test(file.split(/[\\/]/).pop().toLowerCase()));
	if (!path) {
		console.error(`No ${label} CSV file in ${dataDir}. Set MOCK_DATA_DIR to the folder holding the provided CSV files.`);
		process.exit(1);
	}
	return parseCsv(readFileSync(path, "utf8"));
}

const list = (value) => value.split("|").map((v) => v.trim()).filter(Boolean);
const num = (value) => (value === "" ? null : Number(value));
const dayMs = 86400000;

const catalogRows = read("catalog", /catalog(ue)?\.csv$/);
const userRows = read("users", /users?\.csv$/);
const orderRows = read("orders", /orders?\.csv$/);

const orders = new Map();
for (const line of orderRows) {
	let order = orders.get(line.order_id);
	if (!order) {
		order = { villager: line.user_id, number: Number(line.order_number), date: line.order_date, items: [] };
		orders.set(line.order_id, order);
	}
	order.items.push([line.product_id, Number(line.quantity)]);
}

const dates = [...orders.values()].map((o) => o.date).sort();
const startDate = dates[0];
const referenceDate = dates[dates.length - 1];
const start = Date.parse(startDate);
const reference = Date.parse(referenceDate);
const dayOf = (date) => Math.round((Date.parse(date) - start) / dayMs);
const referenceDay = dayOf(referenceDate);

const byVillager = new Map();
for (const order of orders.values()) {
	if (!byVillager.has(order.villager)) {
		byVillager.set(order.villager, []);
	}
	byVillager.get(order.villager).push(order);
}

const buyersTotal = new Map();
const buyersRecent = new Map();
const pairCounts = new Map();
const productOrders = new Map();
const recentLimit = reference - 30 * dayMs;

const addBuyer = (map, product, villager) => {
	if (!map.has(product)) {
		map.set(product, new Set());
	}
	map.get(product).add(villager);
};

for (const order of orders.values()) {
	const ids = [...new Set(order.items.map(([id]) => id))];
	for (const id of ids) {
		addBuyer(buyersTotal, id, order.villager);
		if (Date.parse(order.date) > recentLimit) {
			addBuyer(buyersRecent, id, order.villager);
		}
		productOrders.set(id, (productOrders.get(id) ?? 0) + 1);
	}
	for (const a of ids) {
		let row = pairCounts.get(a);
		if (!row) {
			row = new Map();
			pairCounts.set(a, row);
		}
		for (const b of ids) {
			if (a !== b) {
				row.set(b, (row.get(b) ?? 0) + 1);
			}
		}
	}
}

const totalOrders = orders.size;
const coBought = (id) => {
	const row = pairCounts.get(id);
	if (!row) {
		return [];
	}
	const base = productOrders.get(id) ?? 1;
	return [...row.entries()]
		.filter(([, count]) => count >= 10)
		.map(([other, count]) => {
			const confidence = count / base;
			const lift = confidence / ((productOrders.get(other) ?? 1) / totalOrders);
			return [other, lift >= 1.3 ? confidence * Math.log2(1 + lift) : 0];
		})
		.filter(([, score]) => score > 0)
		.sort((a, b) => b[1] - a[1])
		.slice(0, 8)
		.map(([other]) => other);
};

const catalog = catalogRows.map((r) => ({
	id: r.id,
	name: r.name,
	brand: r.brand,
	category: r.category,
	subcategory: r.subcategory,
	description: r.description,
	size: Number(r.size),
	unit: r.unit,
	price: Number(r.price_bells),
	unitPrice: Number(r.unit_price_bells),
	unitPriceBasis: r.unit_price_basis,
	labels: list(r.labels),
	allergens: list(r.allergens),
	stock: Number(r.stock),
	nutrition: {
		energyKcal: num(r.energy_kcal),
		fat: num(r.fat_g),
		saturatedFat: num(r.saturated_fat_g),
		sugars: num(r.sugars_g),
		salt: num(r.salt_g),
		protein: num(r.protein_g),
		fiber: num(r.fiber_g)
	},
	nutriscore: r.nutriscore || null,
	buyersRecent: buyersRecent.get(r.id)?.size ?? 0,
	buyersTotal: buyersTotal.get(r.id)?.size ?? 0,
	coBought: coBought(r.id)
}));

const villagers = Object.fromEntries(userRows.map((u) => [u.user_id, {
	diets: list(u.declared_diets),
	allergens: list(u.declared_allergens),
	favoriteCategories: list(u.favorite_categories)
}]));

rmSync(outDir, { recursive: true, force: true });
mkdirSync(join(outDir, "history"), { recursive: true });

writeFileSync(join(outDir, "catalog.json"), JSON.stringify({ startDate, referenceDate, products: catalog }));
writeFileSync(join(outDir, "villagers.json"), JSON.stringify(villagers));

for (const [villager, list] of byVillager) {
	list.sort((a, b) => a.number - b.number);
	const lastTenCounts = new Map();
	for (const order of list.slice(-10)) {
		for (const id of new Set(order.items.map(([p]) => p))) {
			lastTenCounts.set(id, (lastTenCounts.get(id) ?? 0) + 1);
		}
	}
	const stats = new Map();
	for (const order of list) {
		const day = dayOf(order.date);
		for (const [id, quantity] of order.items) {
			let s = stats.get(id);
			if (!s) {
				s = { orders: 0, quantity: 0, first: day, last: day, lastDay: -1 };
				stats.set(id, s);
			}
			if (s.lastDay !== day) {
				s.orders++;
				s.lastDay = day;
			}
			s.quantity += quantity;
			s.last = day;
		}
	}
	const products = [...stats.entries()]
		.map(([id, s]) => [id, s.orders, lastTenCounts.get(id) ?? 0, s.first, s.last, s.quantity])
		.sort((a, b) => b[1] - a[1]);
	writeFileSync(join(outDir, "history", `${villager}.json`), JSON.stringify({
		orders: list.length,
		recentOrders: Math.min(10, list.length),
		lastOrderDay: dayOf(list[list.length - 1].date),
		referenceDay,
		products
	}));
}

console.log(`Mock data written to ${outDir}: ${catalog.length} products, ${userRows.length} villagers, ${byVillager.size} histories.`);

export const ALLERGENS = [
	"celery",
	"crustaceans",
	"eggs",
	"fish",
	"gluten",
	"milk",
	"molluscs",
	"mustard",
	"nuts",
	"peanuts",
	"sesame",
	"soy",
	"sulphites"
] as const;

export const DIETS = ["vegetarian", "vegan", "gluten_free"] as const;

export const CATEGORIES = [
	"Baby",
	"Bakery",
	"Cleaning",
	"Dairy & Eggs",
	"Frozen",
	"Fruits & Vegetables",
	"Hair & Body",
	"Hygiene",
	"Juices & Smoothies",
	"Meat & Fish",
	"Oral Care",
	"Pantry",
	"Paper & Kitchen",
	"Pet",
	"Snacks & Sweets",
	"Water & Soft Drinks"
] as const;

export type Allergen = (typeof ALLERGENS)[number];
export type Diet = (typeof DIETS)[number];
export type Category = (typeof CATEGORIES)[number];

export type Nutrition = {
	energyKcal: number | null;
	fat: number | null;
	saturatedFat: number | null;
	sugars: number | null;
	salt: number | null;
	protein: number | null;
	fiber: number | null;
};

export type Product = {
	id: string;
	name: string;
	brand: string;
	category: string;
	subcategory: string;
	description: string;
	size: number;
	unit: string;
	price: number;
	unitPrice: number;
	unitPriceBasis: string;
	labels: string[];
	allergens: string[];
	stock: number;
	nutrition: Nutrition;
	nutriscore: string | null;
};

export type Preferences = {
	diets: Diet[];
	allergens: Allergen[];
	favoriteCategories: Category[];
};

export type Consents = {
	personalization: boolean;
	analytics: boolean;
};

export type TextSize = "normal" | "large" | "larger";

export type Display = {
	textSize: TextSize;
	fewerSuggestions: boolean;
};

export type Villager = {
	id: string;
	isNew: boolean;
	onboarded: boolean;
	preferences: Preferences;
	consents: Consents;
	display: Display;
};

export type Feature = "popular" | "usual" | "buy_it_again" | "similar" | "replace" | "for_you" | "cold_start" | "search";

export type RecoStatus = "ok" | "empty_not_enough_history" | "empty_low_confidence" | "fallback_popular";

export type RecoItem = {
	product_id: string;
	score: number;
	reason: string;
};

export type RecoResponse = {
	request_id: string;
	feature: Feature;
	villager_id?: string;
	status: RecoStatus;
	items: RecoItem[];
	model_version?: string;
};

export type RerankResponse = {
	request_id: string;
	feature: "search";
	villager_id?: string;
	status: RecoStatus;
	product_ids: string[];
};

export type RecoEndpoint = "popular" | "usual" | "buy-it-again" | "similar" | "for-you";

export type RecoQuery = {
	endpoint: RecoEndpoint;
	villagerId?: string;
	productId?: string;
	context?: "out_of_stock" | "allergen";
	limit: number;
};

export type CartLine = {
	productId: string;
	quantity: number;
	source: Feature | "none";
};

export type Order = {
	id: string;
	date: string;
	lines: { productId: string; quantity: number; unitPrice: number }[];
	total: number;
};

export type Source = Feature | "none";

export type EventType =
	| "product_view"
	| "add_to_cart"
	| "remove_from_cart"
	| "search"
	| "reco_shown"
	| "reco_clicked"
	| "reco_dismissed"
	| "feature_used";

export type StoreEvent = {
	event_id: string;
	type: EventType;
	villager_id: string;
	timestamp: string;
	payload: Record<string, unknown>;
};

export type EventChannel = "reco" | "analytics";

export type EventBatch = {
	batch_id: string;
	sent_at: string;
	simulated: boolean;
	channel: EventChannel;
	events: StoreEvent[];
};

export type SentBatch = {
	batch: EventBatch;
	result: "accepted" | "failed";
	at: string;
};

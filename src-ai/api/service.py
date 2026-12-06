"""Recommendation service: models + villager state, independent from HTTP (CONTRACT.md section 5).

Rules applied to every list: no product with a declared or unknown allergen for an allergic
villager (safety/), no out-of-stock product, and only popular products without personalization consent.
"""
import time
import uuid

from buy_again import MIN_PROBABILITY, BuyAgainClassifier
from discovery.cold_start import ProfileNeighborsRecommender
from discovery.hybrid import HybridForYouRecommender
from discovery.similar import FeatureSimilarProducts
from evaluation import load_catalog, load_orders, load_users
from safety import AllergenFilter, parse_allergens
from usual import FrequencyRecommender, TrendingRecommender

DEFAULT_LIMIT, MAX_LIMIT, MODEL_VERSION = 5, 10, "0.1"
# Values chosen on the validation split (see each module's README).
USUAL_HALF_LIFE_DAYS, TRENDING_DAYS, FOR_YOU_WEIGHT = 60, 30, 0.5
DIETS = {"vegetarian", "vegan", "gluten_free"}
CONTEXTS = {"out_of_stock", "allergen"}
SOURCES = {"popular", "usual", "buy_it_again", "similar", "replace", "for_you", "cold_start", "search", "none"}
FEATURES = SOURCES - {"cold_start", "none"}
# Payload fields of each event type and how they are checked (CONTRACT.md section 4).
EVENT_PAYLOADS = {
	"order_paid": {"order_id": "text", "items": "order_items"},
	"product_view": {"product_id": "product", "source": "source"},
	"add_to_cart": {"product_id": "product", "quantity": "count", "source": "source"},
	"remove_from_cart": {"product_id": "product", "quantity": "count"},
	"search": {"query": "string", "result_product_ids": "products"},
	"reco_shown": {"feature": "feature", "request_id": "text", "product_ids": "products"},
	"reco_clicked": {"feature": "feature", "request_id": "text", "product_id": "product", "rank": "count"},
	"reco_dismissed": {"feature": "feature", "request_id": "text", "product_id": "product"},
	"preferences_updated": {},
	"stock_changed": {"product_id": "product", "in_stock": "boolean"},
}


class ServiceError(Exception):
	def __init__(self, status, code, message):
		super().__init__(message)
		self.status, self.code, self.message = status, code, message


def _invalid(message):
	return ServiceError(400, "invalid_parameter", message)


def _split(value):
	return set(v for v in str(value or "").split("|") if v)


def _string_list(value):
	return isinstance(value, list) and all(isinstance(v, str) for v in value)


def _int_between(value, low, high):
	return isinstance(value, int) and not isinstance(value, bool) and low <= value <= high


class RecoService:

	def __init__(self, orders=None, catalog=None, users=None):
		start = time.perf_counter()
		self.orders = load_orders() if orders is None else orders
		self.catalog = load_catalog() if catalog is None else catalog
		self.users = load_users() if users is None else users
		catalog, users = self.catalog, self.users

		self.product_ids = set(catalog["id"])
		self.subcategories = set(catalog["subcategory"])
		# A vegan product is also vegetarian.
		self.labels = {p: _split(v) | ({"vegetarian"} if "vegan" in _split(v) else set()) for p, v in zip(catalog["id"], catalog["labels"])}
		self.in_stock = {p: int(s) > 0 for p, s in zip(catalog["id"], catalog["stock"])}

		# Villager state, kept in memory.
		self.villagers = set(users["user_id"])
		self.diets = {u: _split(v) for u, v in zip(users["user_id"], users["declared_diets"])}
		self.consent = {u: True for u in self.villagers}
		self.max_suggestions = {}
		self.history = set(self.orders["user_id"])
		self.erased, self.seen_events = set(), set()
		self.dismissed = {}
		"""villager_id -> products dismissed with "Not for me", never recommended again."""
		self.paid_orders = {}
		"""order_id -> villager, time and items of the orders paid since start-up, for the next retraining."""

		# Models, trained on the whole purchase history.
		args = (self.orders, catalog, users)
		self.allergens = AllergenFilter(catalog, users)
		self.trending = TrendingRecommender(TRENDING_DAYS).fit(*args)
		self.usual_model = FrequencyRecommender(USUAL_HALF_LIFE_DAYS).fit(*args)
		self.buy_again = BuyAgainClassifier("boosting", MIN_PROBABILITY).fit(*args)
		self.cold_start = ProfileNeighborsRecommender().fit(*args)
		self.for_you_model = HybridForYouRecommender(FOR_YOU_WEIGHT).fit(*args)
		self.similar = FeatureSimilarProducts().fit(catalog)
		self.load_seconds = time.perf_counter() - start

	def _limit(self, limit, villager_id=None):
		if limit is None:  # the villager's max_suggestions preference, else 5
			return self.max_suggestions.get(villager_id, DEFAULT_LIMIT)
		if not _int_between(limit, 1, MAX_LIMIT):
			raise _invalid(f"limit must be an integer between 1 and {MAX_LIMIT}")
		return limit

	def _villager(self, villager_id, required=True):
		if not villager_id:
			if required:
				raise _invalid("villager_id is required")
			return None
		if villager_id not in self.villagers:
			raise ServiceError(404, "unknown_villager", f"Villager {villager_id} does not exist")
		return villager_id

	def _product(self, product_id):
		if not product_id:
			raise _invalid("product_id is required")
		if product_id not in self.product_ids:
			raise ServiceError(404, "unknown_product", f"Product {product_id} is not in the catalog")
		return product_id

	def _keep(self, villager_id, product_id, diet_filter=False):
		if not self.in_stock.get(product_id, False):
			return False
		if villager_id is None:
			return True
		if product_id in self.dismissed.get(villager_id, ()):
			return False
		if not self.allergens.is_safe(villager_id, product_id):
			return False
		return not diet_filter or self.diets.get(villager_id, set()) <= self.labels[product_id]

	def _collect(self, candidates, villager_id, limit, diet_filter=False):
		"""candidates(n) -> (product_id, reason, score or None) best first. Asks for more until `limit` pass the filters."""
		n = limit
		while True:
			raw = candidates(n)
			kept = [c for c in raw if self._keep(villager_id, c[0], diet_filter)]
			if len(kept) >= limit or len(raw) < n or n >= len(self.product_ids):
				return kept[:limit]
			n = min(2 * n, len(self.product_ids))

	@staticmethod
	def _ranked(model, villager_id):
		"""For models that only rank: score None, replaced by a rank-based score after filtering."""
		return lambda n: [(p, r, None) for p, r in model.recommend_with_reasons(villager_id, n)]

	@staticmethod
	def _response(feature, villager_id, status, items, model):
		return {
			"request_id": f"r-{uuid.uuid4().hex[:12]}",
			"feature": feature,
			"villager_id": villager_id,
			"status": status if items or status != "ok" else "empty_low_confidence",
			"items": [
				{"product_id": p, "score": round(float(1 - i / len(items) if s is None else s), 4), "reason": r}
				for i, (p, r, s) in enumerate(items)
			],
			"model_version": f"{model}-{MODEL_VERSION}",
		}

	def _popular(self, feature, villager_id, limit, status="ok"):
		items = self._collect(self._ranked(self.trending, villager_id), villager_id, limit)
		return self._response(feature, villager_id, status, items, "popular")

	def _personal(self, feature, villager_id, limit, candidates, model):
		"""Personalized route: popular without consent, cold start without history."""
		limit = self._limit(limit, villager_id)
		villager_id = self._villager(villager_id)
		if not self.consent[villager_id]:
			return self._popular(feature, villager_id, limit, "fallback_popular")
		if villager_id not in self.history or villager_id in self.erased:
			if feature == "buy_it_again":
				return self._response(feature, villager_id, "empty_not_enough_history", [], model)
			items = self._collect(self._ranked(self.cold_start, villager_id), villager_id, limit)
			return self._response(feature, villager_id, "fallback_popular", items, "cold_start")
		return self._response(feature, villager_id, "ok", self._collect(candidates(villager_id), villager_id, limit), model)

	def popular(self, villager_id=None, limit=None):
		limit = self._limit(limit, villager_id)
		return self._popular("popular", self._villager(villager_id, required=False), limit)

	def usual(self, villager_id, limit=None):
		return self._personal("usual", villager_id, limit, lambda v: self._ranked(self.usual_model, v), "usual")

	def for_you(self, villager_id, limit=None):
		return self._personal("for_you", villager_id, limit, lambda v: self._ranked(self.for_you_model, v), "for_you")

	def buy_it_again(self, villager_id, limit=None):
		model = self.buy_again

		def candidates(v):
			# Only products the villager already bought, scored with the predicted probability.
			return lambda n: [(p, model.reason(v, p), model.by_pair.loc[(v, p), "probability"]) for p in model.user_ranking.get(v, [])[:n]]

		return self._personal("buy_it_again", villager_id, limit, candidates, "buy_it_again")

	def similar_products(self, product_id, villager_id=None, limit=None, context=None):
		limit = self._limit(limit, villager_id)
		product_id = self._product(product_id)
		villager_id = self._villager(villager_id, required=False)
		if context is not None and context not in CONTEXTS:
			raise _invalid(f"context must be one of {sorted(CONTEXTS)}")

		def candidates(n):
			return [(d["product_id"], d["reason"], d["score"]) for d in self.similar.recommend_details(product_id, n)]

		items = self._collect(candidates, villager_id, limit, diet_filter=True)
		return self._response("replace" if context else "similar", villager_id, "ok", items, "similar")

	def rerank(self, villager_id, product_ids):
		villager_id = self._villager(villager_id)
		if not _string_list(product_ids):
			raise _invalid("product_ids must be a list of product ids")
		for p in product_ids:
			self._product(p)
		# Products the villager usually buys first (in their usual order), then the others unchanged.
		personal = self.consent[villager_id] and villager_id not in self.erased
		position = {p: i for i, p in enumerate(self.usual_model.user_ranking.get(villager_id, []) if personal else [])}
		ordered = sorted(product_ids, key=lambda p: position.get(p, len(position)))  # stable sort
		return {"request_id": f"r-{uuid.uuid4().hex[:12]}", "feature": "search", "villager_id": villager_id, "status": "ok", "product_ids": ordered}

	def add_villager(self, villager_id):
		# Any unique id works (e.g. a Web UUID); the 1000 villagers of users.csv keep their V-xxxx id and history.
		if not isinstance(villager_id, str) or not 1 <= len(villager_id) <= 64 or "/" in villager_id:
			raise _invalid("villager_id must be a non-empty string of at most 64 characters, without '/'")
		created = villager_id not in self.villagers
		if created:
			self.villagers.add(villager_id)
			self.diets[villager_id], self.consent[villager_id] = set(), True
			self.allergens.set_allergens(villager_id, [])
		return created

	def _parse_preferences(self, body):
		diets = body.get("diets", [])
		categories = body.get("favorite_categories", [])
		consent = body.get("personalization_consent", True)
		max_suggestions = body.get("max_suggestions", DEFAULT_LIMIT)
		if not _string_list(diets) or not set(diets) <= DIETS:
			raise _invalid(f"diets must be a list of {sorted(DIETS)}")
		if not _string_list(categories) or not set(categories) <= self.subcategories:
			raise _invalid("favorite_categories must be a list of catalog subcategories")
		if not isinstance(consent, bool):
			raise _invalid("personalization_consent must be true or false")
		if not _int_between(max_suggestions, 1, MAX_LIMIT):
			raise _invalid(f"max_suggestions must be an integer between 1 and {MAX_LIMIT}")
		try:
			allergens = parse_allergens(body.get("allergens", []))
		except ValueError as error:
			raise _invalid(str(error)) from error
		return {
			"diets": sorted(diets), "allergens": sorted(allergens), "favorite_categories": list(categories),
			"personalization_consent": consent, "max_suggestions": max_suggestions,
		}

	def set_preferences(self, villager_id, body):
		villager_id = self._villager(villager_id)
		preferences = self._parse_preferences(body)
		self.allergens.set_allergens(villager_id, preferences["allergens"])
		self.diets[villager_id] = set(preferences["diets"])
		self.cold_start.profiles[villager_id] = {
			f"{prefix}:{value}"
			for prefix, key in (("diet", "diets"), ("allergen", "allergens"), ("category", "favorite_categories"))
			for value in preferences[key]
		}
		self.consent[villager_id] = preferences["personalization_consent"]
		self.max_suggestions[villager_id] = preferences["max_suggestions"]
		return preferences

	def delete_villager(self, villager_id):
		villager_id = self._villager(villager_id)
		self.villagers.discard(villager_id)
		self.erased.add(villager_id)
		for state in (self.diets, self.consent, self.max_suggestions, self.allergens.villager_allergens, self.cold_start.profiles, self.dismissed):
			state.pop(villager_id, None)
		self.paid_orders = {o: order for o, order in self.paid_orders.items() if order["villager_id"] != villager_id}

	def events(self, batch):
		if not isinstance(batch.get("events"), list):
			raise _invalid("the body must be a batch with an 'events' list")
		accepted, rejected = 0, []
		for event in batch["events"]:
			reason = self._event_error(event)
			if reason:
				rejected.append({"event_id": event.get("event_id") if isinstance(event, dict) else None, "reason": reason})
				continue
			accepted += 1
			if event["event_id"] not in self.seen_events:  # an event sent twice is applied once
				self.seen_events.add(event["event_id"])
				self._apply(event)
		return {"accepted": accepted, "rejected": rejected}

	def _apply(self, event):
		payload, villager_id = event["payload"], event.get("villager_id")
		match event["type"]:
			case "stock_changed":
				self.in_stock[payload["product_id"]] = payload["in_stock"]
			case "preferences_updated":
				self.set_preferences(villager_id, payload)
			case "reco_dismissed":
				self.dismissed.setdefault(villager_id, set()).add(payload["product_id"])
			case "order_paid":
				# The same order sent again under another event_id is kept once.
				self.paid_orders.setdefault(payload["order_id"], {"villager_id": villager_id, "timestamp": event["timestamp"], "items": payload["items"]})

	def _event_error(self, event):
		if not isinstance(event, dict):
			return "event must be an object"
		missing = [f for f in ("event_id", "type", "timestamp", "payload") if f not in event]
		if missing:
			return f"missing field {missing[0]}"
		if not isinstance(event["event_id"], str) or not event["event_id"]:
			return "event_id must be a non-empty string"
		if not isinstance(event["type"], str) or event["type"] not in EVENT_PAYLOADS:
			return f"unknown event type {event['type']}"
		payload = event["payload"]
		if not isinstance(payload, dict):
			return "payload must be an object"
		if event["type"] != "stock_changed" and not (isinstance(event.get("villager_id"), str) and event["villager_id"] in self.villagers):
			return "unknown villager_id"
		for field, kind in EVENT_PAYLOADS[event["type"]].items():
			if field not in payload:
				return f"missing payload field {field}"
			if not self._payload_value_ok(kind, payload[field]):
				return f"invalid payload field {field}"
		if event["type"] == "preferences_updated":
			try:
				self._parse_preferences(payload)
			except ServiceError as error:
				return error.message
		return None

	def _payload_value_ok(self, kind, value):
		match kind:
			case "text":
				return isinstance(value, str) and value != ""
			case "string":
				return isinstance(value, str)
			case "boolean":
				return isinstance(value, bool)
			case "count":
				return isinstance(value, int) and not isinstance(value, bool) and value >= 1
			case "product":
				return isinstance(value, str) and value in self.product_ids
			case "products":
				return _string_list(value) and all(p in self.product_ids for p in value)
			case "source":
				return isinstance(value, str) and value in SOURCES
			case "feature":
				return isinstance(value, str) and value in FEATURES
			case "order_items":
				return isinstance(value, list) and value != [] and all(
					isinstance(item, dict)
					and self._payload_value_ok("product", item.get("product_id"))
					and self._payload_value_ok("count", item.get("quantity"))
					and isinstance(item.get("unit_price"), (int, float)) and not isinstance(item.get("unit_price"), bool) and item["unit_price"] >= 0
					for item in value
				)

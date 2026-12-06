"""Request and response bodies of the API: FastAPI checks requests with them and shows them on /docs.

The service (service.py) still checks what depends on the data: known villagers, products and subcategories.
"""
from typing import Any, Literal, get_args

from pydantic import BaseModel, ConfigDict, Field, SkipValidation

from safety.allergens import ALLERGENS

Diet = Literal["vegetarian", "vegan", "gluten_free"]
Allergen = Literal["celery", "crustaceans", "eggs", "fish", "gluten", "milk", "molluscs",
	"mustard", "nuts", "peanuts", "sesame", "soy", "sulphites"]
assert set(get_args(Allergen)) == ALLERGENS  # same list as safety/allergens.py


class Body(BaseModel):
	model_config = ConfigDict(strict=True)  # "42" is not a number and 42 is not a text


# ----- requests -----

class RerankRequest(Body):
	villager_id: str = Field(examples=["V-0001"])
	product_ids: list[str] = Field(description="Products to sort, e.g. the whole catalog or search results", examples=[["FS-0001", "FS-0002"]])


class VillagerRequest(Body):
	villager_id: str = Field(min_length=1, max_length=64, pattern="^[^/]*$", description="Any unique id, e.g. a UUID", examples=["V-N0001"])


class PreferencesRequest(Body):
	"""Replaces all preferences: a missing field goes back to its default."""
	diets: list[Diet] = []
	allergens: list[Allergen] = []
	favorite_categories: list[str] = Field(default=[], description="Catalog subcategories")
	personalization_consent: bool = True
	max_suggestions: int = Field(default=5, ge=1, le=10, description="Default `limit` of this villager")


class Event(BaseModel):
	event_id: str = Field(description="Unique; an event sent twice is applied once")
	type: Literal["order_paid", "product_view", "add_to_cart", "remove_from_cart", "search", "reco_shown",
		"reco_clicked", "reco_dismissed", "preferences_updated", "stock_changed"]
	villager_id: str | None = Field(default=None, description="Required except for stock_changed")
	timestamp: str = Field(examples=["2026-12-03T10:00:00Z"])
	payload: dict[str, Any] = Field(description="Fields of CONTRACT.md section 4", examples=[{"product_id": "FS-0001", "in_stock": False}])


class EventsRequest(Body):
	# Each event is checked by the service: an invalid one goes to `rejected` without rejecting the batch.
	events: list[SkipValidation[Event]]


# ----- responses -----

class Item(BaseModel):
	product_id: str
	score: float
	reason: str = Field(description="At most 80 characters")


class Recommendations(BaseModel):
	request_id: str
	feature: Literal["popular", "usual", "buy_it_again", "for_you", "similar", "replace"]
	villager_id: str | None
	status: Literal["ok", "fallback_popular", "empty_not_enough_history", "empty_low_confidence"]
	items: list[Item]
	model_version: str


class Reranked(BaseModel):
	request_id: str
	feature: Literal["search"]
	villager_id: str
	status: Literal["ok"]
	product_ids: list[str] = Field(description="The same products, the villager's usual ones first")


class VillagerCreated(BaseModel):
	villager_id: str
	created: bool = Field(description="false (status 200) if the villager already existed")


class Preferences(BaseModel):
	diets: list[Diet]
	allergens: list[Allergen]
	favorite_categories: list[str]
	personalization_consent: bool
	max_suggestions: int


class Rejected(BaseModel):
	event_id: Any = Field(description="As sent, null if missing")
	reason: str


class EventsResult(BaseModel):
	accepted: int
	rejected: list[Rejected]


class Health(BaseModel):
	status: Literal["loading", "ready", "error"]
	load_seconds: float | None
	error: str | None


class Error(BaseModel):
	error: str = Field(examples=["invalid_parameter"])
	message: str

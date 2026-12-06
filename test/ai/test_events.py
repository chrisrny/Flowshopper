"""Tests of POST /events (CONTRACT.md section 4), on the service trained on 60 villagers."""
import itertools

import pytest

from api.service import RecoService
from evaluation import load_catalog, load_orders, load_users

VILLAGER = "V-0001"
ids = itertools.count()


@pytest.fixture(scope="module")
def service():
	orders = load_orders()
	return RecoService(orders[orders["user_id"].isin(sorted(orders["user_id"].unique())[:60])], load_catalog(), load_users())


def event(kind, payload, villager_id=VILLAGER):
	return {"event_id": f"e-{next(ids)}", "type": kind, "villager_id": villager_id, "timestamp": "2026-12-04T10:00:00Z", "payload": payload}


def send(service, *events):
	return service.events({"batch_id": "b-1", "sent_at": "2026-12-04T10:00:00Z", "simulated": True, "events": list(events)})


def reasons(result):
	return [r["reason"] for r in result["rejected"]]


VALID = [
	event("order_paid", {"order_id": "O-NEW-1", "items": [{"product_id": "FS-0001", "quantity": 2, "unit_price": 173}]}),
	event("product_view", {"product_id": "FS-0001", "source": "similar"}),
	event("add_to_cart", {"product_id": "FS-0001", "quantity": 1, "source": "buy_it_again"}),
	event("remove_from_cart", {"product_id": "FS-0001", "quantity": 1}),
	event("search", {"query": "bread", "result_product_ids": ["FS-0001", "FS-0002"]}),
	event("reco_shown", {"feature": "for_you", "request_id": "r-1", "product_ids": ["FS-0001"]}),
	event("reco_clicked", {"feature": "for_you", "request_id": "r-1", "product_id": "FS-0001", "rank": 1}),
	event("reco_dismissed", {"feature": "for_you", "request_id": "r-1", "product_id": "FS-0002"}),
	event("preferences_updated", {"diets": ["vegan"], "allergens": [], "favorite_categories": ["Bakery"]}),
	event("stock_changed", {"product_id": "FS-0003", "in_stock": True}, villager_id=None),
]


def test_every_event_type_of_the_contract_is_accepted(service):
	result = send(service, *VALID)
	assert result == {"accepted": len(VALID), "rejected": []}


@pytest.mark.parametrize("kind, payload, reason", [
	("product_view", {"product_id": "FS-0001"}, "missing payload field source"),
	("product_view", {"product_id": "FS-9999", "source": "similar"}, "invalid payload field product_id"),
	("product_view", {"product_id": ["FS-0001"], "source": "similar"}, "invalid payload field product_id"),
	("add_to_cart", {"product_id": "FS-0001", "quantity": 0, "source": "none"}, "invalid payload field quantity"),
	("add_to_cart", {"product_id": "FS-0001", "quantity": 1, "source": "banner"}, "invalid payload field source"),
	("search", {"query": "bread", "result_product_ids": ["FS-9999"]}, "invalid payload field result_product_ids"),
	("reco_clicked", {"feature": "for_you", "request_id": "r-1", "product_id": "FS-0001", "rank": True}, "invalid payload field rank"),
	("reco_dismissed", {"feature": "cold_start", "request_id": "r-1", "product_id": "FS-0001"}, "invalid payload field feature"),
	("order_paid", {"order_id": "O-1", "items": []}, "invalid payload field items"),
	("order_paid", {"order_id": "O-1", "items": [{"product_id": "FS-0001", "quantity": 1, "unit_price": -5}]}, "invalid payload field items"),
	("preferences_updated", {"diets": ["keto"]}, "diets must be a list of ['gluten_free', 'vegan', 'vegetarian']"),
	("stock_changed", {"product_id": "FS-0001", "in_stock": "no"}, "invalid payload field in_stock"),
])
def test_invalid_payloads_are_rejected_with_their_reason(service, kind, payload, reason):
	assert reasons(send(service, event(kind, payload))) == [reason]


def test_events_of_an_unknown_villager_are_rejected(service):
	result = send(service, event("product_view", {"product_id": "FS-0001", "source": "none"}, villager_id="V-404"))
	assert reasons(result) == ["unknown villager_id"]


def test_one_bad_event_does_not_reject_the_batch(service):
	result = send(service, event("product_view", {"product_id": "FS-0001", "source": "none"}), event("search", {"query": 3, "result_product_ids": []}))
	assert result["accepted"] == 1 and reasons(result) == ["invalid payload field query"]


def new_villager(service, villager_id):
	service.add_villager(villager_id)
	return villager_id


def test_preferences_updated_is_applied_like_put_preferences(service):
	v = new_villager(service, "V-EV-PREF")
	send(service, event("preferences_updated", {"diets": ["vegan"], "allergens": ["gluten"], "personalization_consent": False}, villager_id=v))
	assert service.diets[v] == {"vegan"}
	assert service.allergens.villager_allergens[v] == {"gluten"}
	assert service.for_you(v)["status"] == "fallback_popular"


def test_new_villager_gets_what_villagers_with_the_same_profile_buy(service):
	v = new_villager(service, "V-EV-PROFILE")
	assert {i["reason"] for i in service.for_you(v)["items"]} == {"Popular with other villagers"}
	category = next(c for c in service.users["favorite_categories"] if c).split("|")[0]
	send(service, event("preferences_updated", {"favorite_categories": [category]}, villager_id=v))
	assert "Popular with villagers who share your preferences" in {i["reason"] for i in service.for_you(v)["items"]}


def test_dismissed_product_is_never_recommended_again(service):
	first = service.usual("V-0002")["items"][0]["product_id"]
	send(service, event("reco_dismissed", {"feature": "usual", "request_id": "r-2", "product_id": first}, villager_id="V-0002"))
	assert first not in [item["product_id"] for item in service.usual("V-0002", limit=10)["items"]]
	assert first not in [item["product_id"] for item in service.popular("V-0002", limit=10)["items"]]
	assert first not in service.dismissed.get("V-0003", set())


def test_paid_order_is_kept_once_for_retraining(service):
	v = new_villager(service, "V-EV-ORDER")
	payload = {"order_id": "O-EV-1", "items": [{"product_id": "FS-0001", "quantity": 1, "unit_price": 173}]}
	send(service, event("order_paid", payload, villager_id=v), event("order_paid", payload, villager_id=v))
	assert service.paid_orders["O-EV-1"]["items"] == payload["items"]
	assert sum(order["villager_id"] == v for order in service.paid_orders.values()) == 1


def test_erasure_removes_dismissed_products_and_paid_orders(service):
	v = new_villager(service, "V-EV-ERASE")
	send(
		service,
		event("reco_dismissed", {"feature": "popular", "request_id": "r-3", "product_id": "FS-0001"}, villager_id=v),
		event("order_paid", {"order_id": "O-EV-2", "items": [{"product_id": "FS-0001", "quantity": 1, "unit_price": 173}]}, villager_id=v),
	)
	service.delete_villager(v)
	assert v not in service.dismissed and "O-EV-2" not in service.paid_orders

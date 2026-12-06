"""Tests of the recommendation API (CONTRACT.md section 5), with models trained on 60 villagers to stay fast."""
import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from api.service import RecoService
from evaluation import load_catalog, load_orders, load_users

ROUTES = ["popular", "usual", "buy-it-again", "for-you"]


@pytest.fixture(scope="module")
def service():
	orders = load_orders()
	return RecoService(orders[orders["user_id"].isin(sorted(orders["user_id"].unique())[:60])], load_catalog(), load_users())


@pytest.fixture(scope="module")
def client(service):
	return TestClient(create_app(lambda: service, background=False))


def get(client, route, **params):
	return client.get(f"/recommendations/{route}", params=params)


def new_villager(client, villager_id, **preferences):
	client.post("/villagers", json={"villager_id": villager_id})
	return client.put(f"/villagers/{villager_id}/preferences", json=preferences)


def test_model_not_loaded_and_internal_error():
	def broken():
		raise RuntimeError("data missing")

	assert TestClient(create_app(broken, background=False)).get("/health").json()["status"] == "error"
	r = get(TestClient(create_app(broken, background=False)), "usual", villager_id="V-0001")
	assert r.status_code == 503 and r.json()["error"] == "model_not_loaded"

	class Bug:
		def popular(self, *args):
			raise KeyError("boom")

	r = get(TestClient(create_app(Bug, background=False), raise_server_exceptions=False), "popular")
	assert r.status_code == 500 and r.json()["error"] == "internal_error"


def test_response_shape(client):
	body = get(client, "usual", villager_id="V-0001").json()
	assert set(body) == {"request_id", "feature", "villager_id", "status", "items", "model_version"}
	assert (body["feature"], body["status"], body["model_version"]) == ("usual", "ok", "usual-0.1")
	scores = [item["score"] for item in body["items"]]
	assert len(scores) == 5 and scores[0] == 1.0 and scores == sorted(scores, reverse=True)
	assert all(item["reason"] for item in body["items"])


@pytest.mark.parametrize("limit, status", [(1, 200), (10, 200), (0, 400), (11, 400), ("abc", 400)])
def test_limit(client, limit, status):
	r = get(client, "for-you", villager_id="V-0001", limit=limit)
	assert r.status_code == status
	assert len(r.json()["items"]) == limit if status == 200 else r.json()["error"] == "invalid_parameter"


def test_errors(client):
	assert get(client, "usual", villager_id="V-GHOST").json()["error"] == "unknown_villager"
	assert get(client, "usual").status_code == 400
	assert get(client, "similar", product_id="FS-9999").json()["error"] == "unknown_product"
	assert client.get("/nothing").json()["error"] == "unknown_endpoint"
	assert client.post("/recommendations/rerank", content="not json").status_code == 400


def test_never_unsafe_or_out_of_stock(client, service):
	allergic = [v for v in sorted(service.history) if service.allergens.villager_allergens[v]][:10]
	assert allergic
	for v in allergic:
		for route in ROUTES:
			for item in get(client, route, villager_id=v, limit=10).json()["items"]:
				assert service.allergens.is_safe(v, item["product_id"]) and service.in_stock[item["product_id"]]


def test_buy_it_again_only_bought_products(client, service):
	bought = set(service.orders.loc[service.orders["user_id"] == "V-0001", "product_id"])
	items = get(client, "buy-it-again", villager_id="V-0001", limit=10).json()["items"]
	assert items and {item["product_id"] for item in items} <= bought


def test_buy_it_again_stays_quiet_when_unsure(client, service, monkeypatch):
	items = get(client, "buy-it-again", villager_id="V-0001", limit=10).json()["items"]
	assert all(item["score"] >= service.buy_again.min_probability == 0.5 for item in items)
	monkeypatch.setitem(service.buy_again.user_ranking, "V-0001", [])  # no product above the threshold
	body = get(client, "buy-it-again", villager_id="V-0001").json()
	assert body["status"] == "empty_low_confidence" and body["items"] == []


def test_new_villager(client):
	assert client.post("/villagers", json={"villager_id": "V-NEW"}).status_code == 201
	assert client.post("/villagers", json={"villager_id": "V-NEW"}).status_code == 200
	uuid = "3f2b8c1e-9a4d-4e7f-b2c6-1d8e5a7f9c03"  # ids from the Web team work too
	assert client.post("/villagers", json={"villager_id": uuid}).status_code == 201
	assert get(client, "for-you", villager_id=uuid).json()["status"] == "fallback_popular"
	for bad in ("", 42, None):
		assert client.post("/villagers", json={"villager_id": bad}).status_code == 400
	usual = get(client, "usual", villager_id="V-NEW").json()
	assert usual["status"] == "fallback_popular" and len(usual["items"]) == 5
	again = get(client, "buy-it-again", villager_id="V-NEW").json()
	assert again["status"] == "empty_not_enough_history" and again["items"] == []


def test_preferences(client, service):
	assert new_villager(client, "V-NOCONSENT", personalization_consent=False).status_code == 200
	for route in ROUTES[1:]:
		assert get(client, route, villager_id="V-NOCONSENT").json()["status"] == "fallback_popular"
	assert new_villager(client, "V-MILK", allergens=["milk"], max_suggestions=3).json()["allergens"] == ["milk"]
	items = get(client, "popular", villager_id="V-MILK").json()["items"]
	assert len(items) == 3 and all(service.allergens.is_safe("V-MILK", i["product_id"]) for i in items)
	for bad in ({"diets": ["carnivore"]}, {"allergens": ["chocolate"]}, {"max_suggestions": 50}):
		assert client.put("/villagers/V-MILK/preferences", json=bad).status_code == 400


def test_similar_and_replace(client, service):
	product = service.catalog["id"].iloc[0]
	similar = get(client, "similar", product_id=product).json()
	assert similar["feature"] == "similar" and len(similar["items"]) == 5
	assert product not in {item["product_id"] for item in similar["items"]}
	assert get(client, "similar", product_id=product, context="out_of_stock").json()["feature"] == "replace"
	assert get(client, "similar", product_id=product, reason="allergen").json()["feature"] == "replace"
	assert get(client, "similar", product_id=product, context="cheaper").status_code == 400


def test_diets(client, service):
	new_villager(client, "V-VEGAN", diets=["vegan"])
	for product in service.catalog["id"].iloc[:20]:
		for item in get(client, "similar", product_id=product, villager_id="V-VEGAN").json()["items"]:
			assert "vegan" in service.labels[item["product_id"]]
	new_villager(client, "V-VEGETARIAN", diets=["vegetarian"])
	in_stock = service.catalog[service.catalog["stock"] > 0]
	assert service._keep("V-VEGETARIAN", in_stock.loc[in_stock["labels"] == "vegan", "id"].iloc[0], diet_filter=True)
	assert not service._keep("V-VEGETARIAN", in_stock.loc[in_stock["labels"] == "", "id"].iloc[0], diet_filter=True)


def test_rerank_puts_usual_products_first(client, service):
	usual = service.usual_model.user_ranking["V-0001"]
	others = [p for p in service.catalog["id"] if p not in usual][:3]
	body = client.post("/recommendations/rerank", json={"villager_id": "V-0001", "product_ids": others + usual[1::-1]}).json()
	assert body["product_ids"] == usual[:2] + others
	assert client.post("/recommendations/rerank", json={"villager_id": "V-0001", "product_ids": ["FS-9999"]}).status_code == 404


def test_delete_villager(client, service):
	v = sorted(service.history)[-1]  # not used by the other tests
	assert client.delete(f"/villagers/{v}").status_code == 204
	assert get(client, "usual", villager_id=v).json()["error"] == "unknown_villager"
	client.post("/villagers", json={"villager_id": v})
	assert get(client, "buy-it-again", villager_id=v).json()["status"] == "empty_not_enough_history"


def test_events(client, service):
	top = get(client, "popular").json()["items"][0]["product_id"]
	event = {"event_id": "e-1", "type": "stock_changed", "timestamp": "2026-12-03T10:00:00Z", "payload": {"product_id": top, "in_stock": False}}
	bad = {"event_id": "e-2", "type": "teleport", "timestamp": "2026-12-03T10:00:00Z", "payload": {}}
	odd = {"event_id": "e-3", "type": ["search"], "timestamp": "2026-12-03T10:00:00Z", "payload": {}}
	r = client.post("/events", json={"events": [event, event, bad, odd]})
	assert r.status_code == 202
	assert r.json()["accepted"] == 2 and [e["event_id"] for e in r.json()["rejected"]] == ["e-2", "e-3"]
	assert r.json()["rejected"][0]["reason"] == "unknown event type teleport"
	assert top not in {item["product_id"] for item in get(client, "popular", limit=10).json()["items"]}
	service.in_stock[top] = True  # back in stock for the other tests
	client.post("/events", json={"events": [event]})
	assert service.in_stock[top]  # an event already received is not applied again
	assert client.post("/events", json={"no": "events"}).status_code == 400


def test_docs_show_bodies_and_responses(client):
	spec = client.get("/openapi.json").json()
	rerank = spec["paths"]["/recommendations/rerank"]["post"]
	assert rerank["requestBody"]["content"]["application/json"]["schema"]["$ref"].endswith("/RerankRequest")
	assert rerank["responses"]["200"]["content"]["application/json"]["schema"]["$ref"].endswith("/Reranked")
	assert all("422" not in operation["responses"] for path in spec["paths"].values() for operation in path.values())

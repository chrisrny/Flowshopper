from .Globals import *;
from . import Type;


import datetime;
import httpx;
import uuid;








FEATURES: dict[str, Type.RECO_FEATURE] = {
	"popular": "POPULAR",
	"cold_start": "POPULAR",
	"usual": "USUAL",
	"buy_it_again": "BUY_IT_AGAIN",
	"for_you": "FOR_YOU",
	"similar": "SIMILAR",
	"replace": "SIMILAR"
};

SOURCES: dict[str, str] = {
	"POPULAR": "popular",
	"USUAL": "usual",
	"BUY_IT_AGAIN": "buy_it_again",
	"FOR_YOU": "for_you",
	"SIMILAR": "similar"
};

HOME: dict[str, str] = {
	"MOST_BOUGHT_ISLAND": "popular",
	"MOST_BOUGHT_VILLAGER": "usual",
	"BUY_IT_AGAIN": "buy-it-again",
	"FOR_YOU": "for-you"
};








class Reco:
	@staticmethod
	def call(METHOD: str, PATH: str, TIMEOUT: float = ENV.RECO_TIMEOUT, **KWARGS: Any) -> httpx.Response | None:
		try:
			RESPONSE: httpx.Response = httpx.request(METHOD, f"http://{ENV.RECO_DOCKER}{PATH}", timeout=TIMEOUT, **KWARGS);
			if (RESPONSE.status_code >= 400):
				MESSAGE: str = "[No message]";
				try: MESSAGE = RESPONSE.json()["message"];
				except Exception: pass;
				Log.bad(f"RECO {METHOD} {PATH} returned {RESPONSE.status_code}: {MESSAGE}", "RECO");
			return RESPONSE;
		except Exception as E:
			Log.bad(f"RECO {METHOD} {PATH} failed: {E}", "RECO");
			return None;



	@staticmethod
	def unknown(RESPONSE: httpx.Response | None) -> bool:
		if (not RESPONSE or RESPONSE.status_code != 404): return False;
		try: return RESPONSE.json().get("error") == "unknown_villager";
		except Exception: return False;



	@staticmethod
	def declare(UJSON: Type.Data.User) -> None:
		Reco.call("POST", "/villagers", json={"villager_id": UJSON["ID"]});
		Reco.preferences(UJSON);



	@staticmethod
	def preferences(UJSON: Type.Data.User) -> None:
		Reco.call("PUT", f"/villagers/{UJSON['ID']}/preferences", json={
			"diets": UJSON["Diets"],
			"allergens": UJSON["Allergies"],
			"favorite_categories": UJSON["Categories"],
			"personalization_consent": UJSON["Consent_Personalization"]
		});



	@staticmethod
	def delete(UID: str) -> None:
		Reco.call("DELETE", f"/villagers/{UID}");



	@staticmethod
	def get(UJSON: Type.Data.User | None, PATH: str, PARAMS: dict[str, str | int]) -> httpx.Response | None:
		if (UJSON): PARAMS = {**PARAMS, "villager_id": UJSON["ID"]};
		RESPONSE: httpx.Response | None = Reco.call("GET", PATH, params=PARAMS);
		if (UJSON and Reco.unknown(RESPONSE)):
			Reco.declare(UJSON);
			RESPONSE = Reco.call("GET", PATH, params=PARAMS);
		return RESPONSE;



	@staticmethod
	def items(RESPONSE: httpx.Response | None, FEATURE: Type.RECO_FEATURE | None) -> list[Type.RecoEvent]:
		if (not RESPONSE or RESPONSE.status_code != 200): return [];
		BODY: dict[str, Any] = RESPONSE.json();
		TAG: Type.RECO_FEATURE | None = "POPULAR" if (BODY.get("status") == "fallback_popular") else FEATURES.get(BODY.get("feature", ""), FEATURE);
		return [
			{
				"Data": ITEM["product_id"],
				"Reason": ITEM.get("reason"),
				"Feature": TAG
			}
			for ITEM in BODY.get("items", [])
		];



	@staticmethod
	def recommendations(UJSON: Type.Data.User) -> Type.Response.Recommendations:
		return cast(Type.Response.Recommendations, {
			KEY: Reco.items(Reco.get(UJSON, f"/recommendations/{ROUTE}", {"limit": ENV.RECO_LIMIT}), FEATURES[ROUTE.replace("-", "_")])
			for KEY, ROUTE in HOME.items()
		});



	@staticmethod
	def similar(UJSON: Type.Data.User | None, ID: str) -> list[Type.RecoEvent]:
		return Reco.items(Reco.get(UJSON, "/recommendations/similar", {"product_id": ID, "limit": ENV.RECO_LIMIT}), "SIMILAR");



	@staticmethod
	def event(UJSON: Type.Data.User, EVENT: Type.Request.Telemetry) -> None:
		if (not UJSON["Consent_Personalization"]): return;
		FEATURE: str | None = SOURCES.get(EVENT["Feature"] or "");
		DATA: str = EVENT["Data"];
		match EVENT["Event"]:
			case "CART_ADD": TYPE, PAYLOAD = "add_to_cart", {"product_id": DATA, "quantity": 1, "source": FEATURE or "none"};
			case "CART_REMOVE": TYPE, PAYLOAD = "remove_from_cart", {"product_id": DATA, "quantity": 1};
			case "SEARCH": TYPE, PAYLOAD = "search", {"query": DATA, "result_product_ids": []};
			case "CLICK_ARTICLE": TYPE, PAYLOAD = "product_view", {"product_id": DATA, "source": FEATURE or "none"};
			case "CLICK_RECOMMEND": TYPE, PAYLOAD = "reco_clicked", {"feature": FEATURE or "popular", "request_id": "r-web", "product_id": DATA, "rank": 1};
			case "DISMISS": TYPE, PAYLOAD = "reco_dismissed", {"feature": FEATURE or "popular", "request_id": "r-web", "product_id": DATA};
			case _: return;
		NOW: str = datetime.datetime.now(datetime.timezone.utc).isoformat();
		Reco.call("POST", "/events", json={
			"batch_id": f"b-web-{uuid.uuid4().hex}",
			"sent_at": NOW,
			"simulated": False,
			"events": [{
				"event_id": f"e-web-{uuid.uuid4().hex}",
				"type": TYPE,
				"villager_id": UJSON["ID"],
				"timestamp": NOW,
				"payload": PAYLOAD
			}]
		});

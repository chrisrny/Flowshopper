# User Routes
from ...Globals import *;
from ... import Auth;
from ... import Data;
from ... import Type;


import datetime;
import httpx;
import uuid;


RECO_FEATURES: dict[str, str] = {"POPULAR": "popular", "USUAL": "usual", "BUY_IT_AGAIN": "buy_it_again", "FOR_YOU": "for_you", "SIMILAR": "similar"};








@API.post("/v1/telemetry")
def restTelemetry(EVENT: Type.Request.Telemetry, TOKEN: str = fastapi.Header(alias="Authorization")) -> Type.Response.User:
	""" Get basic user information. """
	uJSON: Type.Data.User = Auth.JWT.verify(TOKEN);

	uJSON["Telemetry"][EVENT['Event']].append({
		"Data": EVENT["Data"],
		"Feature": EVENT["Feature"]
	});
	# Once again, no validation needed thanks to FastAPI


	# RECO SYSTEM - EVENT JANK
	Feature: str | None = RECO_FEATURES.get(EVENT["Feature"]) if (EVENT["Feature"]) else None;
	if (not uJSON.get("Consent_Personalization", False)): Log.info(f"{uJSON['ID']} did not allow personalization, event not sent to Reco.");
	elif (EVENT["Event"] in ("CLICK_RECOMMEND", "DISMISS") and not Feature): Log.warn(f"{EVENT['Event']} without a feature, event not sent to Reco.");
	else:
		Log.info(f"Sending event to Reco...");
		try:
			Reco_Body: dict[str, Any] = {
				"event_id": uuid.uuid4().hex, # Not sure why this is my job to do that
				"type": None, # Needs to be set after
				"villager_id": uJSON['ID'],
				"timestamp": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), # Again, reco spaghetti
				"payload": {} # To be set after
			};

			match(EVENT["Event"]):
				case "CART_ADD":
					Reco_Body["type"] = "add_to_cart";
					Reco_Body["payload"] = {
						"product_id": EVENT["Data"],
						"quantity": 1, # TODO: `Type.Request.Telemetry` does not support adding more than 1 information, too bad!
						"source": Feature or "none"
					};
				case "CART_REMOVE":
					Reco_Body["type"] = "remove_from_cart";
					Reco_Body["payload"] = {
						"product_id": EVENT["Data"],
						"quantity": 1 # TODO: `Type.Request.Telemetry` does not support adding more than 1 information, too bad!
					};
				case "SEARCH":
					Reco_Body["type"] = "search";
					Reco_Body["payload"] = {
						"query": EVENT["Data"],
						"result_product_ids": [] # TODO: We also do NOT have these handled, too bad!
					};
				case "CLICK_RECOMMEND":
					Reco_Body["type"] = "reco_clicked";
					Reco_Body["payload"] = {
						"product_id": EVENT["Data"],
						"feature": Feature,
						"rank": 1, # TODO: Unhandled by `Type.Request.Telemetry`, too bad!
						"request_id": uuid.uuid4().hex # TODO: Unhandled by `Type.Request.Telemetry` and I don't think we EVER save this data anywhere, too bad!
					};
				case "CLICK_ARTICLE":
					Reco_Body["type"] = "product_view";
					Reco_Body["payload"] = {
						"product_id": EVENT["Data"],
						"source": Feature or "none"
					};
				case "DISMISS":
					Reco_Body["type"] = "reco_dismissed";
					Reco_Body["payload"] = {
						"product_id": EVENT["Data"],
						"feature": Feature,
						"request_id": uuid.uuid4().hex # TODO: Unhandled by `Type.Request.Telemetry` and I don't think we EVER save this data anywhere, too bad!
					};

			RECO: httpx.Response = httpx.post(f"http://{ENV.RECO_DOCKER}/events", json={"events": [Reco_Body]}, timeout=2);
			if (RECO.status_code != 202):
				Error: str = "[Internal Server Error]";
				try: Error = RECO.json()["message"];
				except: pass;
				raise Exception(f"RECO returned {RECO.status_code}: {Error}");
			elif (RECO.json()["rejected"]): raise Exception(f"RECO rejected the event: {RECO.json()['rejected'][0]['reason']}");
			else: Log.ok();
		except Exception as E: Log.exception(E);


	Data.User.write(uJSON["ID"], uJSON);

	return uJSON;
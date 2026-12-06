# User Routes
from ...Globals import *;
from ... import Auth;
from ... import Data;
from ... import Type;


import httpx;
import uuid;
import os;








@API.get("/v1/user/info")
def restUserInfo(TOKEN: str = fastapi.Header(alias="Authorization")) -> Type.Response.User:
	""" Get basic user information. """
	uJSON: Type.Data.User = Auth.JWT.verify(TOKEN);
	del uJSON["Telemetry"]; # type: ignore

	return uJSON;



@API.get("/v1/user/data")
def restUserData(TOKEN: str = fastapi.Header(alias="Authorization")) -> Type.Data.User:
	""" Get all user information. """
	UJSON: Type.Data.User = Auth.JWT.verify(TOKEN);
	return UJSON;





@API.put("/v1/user/info")
def restUserEdit(DATA: Type.Request.User, TOKEN: str = fastapi.Header(alias="Authorization")) -> fastapi.Response:
	""" Edit user information. """
	uJSON: Type.Data.User = Auth.JWT.verify(TOKEN);
	Log.info(f"{uJSON['ID']} is editing their account...");

	# FastAPI is goated and we can blindly trust `DATA` because it already is verified and sanitized.
	uJSON["Diets"] = DATA["Diets"];
	uJSON["Allergies"] = DATA["Allergies"];
	uJSON["Categories"] = DATA["Categories"];
	uJSON["Consent_Personalization"] = DATA["Consent_Personalization"];
	uJSON["Consent_Analytics"] = DATA["Consent_Analytics"];

	Data.User.write(uJSON["ID"], uJSON);
	Log.ok();

	# RECO SYSTEM
	Log.info(f"Editing villager in Reco...");
	try:
		RECO: httpx.Response = httpx.post(
			f"http://{ENV.RECO_DOCKER}/villagers/{uJSON['ID']}/preferences",
			json={
				"diets": uJSON["Diets"],
				"allergens": uJSON["Diets"],
				"favorite_categories": uJSON["Categories"],
				"personalization_consent": uJSON["Consent_Personalization"],
				"max_suggestions": 5 # I don't recall this being communicated as needed to be handled by us the Web team, I'm leaving this hardcoded as 5 like written in the AI FastAPI docs
			}
		);
		if (RECO.status_code != 200):
			Error: str = "[Internal Server Error]";
			try: Error = RECO.json()["message"];
			except: pass;
			raise Exception(f"RECO returned {RECO.status_code}: {Error}");
		else: Log.ok();
	except Exception as E: Log.exception(E);


	return fastapi.Response(status_code=200);



@API.delete("/v1/user")
def restUserDelete(TOKEN: str = fastapi.Header(alias="Authorization")) -> fastapi.Response:
	""" Delete all user information. """
	UJSON: Type.Data.User = Auth.JWT.verify(TOKEN);
	Log.warn(f"Deleting all information about {UJSON['ID']}...");

	for OID in UJSON["Orders"]:
		p: str = f"Data/Orders/{OID}.json";
		Log.info(f"Deleting Order {OID}...");
		if (File.exists(p)):
			try: os.remove(p); Log.ok();
			except Exception as E: Log.exception(E);

	try: os.remove(f"Data/Users/{UJSON['ID']}.json"); Log.ok();
	except Exception as E: Log.exception(E);


	# RECO SYSTEM
	Log.info(f"Removing villager in Reco...");
	try:
		RECO: httpx.Response = httpx.delete(
			f"http://{ENV.RECO_DOCKER}/villagers/{UJSON['ID']}"
		);
		if (RECO.status_code != 204):
			Error: str = "[Internal Server Error]";
			try: Error = RECO.json()["message"];
			except: pass;
			raise Exception(f"RECO returned {RECO.status_code}: {Error}");
		else: Log.ok();
	except Exception as E: Log.exception(E);


	return fastapi.Response(status_code=204);



@API.post("/v1/user/login")
def restUserLogin(DATA: Type.Request.UserLogin) -> Type.Response.String:
	""" Log into an user. """
	if (not File.exists(f"Data/Users/{DATA['ID']}.json")): raise ExceptionAPI(404, f"User of ID \"{DATA['ID']}\" does not exist!");

	Log.info(f"{DATA['ID']} logged on.");
	return {
		"error": False,
		"data": Auth.JWT.create(DATA["ID"])
	};



@API.post("/v1/user/register")
def restUserRegister() -> Type.Response.String:
	""" Create a user. """
	UID: str = uuid.uuid4().hex;

	File.writeJSON(f"Data/Users/{UID}.json", {
		"ID": UID,
		"Diets": [],
		"Allergies": [],
		"Categories": [],
		"Orders": [],
		"Consent_Personalization": True,
		"Consent_Analytics": True,
		"Telemetry": {
			"CART_ADD": [],
			"CART_REMOVE": [],
			"SEARCH": [],
			"CLICK_RECOMMEND": [],
			"CLICK_ARTICLE": [],
			"DISMISS": []
		}
	});


	# RECO SYSTEM
	Log.info(f"Adding villager to Reco...");
	try:
		RECO: httpx.Response = httpx.post(
			f"http://{ENV.RECO_DOCKER}/villagers",
			json={"villager_id": UID}
		);
		if (RECO.status_code not in [200, 201]):
			Error: str = "[Internal Server Error]";
			try: Error = RECO.json()["message"];
			except: pass;
			raise Exception(f"RECO returned {RECO.status_code}: {Error}");
		else: Log.ok();
	except Exception as E: Log.exception(E);


	return restUserLogin({
		"ID": UID
	});

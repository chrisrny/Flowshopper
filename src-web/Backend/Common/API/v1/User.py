# User Routes
from ...Globals import *;
from ... import Auth;
from ... import Data;
from ... import Type;
from ...Reco import Reco;


import os;
import uuid;








@API.get("/v1/user/info")
def restUserInfo(TOKEN: str = fastapi.Header(alias="Authorization")) -> Type.Response.User:
	""" Get basic user information. """
	uJSON: Type.Data.User = Auth.JWT.verify(TOKEN);
	uJSON.pop("Telemetry", None); # type: ignore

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
	Reco.preferences(uJSON);
	Log.ok();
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

	Reco.delete(UJSON["ID"]);

	return fastapi.Response(status_code=204);



@API.post("/v1/user/login")
def restUserLogin(DATA: Type.Request.UserLogin) -> Type.Response.String:
	""" Log into an user. """
	UJSON: Type.Data.User | None = Data.User.read(DATA["ID"]);
	if (not UJSON): raise ExceptionAPI(404, f"User of ID \"{DATA['ID']}\" does not exist!");

	Reco.declare(UJSON);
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

	return restUserLogin({
		"ID": UID
	});

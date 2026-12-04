# User Routes
from ...Globals import *;
from ... import Auth;
from ... import Data;
from ... import Type;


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

	return fastapi.Response(status_code=204);
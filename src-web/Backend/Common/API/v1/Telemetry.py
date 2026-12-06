# User Routes
from ...Globals import *;
from ... import Auth;
from ... import Data;
from ... import Type;


import datetime;
import httpx;
import uuid;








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
	Log.info(f"Sending event to Reco...");
	try:
		Reco_Body: dict[str, Any] = {
			"event_id": uuid.uuid4().hex, # Not sure why this is my job to do that
			"type": None, # Needs to be set after
			"villager_id": uJSON['ID'],
			"timestamp": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), # Again, reco spaghetti
			"payload": {} # To be set after
		};

		RECO: httpx.Response = httpx.post(f"http://{ENV.RECO_DOCKER}/event", json=Reco_Body);
		if (RECO.status_code != 202):
			Error: str = "[Internal Server Error]";
			try: Error = RECO.json()["message"];
			except: pass;
			raise Exception(f"RECO returned {RECO.status_code}: {Error}");
		else: Log.ok();
	except Exception as E: Log.exception(E);


	Data.User.write(uJSON["ID"], uJSON);

	return uJSON;
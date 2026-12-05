# User Routes
from ...Globals import *;
from ... import Auth;
from ... import Data;
from ... import Type;








@API.post("/v1/telemetry")
def restTelemetry(EVENT: Type.Request.Telemetry, TOKEN: str = fastapi.Header(alias="Authorization")) -> Type.Response.User:
	""" Get basic user information. """
	uJSON: Type.Data.User = Auth.JWT.verify(TOKEN);

	uJSON["Telemetry"][EVENT['Event']].append({
		"Data": EVENT["Data"],
		"Feature": EVENT["Feature"]
	});
	# Once again, no validation needed thanks to FastAPI

	Data.User.write(uJSON["ID"], uJSON);

	return uJSON;
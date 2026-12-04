# User Routes
from ...Globals import *;
from ... import Auth;
from ... import Data;
from ... import Type;








@API.get("/v1/user/info")
def restUserInfo(TOKEN: str = fastapi.Header(alias="Authorization")) -> Type.Response.User:
	""" Get basic user information. """
	uJSON: Type.Data.User = Auth.JWT.verify(TOKEN);
	del uJSON["Telemetry"]; # type: ignore

	return uJSON;



@API.get("/v1/user/data")
def restUserData(TOKEN: str = fastapi.Header(alias="Authorization")) -> Type.Data.User:
	""" Get all user information. """
	uJSON: Type.Data.User = Auth.JWT.verify(TOKEN);
	return uJSON;
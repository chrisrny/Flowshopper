# User Routes
from ...Globals import *;
from ... import Auth;
from ... import Data;
from ... import Type;








@API.get("/v1/order/{ID}")
def restUserInfo(ID: str, TOKEN: str = fastapi.Header(alias="Authorization")) -> Type.Data.Order:
	""" Get basic user information. """
	UJSON: Type.Data.User = Auth.JWT.verify(TOKEN);

	Order: Type.Data.Order | None = Data.Order.read(ID);
	if (not Order): raise ExceptionAPI(404, f"Order of ID \"{ID}\" was not found!");
	if (Order["UID"] != UJSON["ID"]): raise ExceptionAPI(403, "You do not have permissions to see this order!");

	return cast(Type.Data.Order, Order);
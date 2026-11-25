from ...Globals import *;
from ... import Type;








@API.get("/")
def restRoot() -> App.Type.Dictionary:
	""" Returns basic information about the server's software (`App.tsna`). """
	return App.info();



@API.get("/test/exception")
def restException() -> Type.Response.Error:
	""" API Exception Test """
	raise ExceptionAPI(500, "This is a test exception and should properly return in an Error Response Format this message properly.");
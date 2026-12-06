#from . import Type;


from TSN_Abstracter import *;

import fastapi, fastapi.responses;
from pydantic import BaseModel, Field;
import dotenv, os;








dotenv.load_dotenv();



class ENV:
	""" Environment variables that are not critical to security. 
	
	`ENV.read([KEY], [DEFAULT])` can be used to read more critical variables that shouldn't be stored in memory.
	"""
	ROOT_PATH: str = os.getenv("ROOT_PATH", "/");
	JWT_EXPIRE: int = int(os.getenv("JWT_EXPIRE", 60)) * Time.Unix.MINUTE;
	RECO_DOCKER: str = os.getenv("RECO_DOCKER", "reco:8000"); # Used to access the Reco docker
	RECO_TIMEOUT: float = float(os.getenv("RECO_TIMEOUT", 0.5));
	RECO_LIMIT: int = int(os.getenv("RECO_LIMIT", 10));



	@staticmethod
	def read(KEY: str, DEFAULT: Any = None) -> str:
		""" This function can, and SHOULD be used to read more critical variables that shouldn't be stored in memory."""
		return os.getenv(KEY, DEFAULT);








class ExceptionAPI(Exception):
	""" Exception class to raise for API Errors. """
	def __init__(self, HTTP_CODE: int = 500, *args: object) -> None:
		self.HTTP_CODE: int = HTTP_CODE;
		super().__init__(*args);








API: fastapi.FastAPI = fastapi.FastAPI(
	title=App.Name,
	description=App.Description,
	version=App.version(),
	root_path=ENV.ROOT_PATH
);





@API.middleware("http")
async def exceptionHandler(REQUEST: fastapi.Request, FUNC: Callable[..., Any]) -> fastapi.Response:
	Log.info(f"{REQUEST.client.host}:{REQUEST.client.port} → {REQUEST.method} {REQUEST.url}...", "API") # pyright: ignore[reportOptionalMemberAccess]
	try:
		RESPONSE: fastapi.Response = await FUNC(REQUEST);
		Log.ok(str(RESPONSE.status_code), "API")
	except ExceptionAPI as E:
		Log.bad(f"{E.HTTP_CODE} → {E}", "API");
		return fastapi.responses.JSONResponse({
			"error": True,
			"data": str(E)
		}, E.HTTP_CODE);
	return RESPONSE;










__all__: list[str] = [
	# TSNA Exports
	"App", "Deco", "Config", "File", "Log", "Multi", "Number", "Safe", "TSNDL", "String", "Time",
	"TSNA",
	"Any", "Literal", "Optional", "NotRequired", "TypedDict", "Callable",
	"unix_t",
	"assert_type", "cast",
	# Kaiju Exports
	"API", "ENV", "ExceptionAPI",
	"fastapi", "BaseModel", "Field"
];
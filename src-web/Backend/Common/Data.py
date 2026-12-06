from .Globals import *;
from . import Type;








TELEMETRY_EVENTS: tuple[str, ...] = ("CART_ADD", "CART_REMOVE", "SEARCH", "CLICK_RECOMMEND", "CLICK_ARTICLE", "DISMISS");








class User:
	@staticmethod
	def complete(UJSON: dict[str, Any]) -> Type.Data.User:
		UJSON.setdefault("Diets", []);
		UJSON.setdefault("Allergies", []);
		UJSON.setdefault("Categories", []);
		UJSON.setdefault("Orders", []);
		UJSON.setdefault("Consent_Personalization", False);
		UJSON.setdefault("Consent_Analytics", False);
		TELEMETRY: dict[str, Any] = UJSON.setdefault("Telemetry", {});
		for EVENT in TELEMETRY_EVENTS: TELEMETRY.setdefault(EVENT, []);
		return cast(Type.Data.User, UJSON);



	@staticmethod
	def read(UID: str) -> Type.Data.User | None:
		PATH: str = f"Data/Users/{UID}.json";
		if (not File.exists(PATH)): return None;
		return User.complete(File.readJSON(PATH));



	@staticmethod
	def write(UID: str, Data: Type.Data.User) -> bool:
		Data["ID"] = UID; # Sanity Check
		return File.writeJSON(f"Data/Users/{UID}.json", Data);





class Order:
	@staticmethod
	def read(OID: str) -> Type.Data.Order | None:
		PATH: str = f"Data/Orders/{OID}.json";
		if (not File.exists(PATH)): return None;
		return cast(Type.Data.Order, File.readJSON(PATH));



	@staticmethod
	def write(OID: str, DATA: Type.Data.Order) -> bool:
		return File.writeJSON(f"Data/Orders/{OID}.json", DATA);
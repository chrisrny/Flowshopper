from .Globals import *;
from . import Type;








class User:
	@staticmethod
	def read(UID: str) -> Type.Data.User | None:
		PATH: str = f"Data/Users/{UID}.json";
		if (not File.exists(PATH)): return None;
		return cast(Type.Data.User, File.readJSON(PATH));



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
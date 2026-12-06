from .Globals import *;
from . import Type;


import jwt;







class JWT:
	@staticmethod
	def create(UUID: str) -> str:
		return jwt.encode(
			payload={
				"iss": App.Codename,
				"iat": Time.Unix.now(),
				"exp": Time.Unix.now() + ENV.JWT_EXPIRE,
				"uuid": UUID
			},
			key=ENV.read("JWT_SECRET", "Default_Secret"),
			algorithm="HS256"
		);



	@staticmethod
	def verify(JWT: str) -> Type.Data.User:
		""" Returns the user's data if valid token """
		try:
			Token: dict[str, Any] = jwt.decode(
				jwt=JWT,
				key=ENV.read("JWT_SECRET", "Default_Secret"),
				algorithms=["HS256"]
			);

			if ("iss" not in Token.keys()): raise ExceptionAPI(400, "Invalid Token, `iss` key was not found inside the token!");
			if ("iat" not in Token.keys()): raise ExceptionAPI(400, "Invalid Token, `iat` key was not found inside the token!");
			if ("exp" not in Token.keys()): raise ExceptionAPI(400, "Invalid Token, `exp` key was not found inside the token!");
			if ("uuid" not in Token.keys()): raise ExceptionAPI(400, "Invalid Token, `uuid` key was not found inside the token!");

			if (not isinstance(Token["iat"], int)): raise ExceptionAPI(400, "Invalid Token, `iat` key contains invalid data!");
			if (not isinstance(Token["exp"], int)): raise ExceptionAPI(400, "Invalid Token, `exp` key contains invalid data!");

			if (Token["iss"] != App.Codename): raise ExceptionAPI(400, "Token was issued by an invalid party.");
			if ((Token["exp"] - Token["iat"]) != ENV.JWT_EXPIRE): raise ExceptionAPI(400, "Outdated or invalid Token, an unexpected expiration value was found.");
			if (Time.Unix.now() > Token["exp"]): raise ExceptionAPI(400, "Token has expired, please log in again.");


			PATH: str = f"Data/Users/{Token['uuid']}.json";
			if (not File.exists(PATH)): raise ExceptionAPI(404, "User does not exist.");

			return cast(Type.Data.User, File.readJSON(PATH)); # Note: could probably use Data.User.read() instead
		except Exception as E: raise E;
from typing import Any, TypedDict, NotRequired, Literal, TypeAlias;








class Response:
	class Base(TypedDict):
		error: bool;
		data: Any;



	class Error(Base):
		""" Extension of `Type.Response.Base` specifically for error responses.  

		str → Error message (from usually `str(E)`)
		"""
		data: str;



	class Boolean(Base):
		""" Extension of `Type.Response.Base` specifically for responses determining whenever an action succeeded or not without causing an error. """
		data: bool;



	class String(Base):
		""" Extension of `Type.Response.Base` specifically for sending string responses.

		Use this to send JWT Tokens for example.
		"""
		data: str;








	class Paginated(TypedDict):
		""" Base `data` key TypedDict for paginated responses.  
		
		`page` → Current page  
		`page_total` → Total pages  
		`results` → Total amount of entries  

		`info` → Data, per row, must be replaced by an instanced version of `Paginated`.
		"""
		page: int;
		page_total: int;
		results: int;
		info: list[Any];
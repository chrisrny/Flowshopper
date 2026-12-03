from TSN_Abstracter import unix_t;
from typing import Any, TypedDict, NotRequired, Literal, TypeAlias;








# Use the `Unique[X].py` files under `/test/web/utils` in order to generate these Literals (with the exception of `NUTRISCORE` which is manual and a constant)
CATEGORY = Literal["Beverages", "Personal Care", "Pet", "Baby", "Food", "Household"];
SUBCATEGORY = Literal["Hair & Body", "Hygiene", "Bakery", "Fruits & Vegetables", "Juices & Smoothies", "Cleaning", "Baby", "Pet", "Oral Care", "Water & Soft Drinks", "Dairy & Eggs", "Pantry", "Paper & Kitchen", "Frozen", "Snacks & Sweets", "Meat & Fish"];
ALLERGEN = Literal["molluscs", "peanuts", "soy", "milk", "mustard", "sesame", "sulphites", "crustaceans", "celery", "eggs", "gluten", "fish", "nuts"];
DIET = Literal["gluten_free", "vegan", "vegetarian"];
NUTRISCORE = Literal["A", "B", "C", "D", "E"];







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





	class User_Info(TypedDict):
		ID: str; # Format V-XXXX but anything works since it looks up for a corresponding JSON file of that name
		Diets: list[DIET];
		Allergies: list[ALLERGEN];
		Categories: list[CATEGORY];
		Orders: list[str]; # Orders are in the format O-XXXXXX but anything works since it looks up for a corresponding JSON file of that name





	class Articles(Paginated):
		info: list[Data.Article];








class Data:
	class User(TypedDict):
		UUID: NotRequired[str]; # UUID stored in filename or inside JWT
		Name_First: str;
		Name_Last: str;
		Email: str;
		Password: str; # Note: NEVER sent by the server!
		Login_Last: unix_t;

	class Article(TypedDict): # Note: Item data is stored under `/flowshopper_resources/flowshopper_catalogue.csv`
		ID: str;
		Name: str;
		Brand: str;
		Category: CATEGORY;
		Subcategory: SUBCATEGORY;
		Description: str;
		Size: int;
		Unit: str;
		Price: int;
		Price_Unit: float
		Labels: list[str]; # NOTE: CSV has it stored separated by `|`
		Allergens: list[ALLERGEN]; # Ditto
		Stock: int;
		Energy: float; # KCAL
		Fat: float; # Grams
		Saturated: float; # Grams
		Sugars: float; # Grams
		Salt: float; # Grams
		Protein: float; # Grams
		Fiber: float; # Grams
		Nutriscore: NUTRISCORE;








class Request:
	class User_Register(TypedDict):
		Name_First: str;
		Name_Last: str;
		Email: str; # Maximumm 254 characters and must match regex
		Password: str; # Note: Received by the server as a SHA512 Hash, reject if string is not equal to 128 characters.
	class User_Login(TypedDict):
		Email: str;
		Password: str; # Note: Received by the server as a SHA512 Hash, reject if string is not equal to 128 characters.
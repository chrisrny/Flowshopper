from TSN_Abstracter import unix_t;
from typing import Any, TypedDict, Literal;








# Use the `Unique[X].py` files under `/test/web/utils` in order to generate these Literals (with the exception of `NUTRISCORE` which is manual and a constant)
CATEGORY = Literal["Beverages", "Personal Care", "Pet", "Baby", "Food", "Household"];
SUBCATEGORY = Literal["Hair & Body", "Hygiene", "Bakery", "Fruits & Vegetables", "Juices & Smoothies", "Cleaning", "Baby", "Pet", "Oral Care", "Water & Soft Drinks", "Dairy & Eggs", "Pantry", "Paper & Kitchen", "Frozen", "Snacks & Sweets", "Meat & Fish"];
ALLERGEN = Literal["molluscs", "peanuts", "soy", "milk", "mustard", "sesame", "sulphites", "crustaceans", "celery", "eggs", "gluten", "fish", "nuts"];
DIET = Literal["gluten_free", "vegan", "vegetarian"];
NUTRISCORE = Literal["A", "B", "C", "D", "E", None];

CATEGORY_LIST: list[CATEGORY] = ["Beverages", "Personal Care", "Pet", "Baby", "Food", "Household"];
SUBCATEGORY_LIST: list[SUBCATEGORY] = ["Hair & Body", "Hygiene", "Bakery", "Fruits & Vegetables", "Juices & Smoothies", "Cleaning", "Baby", "Pet", "Oral Care", "Water & Soft Drinks", "Dairy & Eggs", "Pantry", "Paper & Kitchen", "Frozen", "Snacks & Sweets", "Meat & Fish"];
ALLERGEN_LIST: list[ALLERGEN] = ["molluscs", "peanuts", "soy", "milk", "mustard", "sesame", "sulphites", "crustaceans", "celery", "eggs", "gluten", "fish", "nuts"];
DIET_LIST: list[DIET] = ["gluten_free", "vegan", "vegetarian"];
NUTRISCORE_LIST: list[NUTRISCORE] = ["A", "B", "C", "D", "E", None];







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





	class Articles(Paginated):
		info: list[Data.Article];



	class User(TypedDict):
		"""" Use this for `/v1/user/info` """
		ID: str; # Format V-XXXX but anything works since it looks up for a corresponding JSON file of that name
		Diets: list[DIET];
		Allergies: list[ALLERGEN];
		Categories: list[CATEGORY | SUBCATEGORY];
		Consent_Personalization: bool; # personalized suggestions + events sent to the recommendation service
		Consent_Analytics: bool; # product analytics



	class Recommendations(TypedDict):
		MOST_BOUGHT_ISLAND: list[RecoEvent];
		MOST_BOUGHT_VILLAGER: list[RecoEvent];
		BUY_IT_AGAIN: list[RecoEvent];
		FOR_YOU: list[RecoEvent];
		USUAL: list[RecoEvent];








class Data:
	class User(TypedDict): # TODO: Edit CONTRACT.md, there's an error, the top class is Response which is wrong.
		""" Use this for `/v1/user/data`, this is also what is stored locally """
		ID: str; # Format V-XXXX but anything works since it looks up for a corresponding JSON file of that name
		Diets: list[DIET];
		Allergies: list[ALLERGEN];
		Categories: list[CATEGORY | SUBCATEGORY];
		Orders: list[str]; # Orders are in the format O-XXXXXX but anything works since it looks up for a corresponding JSON file of that name
		Consent_Personalization: bool; # personalized suggestions + events sent to the recommendation service
		Consent_Analytics: bool; # product analytics
		Telemetry: Telemetry;



	class Order(TypedDict):
		ID: str;
		UID: str;
		Date: str; # Format YYYY-MM-DD
		Articles: dict[str, int]; # STR = Article ID | int = Quantity purchased




	class CatalogRow(TypedDict):
		"""
		Data from the CSV File itself.  
		ARRAYS ARE STRINGS BY DEFAULT, THEY NEED TO BE SPLIT WITH "|" !  
		NUMBERS ARE ALSO BY DEFAULT INTERPRETED AS STRINGS!
		"""
		id: str;
		name: str;
		brand: str;
		description: str;
		unit: str;
		category: str;
		subcategory: str;
		size: str;
		price_bells: str;
		unit_price_bells: str;
		unit_price_basis: str;
		labels: str;
		allergens: str;
		stock: str;
		energy_kcal: str | None;
		fat_g: str | None;
		saturated_fat_g: str | None;
		sugars_g: str | None;
		salt_g: str | None;
		protein_g: str | None;
		fiber_g: str | None;
		nutriscore: str;
		#category: list[CATEGORY];
		#subcategory: list[SUBCATEGORY];
		#size: int;
		#price_bells: float;
		#unit_price_bells: float;
		#unit_price_basis: float;
		#labels: list[DIET];
		#allergens: list[ALLERGEN];
		#stock: int;
		#energy_kcal: float | None;
		#fat_g: float | None;
		#saturated_fat_g: float | None;
		#sugars_g: float | None;
		#salt_g: float | None;
		#protein_g: float | None;
		#fiber_g: float | None;
		#nutriscore: NUTRISCORE;



	class Article(TypedDict): # Note: Item data is stored under `/flowshopper_resources/flowshopper_catalogue.csv`
		ID: str;
		Name: str;
		Brand: str;
		Category: CATEGORY;
		Subcategory: SUBCATEGORY;
		Description: str;
		Size: int;
		Unit: str;
		Price: float;
		Price_Unit: float;
		Labels: list[str]; # NOTE: CSV has it stored separated by `|`
		Allergens: list[ALLERGEN]; # Ditto
		Stock: int;
		Energy: float | None; # KCAL
		Fat: float | None; # Grams
		Saturated: float | None; # Grams
		Sugars: float | None; # Grams
		Salt: float | None; # Grams
		Protein: float | None; # Grams
		Fiber: float | None; # Grams
		Nutriscore: NUTRISCORE;
		Similar: list[RecoEvent]; # Other articles, received from reco system.








class Request:
	class User(TypedDict): # TODO: Edit CONTRACT.md, there's an error, the top class is Response which is wrong.
		Diets: list[DIET];
		Allergies: list[ALLERGEN];
		Categories: list[CATEGORY | SUBCATEGORY];
		Consent_Personalization: bool;
		Consent_Analytics: bool;



	class UserLogin(TypedDict):
		ID: str;



	class Telemetry(TypedDict):
		Event: Literal["CART_ADD", "CART_REMOVE", "SEARCH", "CLICK_RECOMMEND", "CLICK_ARTICLE", "DISMISS"];
		Data: str; # Either article id, or search query depending on value of Event.
		Feature: Literal["POPULAR", "USUAL", "BUY_IT_AGAIN", "FOR_YOU", "SIMILAR"] | None



	class Checkout(TypedDict):
		Articles: dict[str, int]; # Key Name correspond to article ID, Key Value corresponds to quantity.






class Telemetry(TypedDict):
	# Intermediate TypedDict
	CART_ADD: list[TeleEvent]; 
	CART_REMOVE: list[TeleEvent];
	SEARCH: list[TeleEvent];
	CLICK_RECOMMEND: list[TeleEvent];
	CLICK_ARTICLE: list[TeleEvent];
	DISMISS: list[TeleEvent];



class RecoEvent(TypedDict):
	Data: str; # Either article id, or search query depending on value of Event.
	Reason: str | None;
	Feature: Literal["POPULAR", "USUAL", "BUY_IT_AGAIN", "FOR_YOU", "SIMILAR"] | None;



class TeleEvent(TypedDict):
	Data: str; # Either article id, or search query depending on value of Event.
	Feature: Literal["POPULAR", "USUAL", "BUY_IT_AGAIN", "FOR_YOU", "SIMILAR"] | None;
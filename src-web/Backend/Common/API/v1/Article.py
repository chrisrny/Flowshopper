# User Routes
from ...Globals import *;
from ... import Auth;
from ... import Data;
from ... import Type;


import csv;








@API.get("/v1/article/{ID}")
def restArticle(ID: str, TOKEN: str | None = fastapi.Header(alias="Authorization", default="None")) -> Type.Data.Article:
	""" Get a singular article's information and other similar articles. """
	if (TOKEN): uJSON: Type.Data.User = Auth.JWT.verify(TOKEN);

	Row: Type.Data.Catalogue_Row | None = None;
	with open("Data/Catalogue.csv", newline="", encoding="UTF-8") as CSV:
		for R in csv.DictReader(CSV):
			R = cast(Type.Data.Catalogue_Row, R);
			if (R["id"] != ID): continue;
			Row = R;
			break;

	if (not Row): raise ExceptionAPI(404, f"Article of ID \"{ID}\" was not found!");

	return {
		"ID": ID,
		"Name": Row["name"],
		"Brand": Row["brand"],
		"Category": cast(Type.CATEGORY, Row["category"]),
		"Subcategory": cast(Type.SUBCATEGORY, Row["subcategory"]),
		"Description": Row["description"],
		"Size": int(Row["size"]),
		"Unit": Row["unit"],
		"Price": float(Row["price_bells"]),
		"Price_Unit": float(Row["unit_price_bells"]),
		"Labels": Row["labels"].split("|"),
		"Allergens": cast(list[Type.ALLERGEN], Row["allergens"].split("|")),
		"Stock": int(Row["stock"]),
		"Energy": float(Row["energy_kcal"]) if (Row["energy_kcal"]) else None,
		"Fat": float(Row["fat_g"]) if (Row["fat_g"]) else None,
		"Saturated": float(Row["saturated_fat_g"]) if (Row["saturated_fat_g"]) else None,
		"Sugars": float(Row["sugars_g"]) if (Row["sugars_g"]) else None,
		"Salt": float(Row["salt_g"]) if (Row["salt_g"]) else None,
		"Protein": float(Row["protein_g"]) if (Row["protein_g"]) else None,
		"Fiber": float(Row["fiber_g"]) if (Row["fiber_g"]) else None,
		"Nutriscore": cast(Type.NUTRISCORE, Row["nutriscore"]),
		"Similar": [] # TODO: Get similar articles according to Reco
	}; # This looks absolutely ridiculous and the worst part at the time of writing this comment, there isn't even any connection with the Reco system...
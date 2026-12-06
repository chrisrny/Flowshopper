# User Routes
from ...Globals import *;
from ... import Auth;
from ... import Data;
from ... import Type;


from typing import Annotated;

import csv;








def __processRow(R: Type.Data.Catalogue_Row) -> Type.Data.Article:
	# Having to process this every row very frequently is really bad... Too bad! No time to make it nice by converting the CSV into some other format that I think *may* be better!
	return {
		"ID": R["id"],
		"Name": R["name"],
		"Brand": R["brand"],
		"Category": cast(Type.CATEGORY, R["category"]),
		"Subcategory": cast(Type.SUBCATEGORY, R["subcategory"]),
		"Description": R["description"],
		"Size": int(R["size"]),
		"Unit": R["unit"],
		"Price": float(R["price_bells"]),
		"Price_Unit": float(R["unit_price_bells"]),
		"Labels": R["labels"].split("|"),
		"Allergens": cast(list[Type.ALLERGEN], R["allergens"].split("|")),
		"Stock": int(R["stock"]),
		"Energy": float(R["energy_kcal"]) if (R["energy_kcal"]) else None,
		"Fat": float(R["fat_g"]) if (R["fat_g"]) else None,
		"Saturated": float(R["saturated_fat_g"]) if (R["saturated_fat_g"]) else None,
		"Sugars": float(R["sugars_g"]) if (R["sugars_g"]) else None,
		"Salt": float(R["salt_g"]) if (R["salt_g"]) else None,
		"Protein": float(R["protein_g"]) if (R["protein_g"]) else None,
		"Fiber": float(R["fiber_g"]) if (R["fiber_g"]) else None,
		"Nutriscore": cast(Type.NUTRISCORE, R["nutriscore"]),
		"Similar": [] # This needs to be added in another way later.
	};








@API.get("/v1/article/{ID}")
def restArticle(ID: str, TOKEN: str | None = fastapi.Header(alias="Authorization", default="None")) -> Type.Data.Article:
	""" Get a singular article's information and other similar articles. """
	if (TOKEN): uJSON: Type.Data.User = Auth.JWT.verify(TOKEN);

	row: Type.Data.Catalogue_Row | None = None;
	with open("Data/Catalogue.csv", newline="", encoding="UTF-8") as CSV:
		for R in csv.DictReader(CSV):
			R = cast(Type.Data.Catalogue_Row, R);
			if (R["id"] != ID): continue;
			row = R;
			break;

	if (not row): raise ExceptionAPI(404, f"Article of ID \"{ID}\" was not found!");
	Article: Type.Data.Article = __processRow(row); del row;

	# TODO: Reco "similar article" System implementation
	...;

	return Article;





@API.get("/v1/articles")
def restArticles(
	PAGE: Annotated[str | None, fastapi.Query(alias="page")],
	SEARCH: Annotated[str | None, fastapi.Query(alias="search")],
	TOKEN: str | None = fastapi.Header(alias="Authorization", default="None")
) -> Type.Response.Articles:
	...;
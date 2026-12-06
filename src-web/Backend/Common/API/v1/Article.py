# User Routes
from ...Globals import *;
from ... import Auth;
from ... import Data;
from ... import Type;


from typing import Annotated;

import httpx;
import math;
import csv;








def __processRow(R: Type.Data.CatalogRow) -> Type.Data.Article:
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
		"Labels": [X for X in R["labels"].split("|") if X],
		"Allergens": cast(list[Type.ALLERGEN], [X for X in R["allergens"].split("|") if X]),
		"Stock": int(R["stock"]),
		"Energy": float(R["energy_kcal"]) if (R["energy_kcal"]) else None,
		"Fat": float(R["fat_g"]) if (R["fat_g"]) else None,
		"Saturated": float(R["saturated_fat_g"]) if (R["saturated_fat_g"]) else None,
		"Sugars": float(R["sugars_g"]) if (R["sugars_g"]) else None,
		"Salt": float(R["salt_g"]) if (R["salt_g"]) else None,
		"Protein": float(R["protein_g"]) if (R["protein_g"]) else None,
		"Fiber": float(R["fiber_g"]) if (R["fiber_g"]) else None,
		"Nutriscore": cast(Type.NUTRISCORE, R["nutriscore"] or None),
		"Similar": [] # This needs to be added in another way later.
	};








@API.get("/v1/article/{ID}")
def restArticle(ID: str, TOKEN: str | None = fastapi.Header(alias="Authorization", default=None)) -> Type.Data.Article:
	""" Get a singular article's information and other similar articles. """
	if (TOKEN): UJSON: Type.Data.User = Auth.JWT.verify(TOKEN);

	row: Type.Data.CatalogRow | None = None;
	with open("Data/Catalog.csv", newline="", encoding="UTF-8") as CSV:
		for R in csv.DictReader(CSV):
			R = cast(Type.Data.CatalogRow, R);
			if (R["id"] != ID): continue;
			row = R;
			break;

	if (not row): raise ExceptionAPI(404, f"Article of ID \"{ID}\" was not found!");
	Article: Type.Data.Article = __processRow(row); del row;

	# RECO SYSTEM
	Log.info(f"Acquiring similar articles to {ID}...");
	try:
		RECO: httpx.Response = httpx.get(f"http://{ENV.RECO_DOCKER}/recommendations/similar?product_id={ID}&limit=5" + f"&villager_id={UJSON['ID']}" if (TOKEN) else ""); # pyright: ignore[reportPossiblyUnboundVariable]
		if (RECO.status_code != 200):
			Error: str = "[Internal Server Error]";
			try: Error = RECO.json()["message"];
			except: pass;
			raise Exception(f"RECO returned {RECO.status_code}: {Error}");
		else:
			for ARTICLE in RECO.json()["items"]: # The entire Reco system is built on Python yet has NO TYPINGS, g r e a t. I ain't gonna bother writing my own documentation for it there's no time...
				Article["Similar"].append({
					"Data": ARTICLE["product_id"],
					"Reason": ARTICLE["reason"] + f" | Score {ARTICLE['score']}",
					"Feature": None
				});
			Log.ok();
	except Exception as E: Log.exception(E);


	return Article;





@API.get("/v1/articles")
def restArticles(
	PAGE: Annotated[int, fastapi.Query(alias="page", ge=0)] = 0, # I strongly believe `ge` means "greater or equal than", for validation so no funny person can run a negative number here
	SEARCH: Annotated[str | None, fastapi.Query(alias="search")] = None,
	TOKEN: str | None = fastapi.Header(alias="Authorization", default=None)
) -> Type.Response.Articles:
	UJSON: Type.Data.User | None = Auth.JWT.verify(TOKEN) if (TOKEN) else None;


	# This is OUTRAGEOUSLY SLOW! o7 for my AMD 3015e
	Articles: list[Type.Data.Article] = [];
	IDs: list[str] = []; # sysRECO Spaghetti
	with open("Data/Catalog.csv", newline="", encoding="UTF-8") as CSV:
		for R in csv.DictReader(CSV):
			article: Type.Data.Article = __processRow(cast(Type.Data.CatalogRow, R));

			if (SEARCH and not R["name"].lower().startswith(SEARCH.lower())): continue;
			if (UJSON):
				if (any(X in article["Allergens"] for X in UJSON["Allergies"])): continue;
				if (len(UJSON["Diets"]) != 0):
					if (not any(X in article["Labels"] for X in UJSON["Diets"])): continue;

			Articles.append(article);
			IDs.append(article["ID"]); # sysRECO Spaghetti


	# Reco System
	if (UJSON):
		Log.info(f"Acquiring articles...");
		try:
			# I had to read the code of the sysRECO API because there was no documentation
			# Whoever needs to see the code over there, don't. - Ascellayn
			RECO: httpx.Response = httpx.post(
				f"http://{ENV.RECO_DOCKER}/recommendations/rerank",
				json={
					"villager_id": UJSON["ID"],
					"product_ids": IDs # sysRECO Spaghetti
				}
			); # pyright: ignore[reportPossiblyUnboundVariable]

			if (RECO.status_code != 200):
				Error: str = "[Internal Server Error]";
				try: Error = RECO.json()["message"];
				except: pass;
				raise Exception(f"RECO returned {RECO.status_code}: {Error}");
			else:
				POS = {id_: i for i, id_ in enumerate(RECO.json()["product_ids"])}; # Calculate order articles should be in
				Articles.sort(key=lambda A: POS.get(A["ID"], len(POS))); # ... and then sort them, the len(POS) is to put articles last if the RECO system for some reason misses IDs
				Log.ok();
		except Exception as E: Log.exception(E);


	return {
		"page": PAGE,
		"page_total": math.ceil(len(Articles) / 50),
		"results": len(Articles),
		"info": Articles[(PAGE * 50) : ((PAGE+1) * 50)]
	};
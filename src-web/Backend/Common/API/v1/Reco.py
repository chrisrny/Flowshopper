# User Routes
from ...Globals import *;
from ... import Auth;
from ... import Type;


import httpx;








@API.get("/v1/recommendations")
def restRecommendations(TOKEN: str = fastapi.Header(alias="Authorization")) -> Type.Response.Recommendations:
	""" Get all recommendations. """
	UJSON: Type.Data.User = Auth.JWT.verify(TOKEN);
	Recommendations: Type.Response.Recommendations = {
		"BUY_IT_AGAIN": [],
		"FOR_YOU": [],
		"MOST_BOUGHT_ISLAND": [],
		"MOST_BOUGHT_VILLAGER": [],
		"USUAL": []
	};


	# RECO SYSTEM - FOR YOU
	Log.info(f"Acquiring for-you articles...");
	try:
		RECO: httpx.Response = httpx.get(f"http://{ENV.RECO_DOCKER}/recommendations/for-you?villager_id={UJSON['ID']}"); # pyright: ignore[reportPossiblyUnboundVariable]
		if (RECO.status_code != 200):
			Error: str = "[Internal Server Error]";
			try: Error = RECO.json()["message"];
			except: pass;
			raise Exception(f"RECO returned {RECO.status_code}: {Error}");
		else:
			for ARTICLE in RECO.json()["items"]:
				Recommendations["FOR_YOU"].append({
					"Data": ARTICLE["product_id"],
					"Reason": ARTICLE["reason"],
					"Feature": None
				});
			Log.ok();
	except Exception as E: Log.exception(E);


	# RECO SYSTEM - BUY IT AGAIN
	Log.info(f"Acquiring buy-it-again articles...");
	try:
		RECO: httpx.Response = httpx.get(f"http://{ENV.RECO_DOCKER}/recommendations/buy-it-again?villager_id={UJSON['ID']}"); # pyright: ignore[reportPossiblyUnboundVariable]
		if (RECO.status_code != 200):
			Error: str = "[Internal Server Error]";
			try: Error = RECO.json()["message"];
			except: pass;
			raise Exception(f"RECO returned {RECO.status_code}: {Error}");
		else:
			for ARTICLE in RECO.json()["items"]:
				Recommendations["BUY_IT_AGAIN"].append({
					"Data": ARTICLE["product_id"],
					"Reason": ARTICLE["reason"],
					"Feature": None
				});
			Log.ok();
	except Exception as E: Log.exception(E);


	# RECO SYSTEM - USUAL VILLAGER
	Log.info(f"Acquiring popular articles (villager)...");
	try:
		RECO: httpx.Response = httpx.get(f"http://{ENV.RECO_DOCKER}/recommendations/popular?villager_id={UJSON['ID']}"); # pyright: ignore[reportPossiblyUnboundVariable]
		if (RECO.status_code != 200):
			Error: str = "[Internal Server Error]";
			try: Error = RECO.json()["message"];
			except: pass;
			raise Exception(f"RECO returned {RECO.status_code}: {Error}");
		else:
			for ARTICLE in RECO.json()["items"]:
				Recommendations["MOST_BOUGHT_VILLAGER"].append({
					"Data": ARTICLE["product_id"],
					"Reason": ARTICLE["reason"],
					"Feature": None
				});
			Log.ok();
	except Exception as E: Log.exception(E);


	# RECO SYSTEM - USUAL ISLAND
	Log.info(f"Acquiring popular articles (island)...");
	try:
		RECO: httpx.Response = httpx.get(f"http://{ENV.RECO_DOCKER}/recommendations/popular"); # pyright: ignore[reportPossiblyUnboundVariable]
		if (RECO.status_code != 200):
			Error: str = "[Internal Server Error]";
			try: Error = RECO.json()["message"];
			except: pass;
			raise Exception(f"RECO returned {RECO.status_code}: {Error}");
		else:
			for ARTICLE in RECO.json()["items"]:
				Recommendations["MOST_BOUGHT_VILLAGER"].append({
					"Data": ARTICLE["product_id"],
					"Reason": ARTICLE["reason"],
					"Feature": None
				});
			Log.ok();
	except Exception as E: Log.exception(E);


	# Just realized for some reason we never specified the use of /recommendations/usual, I added it anyways here JUST IN CASE even if it's off-contract
	# RECO SYSTEM - USUAL
	Log.info(f"Acquiring usual articles...");
	try:
		RECO: httpx.Response = httpx.get(f"http://{ENV.RECO_DOCKER}/recommendations/usual"); # pyright: ignore[reportPossiblyUnboundVariable]
		if (RECO.status_code != 200):
			Error: str = "[Internal Server Error]";
			try: Error = RECO.json()["message"];
			except: pass;
			raise Exception(f"RECO returned {RECO.status_code}: {Error}");
		else:
			for ARTICLE in RECO.json()["items"]:
				Recommendations["USUAL"].append({
					"Data": ARTICLE["product_id"],
					"Reason": ARTICLE["reason"],
					"Feature": None
				});
			Log.ok();
	except Exception as E: Log.exception(E);


	return Recommendations;
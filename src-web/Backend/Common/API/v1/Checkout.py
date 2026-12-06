# User Routes
from ...Globals import *;
from ... import Auth;
from ... import Type;


import datetime;
import stripe;
import httpx;
import uuid;
import csv;





stripe.api_key = ENV.read("STRIPE_KEY");








@API.post("/v1/checkout")
def restCheckout(CHECKOUT: Type.Request.Checkout, TOKEN: str = fastapi.Header(alias="Authorization")) -> Type.Response.String:
	""" Purchase items. """
	class __ArticleData(TypedDict):
		ID: str;
		Name: str;
		Unit: float;
		Quantity: int;
	UJSON: Type.Data.User = Auth.JWT.verify(TOKEN);


	Validated: list[__ArticleData] = [];

	with open("Data/Catalog.csv", newline="", encoding="UTF-8") as CSV:
		for R in csv.DictReader(CSV):
			R = cast(Type.Data.CatalogRow, R);
			if (R["id"] in CHECKOUT["Articles"].keys()):
				if (CHECKOUT["Articles"][R["id"]] > int(R["stock"])): raise ExceptionAPI(400, f"Article of ID \"{R['id']}\" doesn't have enough stock to make this order purchaseable!");
				Validated.append({
					"ID": R["id"],
					"Name": R["name"],
					"Unit": float(R["unit_price_bells"]),
					"Quantity": CHECKOUT["Articles"][R["id"]]
				});

	if (len(Validated) != len(CHECKOUT["Articles"])): raise ExceptionAPI(404, "Some articles could not be found.");


	SESSION: stripe.checkout.Session = stripe.checkout.Session.create(
		mode="payment",
		line_items=[
			{
				"price_data": {
					"currency": "eur",
					"product_data": {
						"name": ARTICLE["Name"],
						"metadata": {
							"ID": ARTICLE["ID"]
						}
					},
					"unit_amount": int(ARTICLE["Unit"] * 100) # For some reason this shit doesn't allow floats
				},
				"quantity": ARTICLE["Quantity"]
			}
			for ARTICLE in Validated
		],
		metadata={
			"UID": UJSON["ID"]
		},
		success_url="/checkout/success",
		cancel_url="/checkout/cancel"
	);

	return {
		"error": False,
		"data": cast(str, SESSION.url)
	};





@API.post("/v1/stripe")
async def restStripe(R: fastapi.Request) -> fastapi.Response:
	try:
		E: stripe.Event = stripe.Webhook.construct_event(
			await R.body(),
			R.headers.get("stripe-signature"),
			ENV.read("STRIPE_WEBHOOK")
		);
	except (ValueError, stripe.SignatureVerificationError):
		raise ExceptionAPI(400, "Invalid webhook");


	if (E["type"] == "checkout.session.completed"):
		UID: str = E["data"]["object"]["metadata"]["UID"];

		ARTICLES = stripe.checkout.Session.list_line_items(
			E["data"]["object"]["id"],
			expand=["data.price.product"],
		);

		Order: Type.Data.Order = {
			"ID": uuid.uuid4().hex,
			"UID": UID,
			"Date": datetime.date.today().isoformat(),
			"Articles": {}
		};

		# For Reco System, done here due to payload
		Reco_Body: dict[str, Any] = {
			"event_id": uuid.uuid4().hex, # Not sure why this is my job to do that
			"type": "order_paid",
			"villager_id": UID,
			"timestamp": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), # Again, reco spaghetti
			"payload": {
				"order_id": Order["ID"],
				"items": []
			}
		};


		for ARTICLE in ARTICLES.data:
			Order["Articles"][ARTICLE.price.product.metadata.get("ID")] = cast(int, ARTICLE.quantity); # type: ignore
			Reco_Body["payload"]["items"].append({
				"product_id": ARTICLE.price.product.metadata.get("ID"), # type: ignore
				"quantity": cast(int, ARTICLE.quantity),
				"unit_price": ARTICLE.price.unit_amount_decimal # type: ignore
			});

			with open("Data/Catalog.csv", newline="", encoding="UTF-8") as CSV:
				READER = csv.DictReader(CSV);
				FIELDS: list[str] = cast(list[str], READER.fieldnames);
				rows = list(READER);
			del READER;

			for row in rows:
				row = cast(Type.Data.CatalogRow, row);
				if (row["id"] in Order["Articles"].keys()):
					row["stock"] = str(int(row["stock"]) - Order["Articles"][R["id"]]); # Prone to issues

			with open("Data/Catalog.csv", "w", newline="", encoding="utf-8") as F:
				W = csv.DictWriter(F, fieldnames=FIELDS);
				W.writeheader();
				W.writerows(rows);


		File.writeJSON(f"Data/Order/{Order['ID']}.json", Order);


		# RECO SYSTEM - EVENT 
		Log.info(f"Sending event to Reco...");
		try:
			RECO: httpx.Response = httpx.post(f"http://{ENV.RECO_DOCKER}/event", json=Reco_Body);
			if (RECO.status_code != 202):
				Error: str = "[Internal Server Error]";
				try: Error = RECO.json()["message"];
				except: pass;
				raise Exception(f"RECO returned {RECO.status_code}: {Error}");
			else: Log.ok();
		except Exception as EX: Log.exception(EX);


		# TODO (eventually): Websockets call to update all clients on stock updates.



	return fastapi.Response(status_code=200);
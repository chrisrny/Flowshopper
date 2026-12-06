# User Routes
from ...Globals import *;
from ... import Auth;
from ... import Data;
from ... import Type;


import stripe;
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
			if (R["id"] in CHECKOUT["Articles"]):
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
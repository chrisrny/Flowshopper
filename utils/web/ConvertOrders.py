# Convert the data from `assets/orders.csv` and `assets/users.csv` into the format used by the Backend
from TSN_Abstracter import *;
import csv;
import json;
from collections import defaultdict

PATH_CSV = "assets/orders.csv";
PATH_OUTPUT = "src-web/Backend/Data/Orders/";
File.Path.require(PATH_OUTPUT);

Orders = defaultdict(lambda: {"ID": None, "UID": None, "Date": None, "Articles": {}});

Log.info("Reading and converting orders in memory...")
with open(PATH_CSV, newline="", encoding="utf-8") as CSV:
	for ROW in csv.DictReader(CSV):
		order = Orders[ROW["order_id"]];
		order["ID"] = ROW["order_id"];
		order["UID"] = ROW["user_id"];
		order["Date"] = ROW["order_date"];
		order["Articles"][ROW["product_id"]] = int(ROW["quantity"]);
Log.ok();

P = Deco.Progresser(len(Orders));
Log.info(f"Writing {len(Orders)} orders, this may take a while...");
for ID, DATA in Orders.items():
	if not (File.writeJSON(f"{PATH_OUTPUT}{ID}.json", DATA)):
		Log.error(f"Error writing {ID}");
	P.count();
Log.ok();
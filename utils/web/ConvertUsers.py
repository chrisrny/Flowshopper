import csv
import json
from collections import defaultdict
from pathlib import Path
from typing import Literal, TypedDict, Any

DIET = Literal["gluten_free", "vegan", "vegetarian"]
ALLERGEN = Literal[
    "molluscs", "peanuts", "soy", "milk", "mustard", "sesame",
    "sulphites", "crustaceans", "celery", "eggs", "gluten", "fish", "nuts"
]
CATEGORY = Literal[
    "Beverages", "Personal Care", "Pet", "Baby", "Food", "Household"
]



def parse_list(value: str) -> list[str]:
    return [item.strip() for item in value.split(",") if item.strip()]


orders_by_user: dict[str, list[str]] = defaultdict(list)

with open("assets/orders.csv", newline="", encoding="utf-8-sig") as file:
    for row in csv.DictReader(file):
        user_id = row["user_id"].strip()
        order_id = row["order_id"].strip()
        if order_id and order_id not in orders_by_user[user_id]:
            orders_by_user[user_id].append(order_id)

output_dir = Path("src-web/Backend/Data/Users/")
output_dir.mkdir(exist_ok=True)

with open("assets/users.csv", newline="", encoding="utf-8-sig") as file:
    for row in csv.DictReader(file):
        user_id = row["user_id"].strip()

        user: dict[str, Any] = {
            "ID": user_id,
            "Diets": parse_list(row["declared_diets"]),  # type: ignore
            "Allergies": parse_list(row["declared_allergens"]),  # type: ignore
            "Categories": parse_list(row["favorite_categories"]),  # type: ignore
            "Orders": orders_by_user.get(user_id, []),
            "Consent_Personalization": True,
            "Consent_Analytics": True,
            "Telemetry": {
				"CART_ADD": [],
				"CART_REMOVE": [],
				"SEARCH": [],
				"CLICK_RECOMMEND": [],
				"CLICK_ARTICLE": [],
				"DISMISS": []
			}
        }

        (output_dir / f"{user_id}.json").write_text(
            json.dumps(user, indent=2),
            encoding="utf-8",
        )

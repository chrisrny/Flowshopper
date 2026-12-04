# Used to generate the Literal[] type
import csv

unique_subcategories = set()

with open("assets/catalog.csv", newline="", encoding="utf-8") as file:
    for row in csv.DictReader(file):
        value = row["subcategory"].strip()
        if value:
            unique_subcategories.add(value)

print(f"SUBCATEGORIES = Literal[{f'\", '.join(f'\"{x}' for x in unique_subcategories)}\"];");
# Used to generate the Literal[] type
import csv

unique_categories = set()

with open("assets/catalog.csv", newline="", encoding="utf-8") as file:
    for row in csv.DictReader(file):
        value = row["category"].strip()
        if value:
            unique_categories.add(value)

print(f"CATEGORIES = Literal[{f'\", '.join(f'\"{x}' for x in unique_categories)}\"];");
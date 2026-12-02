# Used to generate the Literal[] type
import csv

allergens_unsplit = set()

with open("assets/catalog.csv", newline="", encoding="utf-8") as file:
    for row in csv.DictReader(file):
        value = row["allergens"].strip()
        if value:
            allergens_unsplit.add(value)

allergens_unique = set();

for allergens in sorted(allergens_unsplit):
    for allergen in allergens.split("|"):
        allergens_unique.add(allergen);

print(f"ALLERGENS = Literal[{f'\", '.join(f'\"{x}' for x in allergens_unique)}\"];");
# Used to generate the Literal[] type
import csv

diets_unsplit = set()

with open("assets/users.csv", newline="", encoding="utf-8") as file:
    for row in csv.DictReader(file):
        value = row["declared_diets"].strip()
        if value:
            diets_unsplit.add(value)

diets_unique = set();

for diets in sorted(diets_unsplit):
    for diet in diets.split("|"):
        diets_unique.add(diet);

print(f"DIET = Literal[{f'\", '.join(f'\"{x}' for x in diets_unique)}\"];");
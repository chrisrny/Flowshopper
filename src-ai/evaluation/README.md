# Protocole d'évaluation commun (équipe IA)

Toutes les fonctionnalités de recommandation sont comparées à la baseline avec **ce même protocole** : même split, mêmes métriques, mêmes villageois. On ne le modifie pas pour une fonctionnalité en particulier ; si un changement est nécessaire, il vaut pour tout le monde (et va dans DECISIONS.md).

## Lancer

Depuis la racine du dépôt (Python 3.10+, pandas, numpy ; pytest pour les tests) :

```
python3 src-ai/run_eval.py                 # split au 2026-09-01, k = 5 et 10
python3 src-ai/run_eval.py --cutoff 2026-08-01 --k 5
python3 -m pytest test/ai
```

## Le split temporel

- Date de coupure **T = 2026-09-01**.
- **Train** : toutes les lignes de commande datées avant T (20 117 commandes, 333 853 lignes).
- **Test** : pour chaque villageois qui commande à partir de T, sa **première** commande à partir de T, c'est-à-dire son prochain panier (934 villageois, 18 410 produits). Les commandes suivantes ne servent pas.
- 52 villageois du test n'ont aucune commande avant T : ce sont de vrais cold start.
- Aucun modèle ne voit de donnée postérieure à T, donc pas de fuite.
- **Attention aux colonnes « état actuel »** : `stock` du catalogue est l'état d'aujourd'hui, donc postérieur à T. Aucun modèle ne doit s'en servir pour apprendre (seulement pour filtrer au moment de servir). Même prudence pour `favorite_categories` de users.csv tant qu'on ne sait pas si elle est déclarée ou calculée sur tout l'historique.
- Pour régler des hyperparamètres, **ne jamais regarder le test** : refaire un split dans le train avec `validation_split(split.train)` (coupure au 2026-08-01).

## Les métriques (pour un villageois, puis moyenne sur le test)

| Métrique | Question à laquelle elle répond |
|---|---|
| Precision@k | Parmi les k produits proposés, quelle part est dans le panier ? (on divise toujours par k) |
| Recall@k | Quelle part du panier est retrouvée dans les k produits ? |
| NDCG@k | Les bons produits sont-ils placés en haut de la liste ? |
| HitRate@k | Au moins un bon produit dans les k ? |
| Couverture | Quelle part des 896 produits du catalogue apparaît au moins une fois dans les top-k ? |

k = 5 est la métrique principale (limite par défaut de l'API, DECISIONS.md D-003) ; k = 10 est la limite maximale. Les temps d'entraînement (`fit_s`) et de recommandation (`reco_ms`) sont mesurés aussi.

`by_segment()` découpe les résultats selon le nombre de commandes du villageois dans le train : `0 (cold start)`, `1-4`, `5-14`, `15+`.

## Brancher un modèle

```python
from evaluation import Recommender, PopularityRecommender, compare, load_orders, load_catalog, load_users, temporal_split

class MonModele(Recommender):
	name = "mon_modele"

	def fit(self, train, catalog, users):
		# train : DataFrame des commandes avant T (order_id, user_id, order_number, order_date, product_id, quantity)
		...
		return self

	def recommend(self, user_id, k):
		# au plus k product_id distincts du catalogue, le meilleur en premier
		# user_id peut être inconnu du train (cold start)
		return [...]

orders, catalog, users = load_orders(), load_catalog(), load_users()
split = temporal_split(orders)
table, results = compare([PopularityRecommender(), MonModele()], split, catalog, users)
print(table)
print(results[1].by_segment(5))
```

`evaluate()` refuse une sortie invalide (pas une liste, plus de k produits, doublons, produit hors catalogue) avec une erreur explicite. `users_to_eval=[...]` permet de n'évaluer qu'un sous-ensemble de villageois (par exemple les cold start).

## Baseline : popularité

`PopularityRecommender` propose à tout le monde les produits présents dans le plus de commandes du train (ex aequo départagés par id). Résultats au 2026-11-27 :

| k | Precision | Recall | NDCG | HitRate | Couverture |
|---|---|---|---|---|---|
| 5 | 0.1647 | 0.0444 | 0.1732 | 0.5685 | 0.0056 |
| 10 | 0.1441 | 0.0784 | 0.1575 | 0.7944 | 0.0112 |

Ces chiffres ont été recalculés une deuxième fois par un script indépendant (Python pur, sans ce module) : identiques.

À savoir : 89 % des produits du dernier panier d'un villageois avaient déjà été achetés par lui avant. Les approches fondées sur l'historique personnel (habituels, racheter) devraient donc battre nettement cette baseline.

## Ce qui n'est pas dans ce protocole

- Le filtre allergènes (appliqué par le service, pas par l'évaluation).
- La classification binaire de « Racheter » (AUC, etc.) : à ajouter si besoin, avec le même split.
- Le sujet mentionne un protocole « fourni dans les ressources » : il n'a pas été trouvé (question posée aux encadrants). S'il arrive, il remplace celui-ci.

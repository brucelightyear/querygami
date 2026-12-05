# Décisions techniques, hypothèses, limitations et écarts

> 🇬🇧 [English version](../en/architecture-decisions.md)

Ce document accompagne la première version de Querygami (SQL Transformation Matrix, STM). Les numéros « § » renvoient au [cahier des charges](specification.md). Le [plan initial](plan-initial.md) décrit l'intention de départ ; ce document fait foi lorsqu'ils divergent.

## 1. Décisions techniques

### Pipeline

```text
SQL → SQLGlot (jetons + AST) → modèle relationnel intermédiaire → graphe (arêtes typées)
    → [HTTP] → moteur de disposition (TypeScript) → CSS Grid + calque SVG
```

- **Le backend** produit le modèle, la provenance et les diagnostics. **Le frontend** calcule la disposition (autorisé par le § 15). Un changement de mode d'affichage ne fait donc aucun appel réseau.
- **Contrat unique** : les modèles Pydantic sont publiés en OpenAPI, puis les types TypeScript en sont générés (`openapi-typescript`). Les champs sont en camelCase. Les champs avec valeur par défaut sont déclarés obligatoires en sortie, ce qui donne des types exacts.

### Modèle intermédiaire

- **Nœuds** : `TABLE_SCAN`, `VALUES`, `CTE_REF`, `SUBQUERY`, `JOIN`, `FILTER` (phase WHERE, HAVING ou QUALIFY), `AGGREGATE`, `WINDOW`, `PROJECT`, `DISTINCT`, `SORT`, `LIMIT`, `SET_OP`, `RESULT`, `UNSUPPORTED`.
- **Arêtes** : de type `DATA` (flux d'ensembles) ou `PREDICATE` (sous-requête utilisée par une expression). Chacune porte un rôle : `LEFT`, `RIGHT`, `INPUT`, `SEMI`, `ANTI` ou `SCALAR`.
- **Portées** : `ROOT`, `CTE`, `SUBQUERY`. Chaque nœud porte sa portée.
- **Ordre logique** d'un bloc SELECT : sources → jointures (ordre du SQL) → WHERE → agrégation → HAVING → fenêtrage → QUALIFY → projection → DISTINCT → ORDER BY → LIMIT/OFFSET → résultat. L'interface le présente explicitement comme un plan logique (§ 6).
- **Identifiants** : déterministes (`join_1`, `filter_2`…). Une même requête produit un JSON identique octet pour octet (testé).
- **Expressions** : régénérées par SQLGlot dans le dialecte d'origine (ex. `DATE '2026-01-01'` devient `CAST('2026-01-01' AS DATE)`). Le texte d'origine reste accessible par la localisation, dans le panneau d'inspection.
- **CTE** : construite à la première référence. Une CTE non utilisée n'est pas représentée et fait l'objet d'un diagnostic informatif.
- **INSERT … SELECT et CREATE TABLE … AS SELECT** : la partie SELECT est représentée, suivie d'une cellule rouge pour l'écriture.

### Localisation dans le SQL

- SQLGlot fournit des positions sur les identifiants, littéraux et fonctions, mais pas sur les mots-clés.
- Le module `Locator` combine ces positions avec le flux de jetons :
  - équilibrage des parenthèses ;
  - extension sur les mots-clés sans position (`CASE … END`, `TRUE`, `NULL`, `EXISTS (…)`, `DESC`) ;
  - inclusion du mot-clé de clause (`LEFT JOIN`, `WHERE`, `GROUP BY`…).
- Les positions sont converties en unités UTF-16 pour JavaScript (testé avec un émoji).
- Lorsqu'aucune position fiable n'existe, `span` vaut `null` : rien n'est approximé.

### Moteur de disposition

Il est implémenté dans [layout.ts](../../frontend/src/matrix/layout/layout.ts).

1. **Parcours en profondeur** depuis la sortie, entrées dans l'ordre du SQL. Un nœud déjà placé (CTE réutilisée) n'est pas redessiné : son consommateur reçoit une cellule de **référence** en colonne des sources et un **connecteur SVG**.
2. **Une ligne par feuille**, dans l'ordre du parcours. Les feuilles d'un sous-arbre sont donc contiguës : une cellule fusionnée couvre exactement l'union de ses entrées et ne peut pas englober une relation étrangère (§ 8).
3. **Colonnes** : la largeur minimale est fixée par le placement « au plus tôt ». Chaque opérateur choisit ensuite, entre sa position au plus tôt et sa position au plus tard, la colonne qui aligne les opérations de même nature. Par exemple, deux CTE de longueurs différentes partagent les colonnes Agrégation, Projection et Portée.
4. **Transits** : une cellule neutre fusionnée horizontalement comble l'écart entre une entrée et son consommateur.
5. **Validation** : une grille d'occupation vérifie l'absence de chevauchement et de trou. Une disposition invalide lève une erreur affichée à l'utilisateur ; elle n'est jamais dessinée.
6. **Cadres de portée** : le sous-arbre d'une CTE ou d'une sous-requête occupe toujours un rectangle, ce qui permet d'encadrer la portée sans ambiguïté.

Par récurrence, le sous-arbre d'un nœud placé en colonne *c* remplit exactement les colonnes 0 à *c* de ses lignes : le pavage est exact par construction, et les tests le vérifient sur tout le corpus.

### Sous-requêtes de prédicat (D7)

`EXISTS`, `IN`, `NOT IN`, `ANY`/`ALL` et les sous-requêtes scalaires sont représentés comme des **convergences** : la cellule du filtre ou de la projection couvre aussi les lignes de la sous-requête. Le rôle est affiché (« semi », « anti », « scalaire ») et la portée est encadrée. Une corrélation est détectée et détaillée dans l'inspection.

### Provenance

Pour chaque attribut du résultat, le modèle fournit trois facettes :

| Facette | Contenu |
| --- | --- |
| Valeur (`value`) | Colonnes d'origine et opérateurs traversés (projection, agrégation, fenêtrage, CTE, sous-requêtes, opérations ensemblistes) |
| Lignes (`filter`) | Jointures, filtres, DISTINCT, LIMIT, sous-requêtes de prédicat, et les colonnes de leurs conditions |
| Contexte (`context`) | Clés de regroupement, partitionnement et ordre des fenêtres, tri |

- Une colonne non qualifiée avec plusieurs relations possibles est marquée ambiguë, avec la liste des candidats. Elle n'est jamais attribuée arbitrairement.
- Une colonne est résolue à travers une sous-requête ou une CTE lorsque ses colonnes sont connues.
- `SELECT *` sur une table de base reste non résolu, faute de schéma. Sur une sous-requête aux colonnes connues, il est développé.

### Interface

- **Monaco** est importé depuis le paquet npm et son worker est construit par Vite. Aucun CDN n'est utilisé : le chargeur par défaut de `@monaco-editor/react` télécharge Monaco depuis un CDN, d'où l'emploi direct de l'API Monaco.
- **État** : un magasin `zustand`. Les autres dépendances d'exécution sont React et Monaco. Le séparateur redimensionnable, le zoom et le déplacement sont écrits sur mesure.
- **Couleurs** : codification du § 14, toujours doublée d'un pictogramme (⋈ σ Σ π ∪ ω…) et du nom de l'opérateur. Les jointures externes indiquent le côté préservé en texte (« ◧ préserve c »).
- **Texte des cellules** : coupé en lignes de largeur fixe par mode. La mise en page reste déterministe et l'export SVG reproduit l'écran avec des rectangles et du texte, sans `foreignObject`.
- **Analyse** : déclenchée 400 ms après la dernière frappe. Chaque nouvelle analyse annule la précédente (`AbortController`) et les réponses obsolètes sont ignorées (numéro de séquence).

### Sécurité

- Le SQL n'est jamais exécuté. DuckDB n'est utilisé que dans les tests de développement, sur des données synthétiques.
- Garde-fous avant analyse : taille, nombre de jetons, profondeur de parenthèses ; après analyse : profondeur de l'AST, nombre d'opérateurs.
- L'analyse s'exécute hors de la boucle d'événements, avec un délai maximal et un plafond de concurrence.
- Le SQL n'est pas journalisé par défaut (`STM_LOG_SQL=false`) et uvicorn tourne sans journal d'accès.
- React échappe tout le texte affiché ; l'export SVG échappe le XML.
- En production, nginx applique une Content-Security-Policy stricte (`default-src 'self'`, sans script en ligne).

## 2. Hypothèses

- **Absence de schéma** : sans métadonnées, la provenance des colonnes non qualifiées ne peut être établie que s'il n'existe qu'une seule relation candidate.
- **Résolution des noms** : un alias de projection est prioritaire dans ORDER BY, GROUP BY, HAVING et QUALIFY, sauf s'il désigne simplement la colonne de même nom.
- **Jointures** : une jointure sans condition ni USING est traitée comme un CROSS JOIN ; elle est dite « implicite » lorsqu'elle vient d'une virgule.
- **Filtre WHERE sur le côté non préservé d'une jointure externe** : une condition qui ne tolère pas NULL (ni `IS NULL`, ni `OR`, ni `COALESCE`, ni `CASE`) annule l'effet de la jointure externe. L'application émet alors un avertissement ; l'hypothèse est vérifiée avec DuckDB.
- **Instructions multiples** : seule la première instruction est représentée, avec un diagnostic.

## 3. Limitations connues

- **Constructions de priorité 3** non représentées, avec diagnostic et cellule rouge, le reste étant conservé :
  - CTE récursives ;
  - `LATERAL`, `UNNEST`, fonctions table ;
  - `PIVOT` et `UNPIVOT`, `TABLESAMPLE` ;
  - `MATCH_RECOGNIZE`, `CONNECT BY` ;
  - `UPDATE`, `DELETE`, `MERGE` (aucune représentation).
- **Corrélation** : une corrélation sur plusieurs niveaux est représentée de façon simplifiée, avec un avertissement.
- **Divergence** : la réutilisation d'une CTE est représentée par une référence et un connecteur, jamais par une division verticale. Aucune autre divergence n'existe dans le SQL pris en charge.
- **Fenêtrage** : toutes les fonctions de fenêtrage d'un bloc sont regroupées dans une seule cellule. Lorsqu'il y en a plusieurs, la cellule n'a pas de localisation globale ; les expressions restent localisées individuellement.
- **Messages SQLGlot** : seuls les messages d'erreur les plus courants sont traduits en français ; en anglais, le message de SQLGlot est affiché tel quel.
- **Taille de la provenance** : les facettes « lignes » et « contexte » sont répétées pour chaque attribut. Le volume JSON croît donc avec le produit du nombre d'attributs par le nombre de jointures (1,3 Mo pour 120 tables). La compression gzip de nginx en limite l'effet.
- **Grandes matrices** : la disposition de 300 sources est calculée en moins d'une seconde, mais le rendu n'est pas virtualisé. Au-delà de quelques milliers de cellules, l'affichage ralentit.
- **Volume de Monaco** : l'archive de production pèse environ 14 Mo, car Monaco embarque tous ses langages. `npm audit` signale une vulnérabilité de `dompurify`, dépendance de Monaco utilisée pour le rendu des infobulles Markdown. Aucune donnée externe n'y est injectée.
- **Langue** : l'interface existe en anglais et en français. Les textes de l'interface sont dans `frontend/src/i18n/messages.ts`, typé pour que les deux langues restent complètes ; les messages du backend (diagnostics, descriptions métier, libellés) sont choisis par le paramètre `locale` de l'API, en anglais par défaut. Les noms de tables et de colonnes des requêtes de démonstration restent en français.
- **Formatage** : le formatage par SQLGlot peut déplacer ou supprimer certains commentaires SQL.
- **Vitest sous Git Bash (Windows)** : il échoue (instance de module dupliquée) ; utiliser PowerShell ou cmd.

## 4. Écarts par rapport aux exigences

| Exigence | Écart | Justification |
| --- | --- | --- |
| Structure `sql-transformation-matrix/` (§ 20) | Projet à la racine du dépôt | Le répertoire de travail est déjà dédié au projet |
| Exemple du § 6 | Colonne « Résultat » ajoutée après le tri | Exigée par le § 5 |
| Placement des opérateurs | Alignement par nature plutôt que « au plus tôt » | Lisibilité : les opérations de même nature partagent une colonne |
| `@monaco-editor/react`, `react-resizable-panels` (plan D12) | Non utilisés | Le premier charge Monaco depuis un CDN ; l'API du second a changé en v4 et un séparateur maison suffit |
| Mode métier | Phrases par gabarits, qui citent parfois le SQL (« Garder les lignes où o.statut = 'PAYEE' ») | Sans schéma ni LLM, interpréter « commandes payées » n'est pas déterministe |
| Erreurs d'analyse | HTTP 200 avec `ok: false` | Une requête invalide est un résultat attendu, pas une erreur du service |

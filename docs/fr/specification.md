# Projet — SQL Transformation Matrix

> 🇬🇧 [English version](../en/specification.md)
>
> Cahier des charges d'origine (5 décembre 2026), à partir duquel la première version a été réalisée. Il est conservé tel quel ; les écarts sont documentés dans [Décisions, hypothèses et limitations](decisions.md).

## 1. Mission

Concevoir et développer une application web fonctionnelle permettant de convertir automatiquement des requêtes SQL en représentations visuelles matricielles.

Nom de travail : **SQL Transformation Matrix (STM)**.

L'application doit proposer une nouvelle approche de visualisation des requêtes SQL, inspirée des diagrammes de recettes culinaires dans lesquels les ingrédients sont disposés verticalement et les transformations progressent horizontalement, par fusion successive des cellules.

Le résultat doit être une application utilisable, et non une simple maquette ou une démonstration statique.

## 2. Concept fondamental

Une requête SQL peut être considérée comme une recette de transformation de données.

Dans cette représentation :

- Les ingrédients correspondent aux sources de données.
- Les opérations correspondent aux opérateurs relationnels.
- La progression horizontale représente les transformations successives.
- La fusion verticale des cellules représente la convergence de plusieurs ensembles de données.
- La division verticale représente la divergence des flux.
- La dernière colonne représente le résultat de la requête.

La représentation doit privilégier les cellules adjacentes, les regroupements et les fusions plutôt que les boîtes reliées par des flèches.

Ne pas reproduire un diagramme de flux traditionnel, un diagramme entité-relation ou un diagramme de type Mermaid.

La matrice elle-même constitue le principal élément d'innovation du projet.

## 3. Architecture technologique

Utiliser une architecture simple, moderne et facilement extensible.

### Frontend

- React
- TypeScript
- Vite
- Tailwind CSS
- Monaco Editor pour l'édition SQL
- CSS Grid pour le moteur de représentation matricielle
- SVG en complément pour les dépendances qui ne peuvent pas être représentées par la seule géométrie des cellules
- Vitest pour les tests unitaires
- Playwright pour les tests fonctionnels

### Backend

- Python
- FastAPI
- SQLGlot pour l'analyse syntaxique SQL
- Pydantic pour les contrats de données
- Pytest pour les tests

### Déploiement

- Docker
- Docker Compose
- Configuration par variables d'environnement

Ne pas introduire de base de données, de système d'authentification, de file de messages ou de dépendance à un LLM pour le MVP.

Si un projet existe déjà dans le répertoire de travail, examiner son architecture avant d'introduire de nouvelles dépendances.

## 4. Interface utilisateur

Créer une interface professionnelle, sobre et minimaliste, destinée principalement aux développeurs, architectes de données, analystes et spécialistes BI.

L'interface doit comporter :

### Barre supérieure

- Nom de l'application.
- Sélection du dialecte SQL.
- Sélection d'une requête de démonstration.
- Bouton de visualisation.
- Options d'exportation.
- Sélection du thème clair ou sombre.

### Panneau gauche — Éditeur SQL

Intégrer Monaco Editor avec :

- Coloration syntaxique SQL.
- Numérotation des lignes.
- Formatage automatique.
- Indication des erreurs.
- Analyse automatique après une courte période d'inactivité.
- Possibilité de redimensionner ou de masquer le panneau.

### Panneau droit — Matrice de transformation

Afficher dynamiquement la représentation matricielle de la requête.

Prévoir :

- Zoom avant et arrière.
- Ajustement automatique à l'espace disponible.
- Déplacement horizontal et vertical.
- Mode plein écran.
- Sélection des cellules.
- Mise en évidence des dépendances.
- Affichage compact ou détaillé.

La matrice doit occuper la majorité de l'espace disponible lorsque l'éditeur SQL est masqué.

### Panneau d'inspection

Lorsqu'une cellule est sélectionnée, afficher :

- Le type d'opérateur.
- L'expression SQL correspondante.
- Les sources de données.
- Les attributs utilisés.
- Les paramètres de transformation.
- Les conditions de jointure.
- Les alias.
- Les dépendances entrantes et sortantes.
- La portion du code SQL correspondante lorsque sa localisation peut être déterminée de manière fiable.

## 5. Grammaire visuelle

Définir une grammaire graphique cohérente.

### Source de données

Une source est représentée par une cellule dans la première colonne.

Elle contient :

- Le nom de la table.
- Son alias.
- Facultativement, son schéma et ses attributs utilisés.

### Transformation unaire

Une transformation portant sur un seul ensemble de données conserve la hauteur de la cellule précédente.

Exemples :

- WHERE
- SELECT
- DISTINCT
- GROUP BY
- HAVING
- ORDER BY
- LIMIT
- Fonctions de fenêtrage

### Transformation de convergence

Une opération combinant plusieurs ensembles de données est représentée par une cellule fusionnée verticalement couvrant les lignes des ensembles participants.

Exemples :

- INNER JOIN
- LEFT JOIN
- RIGHT JOIN
- FULL OUTER JOIN
- CROSS JOIN
- UNION
- UNION ALL
- INTERSECT
- EXCEPT

La géométrie seule ne suffit pas à distinguer ces opérations. Chaque cellule doit identifier explicitement son opérateur et ses paramètres.

Pour les jointures externes, indiquer clairement quel ensemble est préservé.

### Transformation de divergence

Une source utilisée par plusieurs traitements peut être représentée par une division verticale ou par des références visuelles vers les branches concernées.

Une divergence ne doit pas être interprétée comme une partition des données, sauf si l'opération SQL possède effectivement cette sémantique.

### Transit

Lorsqu'un ensemble de données ne participe pas encore à une transformation, représenter son transit par une cellule neutre.

Cette cellule ne correspond à aucune opération SQL.

### Résultat

La dernière colonne représente le résultat logique de la requête, avec ses attributs de sortie et leurs alias.

Ne pas présenter de résultats de données fictifs.

## 6. Exemple fondamental

Utiliser cette requête comme scénario de référence :

```sql
SELECT
    c.nom,
    p.categorie,
    SUM(l.quantite * l.prix) AS total
FROM clients c
JOIN commandes o
    ON o.client_id = c.id
JOIN lignes l
    ON l.commande_id = o.id
JOIN produits p
    ON p.id = l.produit_id
WHERE o.statut = 'PAYEE'
GROUP BY
    c.nom,
    p.categorie
ORDER BY total DESC;
```

La représentation doit suivre le principe suivant :

```text
Sources     Jointure 1   Jointure 2   Jointure 3   Filtrage    Agrégation    Projection   Tri
┌──────────┬────────────┬────────────┬────────────┬───────────┬─────────────┬────────────┬──────────┐
│ clients  │            │            │            │           │             │            │          │
├──────────┤ INNER JOIN │            │            │           │             │            │          │
│commandes │ c.id       │ INNER JOIN │            │           │ GROUP BY    │            │          │
├──────────┼────────────┤ o.id       │ INNER JOIN │ WHERE     │ nom         │ nom        │ ORDER BY │
│ lignes   │            │            │ l.produit  │ statut    │ categorie   │ categorie  │ total    │
├──────────┼────────────┼────────────┤            │ = PAYEE   │             │ total      │ DESC     │
│ produits │            │            │            │           │ SUM(...)    │            │          │
└──────────┴────────────┴────────────┴────────────┴───────────┴─────────────┴────────────┴──────────┘
```

Cet exemple ASCII illustre uniquement le principe géométrique.

Dans l'application, les cellules doivent être réellement fusionnées et leurs dimensions calculées automatiquement. Les conditions SQL doivent être complètes et accessibles dans le panneau d'inspection.

La progression doit représenter le plan logique de la requête, et non prétendre représenter son ordre réel d'exécution par le moteur de base de données.

## 7. Modèle intermédiaire

Ne pas générer directement la matrice à partir de l'arbre syntaxique SQLGlot.

Introduire une représentation intermédiaire indépendante du dialecte SQL et du moteur graphique.

Pipeline architectural :

```text
SQL
  → Analyse syntaxique
  → AST
  → Modèle relationnel intermédiaire
  → Graphe de dépendances
  → Algorithme de disposition matricielle
  → Représentation graphique
```

Le modèle intermédiaire doit distinguer les relations, les opérateurs, les dépendances, les expressions et les attributs.

Exemple conceptuel :

```json
{
  "version": "1.0",
  "dialect": "postgres",
  "nodes": [
    {
      "id": "source_1",
      "type": "TABLE_SCAN",
      "label": "clients",
      "alias": "c",
      "inputs": [],
      "parameters": {
        "table": "clients"
      }
    },
    {
      "id": "source_2",
      "type": "TABLE_SCAN",
      "label": "commandes",
      "alias": "o",
      "inputs": [],
      "parameters": {
        "table": "commandes"
      }
    },
    {
      "id": "join_1",
      "type": "JOIN",
      "label": "INNER JOIN",
      "inputs": ["source_1", "source_2"],
      "parameters": {
        "join_type": "INNER",
        "condition": "c.id = o.client_id"
      }
    }
  ],
  "outputs": ["join_1"],
  "diagnostics": []
}
```

Le modèle doit permettre ultérieurement :

- La génération SQL.
- La modification graphique des requêtes.
- La comparaison de requêtes.
- L'analyse de provenance des attributs.
- L'intégration des plans physiques d'exécution.

Ces fonctionnalités avancées ne sont pas obligatoires pour le MVP.

## 8. Moteur de disposition matricielle

Ce composant constitue le cœur technique du projet.

Développer un algorithme déterministe qui transforme le graphe relationnel en une matrice de cellules positionnées et dimensionnées.

Chaque cellule graphique doit posséder au minimum :

```typescript
interface MatrixCell {
  id: string;
  nodeId: string | null;
  rowStart: number;
  rowSpan: number;
  columnStart: number;
  columnSpan: number;
  type: string;
  label: string;
  details?: string[];
  inputIds: string[];
  outputIds: string[];
}
```

### Règles de disposition

1. Identifier les sources de données.
2. Construire le graphe de dépendances entre opérateurs.
3. Déterminer un ordre topologique lorsque le graphe est acyclique.
4. Organiser verticalement les sources afin de maximiser la proximité des ensembles qui doivent être combinés.
5. Assigner les opérateurs aux colonnes de transformation.
6. Calculer les intervalles verticaux occupés par chaque ensemble.
7. Fusionner les cellules lorsque les ensembles convergent et que leurs intervalles sont compatibles.
8. Insérer des cellules de transit lorsque nécessaire.
9. Compacter la matrice sans altérer la sémantique des dépendances.
10. Valider l'absence de chevauchement entre les cellules.
11. Produire des connecteurs explicites pour les dépendances impossibles à représenter par la géométrie seule.

Le moteur doit chercher à minimiser :

- Le nombre de colonnes inutiles.
- Les espaces vides.
- Les croisements de connecteurs.
- La duplication visuelle des sources.
- Les déplacements verticaux.
- Les ambiguïtés de lecture.

La disposition doit être stable : une requête identique doit produire une matrice identique.

Ne jamais sacrifier la validité sémantique pour obtenir une représentation plus compacte.

Les fusions de cellules ne doivent pas englober accidentellement des relations qui ne participent pas à l'opération.

## 9. Opérateurs SQL à prendre en charge

### Priorité 1 — MVP

- SELECT
- SELECT DISTINCT
- FROM
- Alias de tables et de colonnes
- WHERE
- INNER JOIN
- LEFT JOIN
- RIGHT JOIN
- FULL OUTER JOIN
- CROSS JOIN
- GROUP BY
- Fonctions d'agrégation
- HAVING
- ORDER BY
- LIMIT
- OFFSET
- Expressions calculées

### Priorité 2

- WITH / CTE non récursives
- Sous-requêtes dans FROM
- UNION
- UNION ALL
- INTERSECT
- EXCEPT
- CASE WHEN
- Fonctions de fenêtrage
- Sous-requêtes scalaires
- EXISTS
- IN avec sous-requête

### Priorité 3 — Évolutions

- Sous-requêtes corrélées complexes
- CTE récursives
- LATERAL
- PIVOT / UNPIVOT
- INSERT INTO SELECT
- CREATE TABLE AS SELECT
- UPDATE
- DELETE
- MERGE

Pour toute construction non prise en charge, afficher un diagnostic explicite et conserver autant que possible le reste de la représentation.

Ne pas produire silencieusement une matrice sémantiquement incorrecte.

## 10. Dialectes SQL

Utiliser les capacités de SQLGlot pour prendre en charge progressivement :

- PostgreSQL
- Microsoft SQL Server / T-SQL
- MySQL
- SQLite
- Oracle
- Snowflake
- BigQuery
- Spark SQL
- DuckDB

Prioriser PostgreSQL et T-SQL pour les tests du MVP.

Conserver le dialecte d'origine dans le modèle intermédiaire.

## 11. Interaction entre le SQL et la matrice

Mettre en place une synchronisation visuelle bidirectionnelle de la sélection.

Lorsqu'un utilisateur sélectionne une cellule :

- Mettre en évidence le fragment SQL correspondant, lorsque sa localisation est disponible.
- Afficher ses propriétés.
- Mettre en évidence les cellules dont elle dépend.

Lorsqu'un utilisateur sélectionne une expression SQL :

- Identifier les opérateurs correspondants lorsque possible.
- Mettre en évidence les cellules associées.

Pour le MVP, le SQL demeure la source de vérité.

La modification graphique des opérateurs et la régénération automatique du SQL seront introduites ultérieurement.

## 12. Modes de visualisation

### Mode compact

Afficher uniquement :

- Les tables.
- Les opérateurs.
- Les conditions essentielles.
- Les regroupements.
- Les attributs de sortie.

### Mode détaillé

Afficher également :

- Les expressions complètes.
- Les alias.
- Les attributs utilisés.
- Les paramètres des opérateurs.
- Les dépendances.
- Les informations disponibles sur la provenance des attributs.

### Mode métier

Lorsque possible, afficher une description déterministe simplifiée des opérations.

Exemples :

- Filtrer les commandes payées.
- Regrouper les ventes par client.
- Calculer le montant total.
- Trier les résultats par montant décroissant.

Ce mode ne doit pas dépendre d'un LLM.

## 13. Data Lineage

Introduire une première capacité d'analyse de la provenance des attributs.

Par exemple :

```sql
SELECT
    c.nom,
    SUM(l.quantite * l.prix) AS total
FROM clients c
JOIN commandes o ON o.client_id = c.id
JOIN lignes l ON l.commande_id = o.id
GROUP BY c.nom;
```

Lorsque l'utilisateur sélectionne l'attribut `total`, mettre en évidence :

- `lignes.quantite`
- `lignes.prix`
- La multiplication.
- L'agrégation SUM.
- Les jointures et autres opérateurs nécessaires à la constitution du résultat.

Distinguer :

- La provenance directe des valeurs.
- Les dépendances liées à la sélection des lignes.
- Les dépendances liées au regroupement et au contexte relationnel.

Sans schéma de base de données, certaines références peuvent être ambiguës. Identifier explicitement ces situations plutôt que d'inventer leur provenance.

## 14. Design graphique

La matrice doit être visuellement compacte et privilégier une esthétique de document technique ou de tableau scientifique.

Utiliser :

- Des bordures fines.
- Des cellules rectangulaires adjacentes.
- Des regroupements visuellement explicites.
- Une typographie lisible.
- Des espacements limités.
- Des couleurs discrètes.

Proposition de codification :

- Gris : sources de données.
- Bleu : filtres.
- Vert : jointures.
- Orange : agrégations.
- Violet : projections et expressions calculées.
- Turquoise : opérations ensemblistes.
- Jaune discret : opérations conditionnelles.
- Rouge : erreurs et constructions non prises en charge.

La couleur ne doit jamais constituer le seul moyen d'identifier un opérateur.

Éviter les éléments décoratifs inutiles, les grandes cartes flottantes, les ombres prononcées et les connecteurs omniprésents.

L'interface doit permettre de comprendre une requête complexe d'un seul regard.

## 15. API backend

Implémenter les endpoints suivants :

### POST /api/v1/sql/analyze

Entrée :

```json
{
  "sql": "SELECT * FROM clients",
  "dialect": "postgres"
}
```

Sortie :

- Modèle relationnel intermédiaire.
- Graphe de dépendances.
- Informations de provenance disponibles.
- Diagnostics.
- Informations de localisation dans le code lorsque disponibles.

### POST /api/v1/sql/format

Retourne le SQL formaté.

### GET /api/v1/dialects

Retourne les dialectes disponibles.

### GET /api/v1/examples

Retourne les requêtes de démonstration.

### GET /health

Retourne l'état du service.

Documenter les contrats à l'aide d'OpenAPI.

Le moteur de disposition matricielle peut être implémenté en TypeScript dans le frontend afin de permettre le recalcul local de la représentation lors des changements de mode d'affichage.

## 16. Exportation

Permettre d'exporter la représentation dans les formats suivants :

- SVG.
- PNG.
- JSON du modèle relationnel intermédiaire.
- JSON de la disposition matricielle.
- SQL formaté.

L'export SVG doit produire un diagramme autonome, utilisable dans une documentation technique ou une présentation.

Prévoir une impression propre du diagramme.

## 17. Requêtes de démonstration

Intégrer au minimum les scénarios suivants :

1. Sélection simple.
2. Filtrage et projection.
3. Jointure entre deux tables.
4. Jointures successives entre quatre tables.
5. Agrégation avec GROUP BY et HAVING.
6. Calcul d'indicateurs financiers.
7. Plusieurs CTE indépendantes suivies de jointures.
8. UNION ALL.
9. Sous-requête dans FROM.
10. Fonction de fenêtrage.
11. Autojointure avec alias distincts.
12. LEFT JOIN avec filtre sur la relation de droite.
13. Réutilisation d'une même CTE dans plusieurs branches.
14. Requête SQL invalide.
15. Construction SQL valide, mais non prise en charge.

Ces exemples doivent être accessibles directement depuis l'interface.

## 18. Tests

Créer des tests unitaires pour :

- L'analyse syntaxique.
- La construction du modèle intermédiaire.
- La résolution des alias.
- Les dépendances entre opérateurs.
- La provenance des attributs.
- Le moteur de disposition matricielle.
- La détection des chevauchements.
- La stabilité des dispositions.
- Les constructions non prises en charge.
- La gestion des erreurs.

Tester particulièrement les situations dans lesquelles la géométrie pourrait donner une représentation incorrecte :

- Jointures externes.
- Sources non adjacentes.
- Réutilisation des CTE.
- Autojointures.
- Sous-requêtes imbriquées.
- Opérations ensemblistes.
- Dépendances multiples.

Lorsque pertinent, utiliser SQLite ou DuckDB dans les tests de développement pour vérifier certaines hypothèses sémantiques sur des jeux de données synthétiques.

L'application elle-même ne doit pas exécuter les requêtes SQL fournies par l'utilisateur.

Ajouter des tests Playwright couvrant :

- La saisie d'une requête.
- La génération du diagramme.
- La sélection d'une cellule.
- Le changement de dialecte.
- Le changement de thème.
- Le traitement des erreurs.
- L'exportation.

## 19. Sécurité et performance

- Ne jamais exécuter le SQL soumis par l'utilisateur.
- Ne jamais utiliser les expressions SQL comme du code Python ou JavaScript.
- Échapper les contenus affichés.
- Limiter la taille des requêtes.
- Limiter la complexité et la profondeur des expressions analysées.
- Prévoir des délais maximaux d'analyse.
- Éviter de journaliser le contenu SQL par défaut.
- Éviter toute transmission à un service externe.
- Ajouter un mécanisme de debounce dans l'éditeur.
- Annuler ou ignorer les réponses d'analyse devenues obsolètes.
- Prévoir un mécanisme de rendu efficace pour les matrices volumineuses.

L'application doit pouvoir fonctionner entièrement sur une infrastructure locale.

## 20. Structure du projet

Proposition initiale :

```text
sql-transformation-matrix/
├── backend/
│   ├── app/
│   │   ├── api/
│   │   ├── parser/
│   │   ├── relational/
│   │   ├── lineage/
│   │   ├── models/
│   │   └── main.py
│   ├── tests/
│   └── pyproject.toml
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── editor/
│   │   ├── matrix/
│   │   │   ├── layout/
│   │   │   ├── renderer/
│   │   │   └── interactions/
│   │   ├── lineage/
│   │   ├── services/
│   │   ├── types/
│   │   └── App.tsx
│   └── tests/
├── examples/
├── docs/
├── docker-compose.yml
└── README.md
```

Adapter cette structure si nécessaire, sans introduire de complexité architecturale injustifiée.

## 21. Méthode de réalisation

Procéder par incréments fonctionnels.

### Phase 1 — Preuve de concept

- Initialiser le projet.
- Intégrer SQLGlot.
- Construire le modèle relationnel intermédiaire.
- Développer le premier algorithme matriciel.
- Afficher une requête avec plusieurs jointures successives.
- Valider visuellement le principe des cellules fusionnées.

### Phase 2 — Application utilisable

- Intégrer Monaco Editor.
- Connecter l'éditeur au backend.
- Ajouter les interactions avec les cellules.
- Ajouter les modes compact et détaillé.
- Implémenter les exports.
- Intégrer les exemples.

### Phase 3 — Requêtes complexes

- Ajouter les CTE.
- Ajouter les sous-requêtes.
- Ajouter les opérations ensemblistes.
- Ajouter les fonctions de fenêtrage.
- Améliorer le moteur de disposition.

### Phase 4 — Validation

- Exécuter les tests.
- Vérifier les représentations dans un navigateur.
- Examiner les captures d'écran.
- Corriger les problèmes ergonomiques.
- Documenter les limitations.
- Finaliser le déploiement Docker.

Ne pas attendre une validation humaine entre chaque phase, sauf en présence d'un blocage réel.

## 22. Critères d'acceptation

Le MVP est considéré comme fonctionnel si :

- Une requête SQL peut être saisie ou collée dans l'interface.
- La représentation matricielle est générée automatiquement.
- Les cellules sont réellement fusionnées selon les dépendances.
- Les jointures successives sont immédiatement compréhensibles.
- Les opérateurs indépendants demeurent visuellement distincts.
- Les conditions SQL sont consultables.
- La sélection des cellules permet d'inspecter les transformations.
- La représentation peut être exportée.
- Les requêtes non prises en charge génèrent des diagnostics explicites.
- Les tests automatisés réussissent.
- L'application peut être démarrée localement avec Docker Compose.

## 23. Instructions finales

Commencer par examiner le répertoire de travail, puis réaliser l'application.

Ne pas se limiter à produire un plan d'architecture.

Implémenter les composants, installer les dépendances, démarrer les services, exécuter les tests et vérifier le fonctionnement de l'interface dans un navigateur.

Utiliser des captures d'écran pour valider la qualité visuelle de la matrice.

Favoriser une solution simple, fonctionnelle, modulaire et extensible plutôt qu'une architecture prématurément complexe.

Documenter les décisions techniques importantes, les hypothèses, les limitations et les écarts par rapport aux exigences.

Le principal objectif de cette première version est de démontrer qu'une représentation matricielle des transformations relationnelles peut constituer une alternative pertinente aux représentations graphiques traditionnelles des requêtes SQL.

La matrice de transformation constitue le produit. L'éditeur SQL constitue son moyen d'alimentation.

# Plan de réalisation — SQL Transformation Matrix (STM)

> 🇬🇧 [English version](../en/initial-plan.md)
>
> Document historique : plan rédigé avant la réalisation. Certaines décisions ont évolué (placement des colonnes, dépendances frontend) ; voir [Décisions, hypothèses et limitations](decisions.md).

Source des exigences : [cahier des charges](specification.md). Les numéros « § » renvoient à ses sections.

## 1. État de départ

- Le répertoire `d:\Workspace\querygami` ne contient que le cahier des charges : aucun code existant, pas de dépôt git.
- Outils présents : Python 3.12.10, Node 22.14 / npm 10.9, Docker 29.6 + Compose v5.3, git 2.55.
- Outils absents : `uv`, `pnpm`. Le plan utilise donc `venv` + `pip` et `npm`.

## 2. Décisions structurantes

| # | Décision | Raison |
|---|----------|--------|
| D1 | Le projet est créé à la racine du répertoire (`backend/`, `frontend/`, …), sans sous-dossier `sql-transformation-matrix/`. | Le répertoire de travail est déjà dédié au projet. |
| D2 | Le backend produit le modèle intermédiaire, le graphe, la provenance et les diagnostics. Le moteur de disposition est en TypeScript dans le frontend, sous forme de fonctions pures. | Autorisé par le § 15 ; le changement de mode d'affichage se recalcule sans appel réseau. |
| D3 | Les types TypeScript du contrat sont générés depuis le schéma OpenAPI (`openapi-typescript`), et le fichier généré est versionné. | Un seul contrat (Pydantic), pas de dérive entre backend et frontend. |
| D4 | Chaque occurrence d'une table est une ligne de la matrice. L'ordre vertical est l'ordre de parcours en profondeur du plan, dans l'ordre du SQL. | Dans un arbre, les feuilles de tout opérateur sont alors contiguës : la fusion est toujours possible sans connecteur et ne peut pas englober une relation étrangère. |
| D5 | Les entrées d'une jointure ne sont jamais réordonnées. | Stabilité, et le côté préservé d'une jointure externe reste lisible (haut = gauche). |
| D6 | CTE utilisée une fois : son sous-plan est intégré géométriquement, avec une étiquette de portée. CTE utilisée plusieurs fois : sous-plan dessiné une seule fois, relié géométriquement à son premier consommateur ; les autres consommateurs reçoivent une cellule de référence dans la colonne des sources et un connecteur SVG. | Évite la duplication visuelle (§ 8) sans laisser croire à une partition des données (§ 5). |
| D7 | Les sous-requêtes de prédicat (`EXISTS`, `IN`, scalaire) sont représentées comme une convergence : la cellule du filtre ou de la projection couvre aussi les lignes de la sous-requête, avec un rôle explicite (SEMI, ANTI, SCALAIRE). | Elles participent réellement à l'opération ; cela reste dans la grammaire matricielle et limite les connecteurs au seul cas D6. |
| D8 | Le contenu d'une cellule est une liste de lignes de texte (libellé + détails), tronquées par ellipse, sans retour à la ligne libre. | Rend la mise en page déterministe et permet un export SVG en `<rect>` + `<text>` purs, lisible dans une documentation ou une présentation. |
| D9 | Une colonne « Résultat » est ajoutée après la dernière transformation. | Exigé par le § 5 ; l'exemple ASCII du § 6 s'arrête au tri. |
| D10 | Monaco est servi depuis le paquet npm local, avec ses workers construits par Vite. | Le chargeur par défaut de `@monaco-editor/react` télécharge Monaco depuis un CDN, ce qui contredit le § 19. |
| D11 | Interface en français, chaînes regroupées dans un seul module. | Cohérent avec le cahier des charges ; traduction ultérieure possible sans bibliothèque i18n. |
| D12 | Dépendances frontend limitées à : `@monaco-editor/react`, `monaco-editor`, `react-resizable-panels`, `zustand`. Zoom et déplacement par un hook maison. | Simplicité (§ 3, § 23). |

## 3. Architecture cible

```text
querygami/
├── backend/
│   ├── app/
│   │   ├── main.py            # FastAPI, CORS, limites, /health
│   │   ├── config.py          # variables d'environnement (pydantic-settings)
│   │   ├── api/               # routes v1 : analyze, format, dialects, examples
│   │   ├── models/            # contrats Pydantic (modèle intermédiaire, diagnostics, provenance)
│   │   ├── parser/            # SQLGlot : analyse, erreurs, localisation, garde-fous
│   │   ├── relational/        # AST → modèle intermédiaire, graphe, constructions non prises en charge
│   │   ├── lineage/           # provenance des attributs
│   │   └── business/          # phrases du mode métier (gabarits déterministes)
│   ├── tests/
│   ├── pyproject.toml
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── components/        # barre supérieure, panneaux, inspection
│   │   ├── editor/            # Monaco, debounce, marqueurs, décorations
│   │   ├── matrix/
│   │   │   ├── layout/        # moteur de disposition (pur, sans React)
│   │   │   ├── renderer/      # CSS Grid + calque SVG des connecteurs
│   │   │   └── interactions/  # zoom, déplacement, sélection, plein écran
│   │   ├── lineage/           # surbrillance de provenance
│   │   ├── export/            # SVG, PNG, JSON, SQL, impression
│   │   ├── services/          # client API, annulation des réponses obsolètes
│   │   ├── state/             # magasin zustand
│   │   ├── types/             # types générés depuis OpenAPI + types de disposition
│   │   └── App.tsx
│   ├── tests/                 # Playwright
│   ├── nginx.conf
│   └── Dockerfile
├── examples/                  # 15 requêtes de démonstration (.sql + métadonnées)
├── docs/                      # décisions, grammaire visuelle, limitations
├── docker-compose.yml
├── .env.example
└── README.md
```

Pipeline (§ 7) : SQL → SQLGlot → AST → **modèle intermédiaire** → graphe de dépendances → *(HTTP)* → **disposition matricielle** → rendu CSS Grid + SVG.

## 4. Modèle intermédiaire (contrat `analyze`)

```text
AnalyzeResponse
├── model
│   ├── version, dialect
│   ├── nodes[]      id, type, label, alias, scope, inputs[], parameters,
│   │                expressions[], attributesUsed[], outputAttributes[],
│   │                span {start, end} | null, business (phrase métier) | null
│   ├── edges[]      from, to, kind (DATA | PREDICATE | REFERENCE), role (LEFT | RIGHT | INPUT | SEMI | ANTI | SCALAR)
│   ├── scopes[]     id, kind (ROOT | CTE | SUBQUERY), name, parent
│   └── outputs[]
├── lineage[]        attribut de sortie → colonnes sources, nœuds impliqués,
│                    nature (VALUE | FILTER | CONTEXT), ambiguous + candidats
└── diagnostics[]    code, severity, message, span | null
```

Types de nœuds : `TABLE_SCAN`, `CTE_REF`, `VALUES`, `JOIN`, `FILTER` (WHERE et HAVING, distingués par `parameters.phase`), `AGGREGATE`, `WINDOW`, `PROJECT`, `DISTINCT`, `SORT`, `LIMIT` (avec OFFSET), `SET_OP`, `RESULT`, `UNSUPPORTED`.

Ordre logique par bloc SELECT : sources → jointures (ordre du SQL) → WHERE → GROUP BY / agrégats → HAVING → fenêtrage → projection → DISTINCT → ORDER BY → LIMIT / OFFSET → résultat. C'est un plan logique, présenté comme tel dans l'interface (§ 6).

Règles :

- Identifiants déterministes (`type` + rang dans le parcours).
- Une jointure porte `join_type`, `condition` complète et `preserved` (LEFT, RIGHT, BOTH, NONE).
- Toute construction de priorité 3 (§ 9) devient un nœud `UNSUPPORTED` portant son fragment SQL, plus un diagnostic ; le reste du plan est conservé. Si le reste ne peut pas être construit sans risque d'erreur sémantique, la réponse ne contient que les diagnostics.
- Colonne non qualifiée avec plusieurs sources dans la portée, ou `SELECT *` : provenance marquée ambiguë avec la liste des candidats, jamais devinée (§ 13).

## 5. Moteur de disposition matricielle

Signature : `layout(model, options) → MatrixLayout { rows, columns, cells: MatrixCell[], connectors[], columnHeaders[], warnings[] }`. Fonction pure, sans accès au DOM.

1. **Normalisation** : construction du graphe à partir de `edges`, vérification d'acyclicité, ordre topologique stable (départage par identifiant).
2. **Lignes** : une ligne par feuille (`TABLE_SCAN`, `VALUES`, cellule de référence D6), dans l'ordre du parcours en profondeur.
3. **Intervalle vertical** d'un nœud : union des intervalles de ses entrées géométriques (`DATA`, `PREDICATE`). Contigu par construction (D4).
4. **Colonnes** : sources en colonne 0 ; un opérateur est placé en `1 + max(colonne de ses entrées)` (au plus tôt). `RESULT` occupe la dernière colonne sur toutes les lignes.
5. **Transit** : entre la colonne d'un nœud et celle de son consommateur, une seule cellule neutre fusionnée horizontalement (`nodeId: null`).
6. **Compaction** : suppression des colonnes vides, fusion des transits consécutifs. Aucune compaction ne modifie un intervalle vertical.
7. **Connecteurs** : un connecteur par arête `REFERENCE`, de la sortie de la CTE vers la cellule de référence ; tracé orthogonal dans les gouttières, ordre d'empilement stable.
8. **Validation** : grille d'occupation. Un chevauchement, un trou non déclaré ou un intervalle non contigu lève une erreur de disposition affichée comme diagnostic rouge, jamais une matrice fausse.
9. **En-têtes de colonnes** : « Sources », « Jointure n », « Filtrage », … si toutes les cellules de la colonne ont la même catégorie ; sinon « Étape n ».

Invariants testés sur tout le corpus : pas de chevauchement ; intervalle d'un opérateur = union de ses entrées ; aucune ligne étrangère sous une cellule fusionnée ; deux exécutions donnent un JSON identique octet pour octet.

Rendu : `grid-row` / `grid-column` avec `span`, pistes dimensionnées par le navigateur. Les modes compact, détaillé et métier ne changent que les lignes de texte des cellules, pas la géométrie logique. L'export SVG relit les tailles de pistes résolues (`getComputedStyle`) et redessine cellules, textes et connecteurs sans `foreignObject` ; le PNG est une rastérisation de ce SVG.

## 6. Phases

Chaque phase se termine par ses tests au vert et une vérification visuelle dans le navigateur (captures d'écran). Pas d'attente de validation entre les phases, sauf blocage réel (§ 21).

### Phase 0 — Amorçage

- `git init`, `.gitignore`, `.env.example`, squelette backend (FastAPI + `/health`) et frontend (Vite, React, TypeScript, Tailwind).
- Proxy Vite vers le backend, scripts de démarrage, Vitest et Pytest opérationnels sur un test trivial.
- **Vérification technique à faire ici** : précision des positions (ligne, colonne, décalage) que SQLGlot fournit sur les nœuds de l'AST dans la version installée. Si elles sont insuffisantes, la localisation s'appuiera sur le flux de jetons du tokenizer. Le résultat fixe la stratégie du champ `span`.

Sortie : les deux services démarrent, `/health` répond, la page s'affiche.

### Phase 1 — Preuve de concept (cœur du risque)

- Backend : analyse SQLGlot, contrats Pydantic, construction du modèle pour un SELECT à jointures, WHERE, GROUP BY, ORDER BY ; endpoint `analyze`.
- Frontend : moteur de disposition (étapes 1 à 8), rendu CSS Grid minimal, zone de texte simple en guise d'éditeur.
- Tests : modèle de la requête de référence du § 6 ; invariants de disposition ; instantané de la disposition attendue (4 lignes, cellules de jointure couvrant 2, 3 puis 4 lignes).

Sortie : la requête du § 6 s'affiche avec des cellules réellement fusionnées, conforme au schéma ASCII, capture d'écran à l'appui.

### Phase 2 — Application utilisable

- Reste de la priorité 1 : DISTINCT, HAVING, LIMIT / OFFSET, toutes les jointures (côté préservé indiqué par un marqueur textuel et graphique), alias, expressions calculées.
- Monaco local (D10) : coloration, numéros de ligne, formatage via `/format`, marqueurs d'erreur, analyse après 400 ms d'inactivité, réponses obsolètes annulées (`AbortController` + numéro de séquence).
- Disposition de l'interface : barre supérieure, panneau éditeur redimensionnable et masquable, matrice, panneau d'inspection.
- Interactions : sélection, surbrillance des dépendances amont et aval, zoom, ajustement, déplacement, plein écran.
- Synchronisation bidirectionnelle SQL ↔ cellules à partir des `span`.
- Modes compact et détaillé ; thèmes clair et sombre ; codification des couleurs du § 14, toujours doublée d'un libellé et d'un pictogramme.
- Endpoints `dialects`, `examples`, `format` ; exemples 1 à 6, 11, 12, 14.
- Exports : JSON du modèle, JSON de la disposition, SQL formaté, SVG, PNG, feuille de style d'impression.
- Garde-fous : taille maximale du SQL, nombre de jetons, profondeur de l'AST, délai maximal d'analyse, SQL absent des journaux.

Sortie : parcours complet saisie → matrice → inspection → export sur les requêtes de priorité 1.

### Phase 3 — Requêtes complexes

- CTE non récursives (D6), sous-requêtes dans FROM, portées affichées.
- Opérations ensemblistes (cellule fusionnée turquoise, opérateur explicite).
- Fonctions de fenêtrage, CASE WHEN.
- Sous-requêtes scalaires, EXISTS, IN (D7) ; corrélation simple signalée, corrélation complexe → `UNSUPPORTED`.
- Connecteurs SVG et cellules de référence ; amélioration de la compaction.
- Provenance des attributs (VALUE, FILTER, CONTEXT, ambiguïtés) et surbrillance à la sélection d'un attribut de sortie.
- Mode métier : gabarits déterministes par type d'opérateur.
- Diagnostics pour toute la priorité 3 ; exemples 7 à 10, 13, 15.
- Performance : cellules mémoïsées, `content-visibility`, plafond de nœuds avec diagnostic.

Sortie : les 15 exemples produisent soit une matrice valide, soit un diagnostic explicite.

### Phase 4 — Validation et livraison

- Pytest et Vitest complets (liste du § 18), dont les cas où la géométrie pourrait tromper : jointures externes, autojointures, CTE réutilisées, sous-requêtes imbriquées, opérations ensemblistes.
- Tests de développement sur DuckDB ou SQLite avec données synthétiques pour valider les hypothèses sémantiques du modèle (par exemple l'effet d'un filtre sur la table de droite d'un LEFT JOIN). L'application n'exécute jamais de SQL.
- Playwright : saisie, génération, sélection d'une cellule, changement de dialecte, changement de thème, erreur, export.
- Revue des captures d'écran des 15 exemples dans les deux thèmes ; corrections ergonomiques.
- Docker : image backend (uvicorn), image frontend (build puis nginx avec proxy `/api`), `docker compose up` fonctionnel, variables `STM_MAX_SQL_BYTES`, `STM_ANALYZE_TIMEOUT_MS`, `STM_CORS_ORIGINS`, `STM_LOG_SQL`, `STM_WEB_PORT`.
- `README.md` et `docs/` : décisions, hypothèses, limitations, écarts par rapport aux exigences.

Sortie : les onze critères d'acceptation du § 22 sont vérifiés un par un et consignés dans le README.

## 7. Risques et parades

| Risque | Parade |
|--------|--------|
| Localisation SQL imprécise dans SQLGlot | Vérification en phase 0 ; repli sur les jetons ; `span` nul plutôt qu'approximatif (§ 4 : « lorsque fiable »). |
| Disposition incorrecte sur un graphe non arborescent | Cellules de référence (D6) : la partie géométrique reste un arbre ; validation bloquante à l'étape 8. |
| Fidélité de l'export SVG au rendu écran | Texte en lignes discrètes (D8), tailles relues dans le navigateur, comparaison visuelle en phase 4. |
| Délai d'analyse non interruptible (SQLGlot est synchrone) | Limites de taille, de jetons et de profondeur appliquées avant l'analyse ; exécution hors boucle d'événements avec délai et plafond de concurrence. |
| Dérive du périmètre (priorité 3, édition graphique) | Hors MVP : diagnostic explicite uniquement. |
| Matrice illisible sur de très grandes requêtes | Mode compact par défaut au-delà d'un seuil, ajustement automatique, plafond de nœuds. |

## 8. Écarts assumés par rapport au cahier des charges

- Structure à la racine du répertoire (D1).
- Colonne « Résultat » ajoutée à l'exemple du § 6 (D9).
- Connecteurs SVG réservés aux CTE réutilisées ; les sous-requêtes de prédicat passent par la géométrie (D7).
- `pip` et `npm` à la place d'outils non installés.

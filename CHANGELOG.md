# Changelog · Journal des modifications

All notable changes to this project are documented in this file. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

Toutes les modifications notables du projet sont consignées dans ce fichier. Le format suit [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et le projet applique le [versionnage sémantique](https://semver.org/lang/fr/).

## [Unreleased] · [Non publié]

## [0.2.0] — 2026-12-05

### Added · Ajouté

- 🇬🇧 Images published on Docker Hub for `linux/amd64` and `linux/arm64` (`artificifrancis/querygami-backend` and `artificifrancis/querygami-frontend`), with a ready-to-use `deploy/compose.yaml`: no clone or build needed.
  🇫🇷 Images publiées sur Docker Hub pour `linux/amd64` et `linux/arm64` (`artificifrancis/querygami-backend` et `artificifrancis/querygami-frontend`), avec un fichier `deploy/compose.yaml` prêt à l'emploi : ni clonage ni construction nécessaires.
- 🇬🇧 English interface, alongside French: chosen from the browser language, switchable from the top bar and remembered. Diagnostics, labels, business descriptions and demo query titles come in both languages (`locale` parameter of the API, English by default).
  🇫🇷 Interface en anglais, en plus du français : choisie selon la langue du navigateur, modifiable depuis la barre supérieure et mémorisée. Diagnostics, libellés, descriptions métier et titres des requêtes de démonstration existent dans les deux langues (paramètre `locale` de l'API, anglais par défaut).

### Changed · Modifié

- 🇬🇧 The project license changes from MIT to the GNU Affero General Public License, version 3 (AGPL-3.0-only). Version 0.1.0 remains available under MIT.
  🇫🇷 La licence du projet passe de MIT à la licence publique générale GNU Affero, version 3 (AGPL-3.0-only). La version 0.1.0 reste disponible sous MIT.

## [0.1.0] — 2026-12-05

First public version · Première version publique.

### Added · Ajouté

- 🇬🇧 SQL analysis with SQLGlot for nine dialects, with size, token, depth, node-count and timeout guards; SQL is never executed.
  🇫🇷 Analyse SQL avec SQLGlot pour neuf dialectes, avec garde-fous de taille, de jetons, de profondeur, de nombre d'opérateurs et de durée ; le SQL n'est jamais exécuté.
- 🇬🇧 Dialect-independent relational model: joins, filters, aggregation, windows, projection, set operations, CTEs, derived tables, predicate subqueries, scopes and source locations.
  🇫🇷 Modèle relationnel indépendant du dialecte : jointures, filtres, agrégation, fenêtrage, projection, opérations ensemblistes, CTE, tables dérivées, sous-requêtes de prédicat, portées et localisations.
- 🇬🇧 Column-level lineage in three facets (values, row selection, context), with explicit ambiguities.
  🇫🇷 Provenance au niveau des colonnes en trois facettes (valeurs, sélection des lignes, contexte), avec ambiguïtés explicites.
- 🇬🇧 Deterministic matrix layout engine with merged cells, transits, alignment by operation kind, scope frames, reference connectors and tiling validation.
  🇫🇷 Moteur de disposition matricielle déterministe : cellules fusionnées, transits, alignement par nature d'opération, cadres de portée, connecteurs de référence et validation du pavage.
- 🇬🇧 Web interface: Monaco editor, two-way selection, inspection panel, compact, detailed and business modes, light and dark themes, zoom, panning, full screen.
  🇫🇷 Interface web : éditeur Monaco, sélection bidirectionnelle, panneau d'inspection, modes compact, détaillé et métier, thèmes clair et sombre, zoom, déplacement, plein écran.
- 🇬🇧 Exports: SVG, PNG, model JSON, layout JSON, formatted SQL, print.
  🇫🇷 Exportations : SVG, PNG, JSON du modèle, JSON de la disposition, SQL formaté, impression.
- 🇬🇧 Diagnostics for unsupported constructs and for WHERE filters that cancel an outer join.
  🇫🇷 Diagnostics pour les constructions non prises en charge et pour les filtres WHERE qui annulent une jointure externe.
- 🇬🇧 15 demo queries, Pytest, Vitest and Playwright suites, Docker Compose deployment, bilingual documentation.
  🇫🇷 15 requêtes de démonstration, suites Pytest, Vitest et Playwright, déploiement Docker Compose, documentation bilingue.

[Unreleased]: https://github.com/brucelightyear/querygami/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/brucelightyear/querygami/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/brucelightyear/querygami/releases/tag/v0.1.0

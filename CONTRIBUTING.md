# Contributing to Querygami · Contribuer à Querygami

[English](#english) · [Français](#français)

---

## English

Thank you for your interest in Querygami! Bug reports, ideas, documentation fixes and code are all welcome, **in English or French**.

### Before you start

- Search the [existing issues](https://github.com/brucelightyear/querygami/issues) first.
- For anything larger than a small fix, open an issue to discuss the approach before writing code. The layout engine in particular rests on invariants (see [architecture decisions](docs/en/architecture-decisions.md)) that a change must preserve.
- By contributing, you agree that your contribution is licensed under the [GNU Affero General Public License, version 3](LICENSE) (AGPL-3.0-only) and that you follow the [code of conduct](CODE_OF_CONDUCT.md).

### Setting up

Prerequisites: Python 3.11+, Node.js 22.22+ (or 24.15+), and optionally Docker.

```bash
git clone https://github.com/brucelightyear/querygami.git
cd querygami

cd backend
python -m venv .venv
.venv/bin/pip install -r requirements.txt pytest httpx duckdb   # Windows: .venv\Scripts\pip
cd ../frontend
npm install
npx playwright install chromium
```

Run the backend (`.venv/bin/python -m uvicorn app.main:app --reload --port 8000` in `backend/`) and the frontend (`npm run dev` in `frontend/`), then open <http://localhost:5173>.

### Branches and pull requests

`main` is protected: every change goes through a pull request, and it can only be merged once the four CI checks pass (backend, frontend, end-to-end, Docker). Force pushes and deletion of `main` are blocked.

1. Fork the repository (or, for maintainers, create a branch) from an up-to-date `main`.
2. Name the branch after its purpose: `feat/…`, `fix/…`, `docs/…`, `refactor/…`, `test/…` or `chore/…`, for example `fix/natural-join-columns`.
3. Open a pull request against `main`; a draft is welcome to discuss early. The maintainer is asked for a review automatically.
4. Resolve review conversations, then the pull request is **squash-merged**: it becomes a single commit on `main`, titled after the pull request. Write that title as a good commit message.
5. The branch is deleted automatically after the merge.

Dependabot pull requests for patch and minor updates are merged automatically once CI passes; major updates are reviewed by hand.

### Checks to run before a pull request

```bash
cd backend && .venv/bin/python -m pytest
cd frontend && npm run typecheck && npx vitest run && npx playwright test
```

Continuous integration runs the same checks, plus a Docker build.

### Guidelines

- **Never execute user SQL.** The application only parses it. DuckDB is allowed in tests only, on synthetic data.
- **Never draw a wrong matrix.** An unsupported construct must produce an `UNSUPPORTED` node and a diagnostic, not an approximate picture.
- **Keep the layout deterministic.** The same model must always produce the same layout; tests compare outputs byte for byte.
- **Contract changes**: when you change a Pydantic model in `backend/app/models`, regenerate the TypeScript types (`python backend/scripts/export_openapi.py`, then `npm run gen:api` in `frontend/`) and the layout test fixtures (`python backend/scripts/export_fixtures.py`).
- **New SQL construct**: add a backend test (model and lineage), a layout test if the geometry changes, and, if relevant, a demo query in `examples/` (listed in `examples/index.json`).
- **Visual changes**: attach before and after screenshots to the pull request (`node frontend/scripts/screenshots.mjs` helps).
- **Documentation is bilingual**: when you change a document in `docs/en/`, update its counterpart in `docs/fr/` (or say in the pull request that a translation is needed, and someone will help).
- **Style**: Python follows PEP 8 with type hints; TypeScript is strict. Existing code comments are in French; new comments may be written in English or French.
- **Commits**: small, focused commits with a clear message. [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`…) are appreciated but not required.

### Reporting bugs

Use the bug report template and include the SQL query (anonymized if needed), the dialect, what you expected and what you got. A screenshot or the exported layout JSON is very helpful.

---

## Français

Merci de votre intérêt pour Querygami ! Signalements de bogues, idées, corrections de documentation et code sont tous bienvenus, **en français ou en anglais**.

### Avant de commencer

- Consultez d'abord les [issues existantes](https://github.com/brucelightyear/querygami/issues).
- Pour toute modification plus importante qu'une petite correction, ouvrez une issue afin de discuter de l'approche avant d'écrire du code. Le moteur de disposition, en particulier, repose sur des invariants (voir les [décisions techniques](docs/fr/decisions.md)) qu'une modification doit préserver.
- En contribuant, vous acceptez que votre contribution soit publiée sous la [licence publique générale GNU Affero, version 3](LICENSE) (AGPL-3.0-only) et vous vous engagez à respecter le [code de conduite](CODE_OF_CONDUCT.md).

### Installation

Prérequis : Python 3.11 ou plus récent, Node.js 22.22 (ou 24.15) ou plus récent et, si vous le souhaitez, Docker.

```bash
git clone https://github.com/brucelightyear/querygami.git
cd querygami

cd backend
python -m venv .venv
.venv/bin/pip install -r requirements.txt pytest httpx duckdb   # Windows : .venv\Scripts\pip
cd ../frontend
npm install
npx playwright install chromium
```

Lancez le backend (`.venv/bin/python -m uvicorn app.main:app --reload --port 8000` dans `backend/`) et le frontend (`npm run dev` dans `frontend/`), puis ouvrez <http://localhost:5173>.

### Branches et pull requests

`main` est protégée : toute modification passe par une pull request, qui ne peut être fusionnée qu'une fois les quatre vérifications de l'intégration continue réussies (backend, frontend, bout en bout, Docker). Les poussées forcées et la suppression de `main` sont bloquées.

1. Créez un fork du dépôt (ou, pour les mainteneurs, une branche) à partir d'un `main` à jour.
2. Nommez la branche selon son objet : `feat/…`, `fix/…`, `docs/…`, `refactor/…`, `test/…` ou `chore/…`, par exemple `fix/colonnes-natural-join`.
3. Ouvrez une pull request vers `main` ; un brouillon est bienvenu pour discuter tôt. La revue du mainteneur est demandée automatiquement.
4. Résolvez les conversations de revue ; la pull request est ensuite **fusionnée par squash** : elle devient un seul commit sur `main`, qui porte le titre de la pull request. Rédigez ce titre comme un bon message de commit.
5. La branche est supprimée automatiquement après la fusion.

Les pull requests de Dependabot pour les mises à jour correctives et mineures sont fusionnées automatiquement une fois l'intégration continue réussie ; les mises à jour majeures sont revues à la main.

### Vérifications avant une pull request

```bash
cd backend && .venv/bin/python -m pytest
cd frontend && npm run typecheck && npx vitest run && npx playwright test
```

L'intégration continue exécute les mêmes vérifications, ainsi qu'une construction Docker.

### Règles

- **Ne jamais exécuter le SQL de l'utilisateur.** L'application se contente de l'analyser. DuckDB n'est autorisé que dans les tests, sur des données synthétiques.
- **Ne jamais dessiner une matrice fausse.** Une construction non prise en charge doit produire un nœud `UNSUPPORTED` et un diagnostic, pas une image approximative.
- **Garder la disposition déterministe.** Un même modèle doit toujours produire la même disposition ; les tests comparent les sorties octet par octet.
- **Modification du contrat** : lorsque vous modifiez un modèle Pydantic dans `backend/app/models`, régénérez les types TypeScript (`python backend/scripts/export_openapi.py`, puis `npm run gen:api` dans `frontend/`) et les modèles de test de la disposition (`python backend/scripts/export_fixtures.py`).
- **Nouvelle construction SQL** : ajoutez un test backend (modèle et provenance), un test de disposition si la géométrie change et, si c'est pertinent, une requête de démonstration dans `examples/` (référencée dans `examples/index.json`).
- **Modification visuelle** : joignez des captures avant et après à la pull request (`node frontend/scripts/screenshots.mjs` peut aider).
- **La documentation est bilingue** : lorsque vous modifiez un document de `docs/fr/`, mettez à jour son équivalent dans `docs/en/` (ou indiquez dans la pull request qu'une traduction est nécessaire, quelqu'un vous aidera).
- **Style** : le Python suit PEP 8 avec des annotations de type ; le TypeScript est en mode strict. Les commentaires existants sont en français ; les nouveaux peuvent être rédigés en français ou en anglais.
- **Commits** : petits et ciblés, avec un message clair. Les [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`…) sont appréciés mais pas obligatoires.

### Signaler un bogue

Utilisez le modèle de signalement et indiquez la requête SQL (anonymisée si nécessaire), le dialecte, le résultat attendu et le résultat obtenu. Une capture d'écran ou le JSON de disposition exporté aide beaucoup.

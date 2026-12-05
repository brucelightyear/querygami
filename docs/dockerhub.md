# Querygami

**See a SQL query instead of deciphering it.** Querygami turns SQL queries into *transformation matrices*: every table is a row, every step a column, every join a merged cell.

![Querygami](https://raw.githubusercontent.com/brucelightyear/querygami/main/docs/assets/social-card.png)

Querygami is made of two images, published for `linux/amd64` and `linux/arm64`:

| Image | Role |
| --- | --- |
| [`artificifrancis/querygami-frontend`](https://hub.docker.com/r/artificifrancis/querygami-frontend) | Web interface (nginx), proxies `/api` to the backend |
| [`artificifrancis/querygami-backend`](https://hub.docker.com/r/artificifrancis/querygami-backend) | API: SQL analysis with SQLGlot and relational model |

Your SQL is parsed, **never executed**, never logged by default, and never sent to a third party.

## Quick start

```bash
curl -fsSLO https://raw.githubusercontent.com/brucelightyear/querygami/main/deploy/compose.yaml
docker compose up -d
```

Then open <http://localhost:8080>. The interface is available in English and French.

## Tags

| Tag | Content |
| --- | --- |
| `latest` | Latest release |
| `X.Y.Z`, `X.Y` | A given release, for example `0.2.0` or `0.2` |
| `edge` | Current development state, built on demand |

Pin a version with `QUERYGAMI_VERSION=0.2.0 docker compose up -d`.

## Configuration

| Variable | Image | Default | Description |
| --- | --- | --- | --- |
| `STM_WEB_PORT` | (Compose) | `8080` | Published port |
| `STM_BACKEND_URL` | frontend | `http://backend:8000` | Backend address seen by nginx |
| `STM_MAX_SQL_BYTES` | backend | `100000` | Maximum query size |
| `STM_MAX_TOKENS` | backend | `20000` | Maximum number of tokens |
| `STM_MAX_NESTING_DEPTH` | backend | `64` | Maximum parenthesis depth |
| `STM_MAX_NODES` | backend | `2000` | Maximum number of operators in a model |
| `STM_ANALYZE_TIMEOUT_MS` | backend | `5000` | Analysis timeout |
| `STM_MAX_CONCURRENT_ANALYSES` | backend | `4` | Concurrent analyses |
| `STM_LOG_SQL` | backend | `false` | Log submitted SQL |

The backend runs as an unprivileged user and works with a read-only file system.

## Links

- Source code, documentation and issues: <https://github.com/brucelightyear/querygami>
- License: [AGPL-3.0](https://github.com/brucelightyear/querygami/blob/main/LICENSE). If you run a modified version as a network service, you must offer its source code to its users.

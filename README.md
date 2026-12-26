# NASA-FireDB

NASA-FireDB is a read-only web dashboard and API for exploring historical NASA FIRMS fire detections stored in SQL Server. It compares two physical database designs over the same 5,452,404 stored observations: a rowstore **Traditional** database and a columnstore **Advanced** database.

The project was built as a university database project. It includes a FastAPI backend, a React/Vite dashboard, read-only SQL analysis tools, a live benchmark endpoint, and detailed technical documentation.

> **Data and security notice:** This repository contains application source code only. It does **not** include SQL Server databases, database backups, raw fire datasets, credentials, or local environment files. The application expects existing local databases named `NASA_FireDB_Traditional` and `NASA_FireDB_Advanced`; it does not create or modify SQL Server data, schemas, indexes, permissions, or settings.

## Project Demo

![NASA-FireDB demo](docs/demo.gif)

## Purpose and features

The dashboard demonstrates how physical database design affects analytical workloads while providing a complete read-only interface over stored fire records.

- **12 pages:** Dashboard, Global Fire Map, Fire Detections, Analytics & Reports, Satellite Monitoring, Database Overview, Performance Benchmark, Query Laboratory, Distributed Database, Dataset Management, Security & Administration, and Settings.
- **Traditional vs Advanced comparison:** The same dataset is exposed from both database designs for overview, analytics, satellite monitoring, and benchmark views.
- **Read-only controls:** No write endpoints are implemented. Query Laboratory accepts a single `SELECT` only, runs read-only/rollback-protected queries, and rejects write statements.
- **Live benchmark:** The same `SELECT COUNT_BIG(*) FROM dbo.FireRecords;` query is measured on both databases with warm-up runs and alternating execution order. Benchmark and Query Laboratory requests are never cached.
- **Progressive loading and stale-safe filters:** Summary data and skeletons appear immediately, and switching database or filters clears old results and aborts obsolete requests.
- **Themes and preferences:** Dark and light themes, database preference, page size, and optional Dashboard auto-refresh are stored in browser local storage only.

## Architecture

```text
React SPA (Vite, port 5173)
        |
        | HTTP / JSON
        v
FastAPI backend (Uvicorn, port 8000)
        |
        | pyodbc
        v
SQL Server Express
   ├── NASA_FireDB_Traditional  (rowstore indexes)
   └── NASA_FireDB_Advanced     (clustered columnstore + composite rowstore index)
```

- **Frontend:** Lazy-loaded React pages and chart/map components. A shared API client deduplicates in-flight GETs, applies a short client cache for read-only GETs, supports cancellation with `AbortSignal`, and keeps benchmark/POST queries uncached. The `useApiResource` hook clears stale data synchronously when its dependency key changes.
- **Backend:** FastAPI with `pyodbc`. Read-only response results are cached in process-local TTL memory keyed by database/filter parameters. Heavy full-table aggregates split dense `FireID` ranges across four worker connections; summary endpoints provide fast first content for analytics and satellite views. Caches reset when the backend restarts.
- **Database:** Both databases live on one local SQL Server instance. `backend/main.py` contains all queries and API endpoints; `backend/test_db.py` tests the configured connection.

## Tech stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, Vite 8, React Router 7, Recharts 3, Leaflet 1.9 with `react-leaflet` and `leaflet.heat`, `lucide-react`, Oxlint |
| Backend | Python, FastAPI, Uvicorn, Pydantic, `pyodbc` |
| Database | Microsoft SQL Server 2022 Express, Windows integrated authentication by default (optional SQL authentication) |
| Tooling | npm, Python `venv`, Vite build/preview, Markdown technical appendix |

## Traditional vs Advanced

Both databases contain the same `dbo.FireRecords` dataset: **5,452,404 rows**, 17 columns, covering **2025-01-01 to 2025-01-31**.

| Aspect | `NASA_FireDB_Traditional` | `NASA_FireDB_Advanced` |
|---|---|---|
| Physical design | Rowstore clustered primary key on `FireID` | Clustered columnstore `CCI_FireRecords` over all 17 columns |
| Supporting indexes | Nonclustered rowstore indexes on `acq_date`, `frp`, and `(latitude, longitude)` | Nonclustered rowstore index `IX_FireRecords_AcqDate_FRP` on `(acq_date, frp)` |
| Key/uniqueness enforcement | Primary key on `FireID` | No primary key or unique constraint |
| `dbo.FireRecords` storage | 1,013.84 MB reserved; 645.41 MB data, 368.07 MB indexes | 249.77 MB reserved; 96.20 MB columnstore data, 153.36 MB indexes |
| Extra objects | Undocumented `dbo.FireRecords_Stage` heap table (5,452,404 rows, about 642.76 MB reserved) | None |
| Planned workload advantage | Point lookups and indexed transactional access | Analytical scans, counts, and aggregations |

The Advanced database is smaller and substantially faster for large scan-style aggregates. Traditional has stronger key enforcement and additional lookup indexes. Neither database uses table partitioning, replication, availability groups, stored procedures, views, or triggers. A linked-server metadata entry is a placeholder and is not contacted by the application.

## Verified benchmark results and observed performance

### Application benchmark (verified 19 December 2026)

The `/api/performance-benchmark?runs=10` endpoint measured the same query on both databases:

```sql
SELECT COUNT_BIG(*) FROM dbo.FireRecords;
```

One unrecorded warm-up run per database preceded 10 measured runs per database, with alternating order. Median results:

| Metric | Traditional | Advanced |
|---|---:|---:|
| Median elapsed time | 547.60 ms | 8.96 ms |
| Median CPU time | 546.50 ms | 7.50 ms |
| Median logical reads | 11,490 | 14 |
| Total rows checked | 5,452,404 | 5,452,404 |
| Reported improvement | — | **98.36% lower** |
| Reported speedup | — | **61.12×** |

**Benchmark limitations:** This measures one warm-cache `COUNT_BIG(*)` query on one local SQL Server Express instance, run sequentially by one client. No cold-buffer-pool test, concurrency test, or write workload was measured. The result should not be generalized to other queries or hardware. The benchmark endpoint remains live and uncached.

### Application response optimizations (observed 26 December 2026)

Fresh-backend, first-request observations in the local verification environment included:

| Operation | Observed first response |
|---|---:|
| Database overview | 784.9 ms |
| Analytics — Advanced, all satellites | 808.0 ms |
| Analytics — Traditional, all satellites | 3,058.6 ms |
| Satellite monitoring — Advanced | 461.3 ms |
| Satellite monitoring — Traditional | 6,587.8 ms |
| Distributed status | 349.2 ms |
| Repeated requests for cached read-only endpoints | typically 3–6 ms |

These are single-run local observations, not a controlled benchmark, and vary with SQL Server state and hardware. Traditional aggregates remain the slowest cold requests; summary endpoints and progressive UI allow useful content to appear before full analytics finish.

## NASA FIRMS attribution

Fire detection records are derived from **NASA's Fire Information for Resource Management System (FIRMS)**, part of NASA's Earth Observing System Data and Information System (EOSDIS): <https://firms.modaps.eosdis.nasa.gov/>.

FIRMS distributes active fire detections from MODIS (Aqua, Terra) and VIIRS (Suomi NPP, NOAA-20, NOAA-21) instruments. The stored dataset uses the satellite labels `SNPP`, `N20`, `N21`, `Aqua`, and `Terra`. NASA does not endorse this project. Raw FIRMS data are not redistributed in this repository; the application displays records already stored in a local SQL Server database. No live satellite feed is configured.

## Repository layout

```text
.
├── backend/
│   ├── main.py                 # FastAPI app, SQL queries, caching, benchmark
│   ├── test_db.py              # Environment-configured connection test
│   └── requirements.txt
├── documentation/
│   └── NASA_FireDB_Technical_Appendix.md
├── frontend/
│   ├── src/                    # React pages, components, hooks, services
│   ├── package.json
│   └── vite.config.js
├── .env.example                # Safe configuration template (no credentials)
├── .gitignore
└── README.md
```

Local `.env`, `backups/`, virtual environments, `node_modules`, `dist`, logs, database files, and dataset artifacts are ignored by Git.

## Prerequisites

- **Windows** with PowerShell (the default connection uses Windows integrated authentication).
- **SQL Server** (verified with SQL Server 2022 Express) with an ODBC driver installed. The default driver name is `SQL Server`; ODBC Driver 18 is also supported via `SQL_DRIVER`.
- **Existing databases** `NASA_FireDB_Traditional` and `NASA_FireDB_Advanced` containing `dbo.FireRecords`. The repository does not include database dumps, data, or creation/ETL scripts. The reconstructed schema is documented in `documentation/NASA_FireDB_Technical_Appendix.md`.
- **Python 3.11+** (verified with Python 3.15.2) and `pip`.
- **Node.js 20.19+ or 22.12+** (verified with Node 26.14.0) and npm.
- **Git** for version control.

## Local setup and run commands

Run these commands from PowerShell in the repository root unless noted.

### 1. Configure environment variables

```powershell
Copy-Item .env.example .env
notepad .env
```

Set `SQL_SERVER` to your local SQL Server instance and adjust the driver/authentication values if needed. Defaults use Windows authentication (`SQL_TRUSTED_CONNECTION=yes`). For SQL authentication set `SQL_TRUSTED_CONNECTION=no`, `SQL_USER`, and `SQL_PASSWORD`. Never commit `.env`.

A root `.env` is loaded automatically by both the backend and Vite. Available variables:

| Variable | Default / purpose |
|---|---|
| `SQL_SERVER` | SQL Server instance name (example: `localhost\SQLEXPRESS`) |
| `SQL_DRIVER` | ODBC driver name, default `SQL Server` |
| `SQL_TRUSTED_CONNECTION` | `yes` for Windows integrated auth; `no` for SQL login |
| `SQL_TRUST_SERVER_CERTIFICATE` | `yes`/`no`; sets `TrustServerCertificate` |
| `SQL_CONNECTION_TIMEOUT` | Connection timeout seconds, default `15` |
| `SQL_USER`, `SQL_PASSWORD` | Optional SQL authentication credentials (leave blank for Windows auth) |
| `VITE_API_URL` | Frontend API base URL, default `http://127.0.0.1:8000` |

### 2. Install and run the backend

```powershell
python -m venv backend\venv
.\backend\venv\Scripts\python.exe -m pip install -r backend\requirements.txt
cd backend
.\venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Optional connection check (from `backend`):

```powershell
.\venv\Scripts\python.exe test_db.py
```

API documentation is served at `http://127.0.0.1:8000/docs` and health at `http://127.0.0.1:8000/api/health`.

### 3. Install and run the frontend

In a second PowerShell terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open the URL printed by Vite (default `http://localhost:5173/`). The frontend calls `VITE_API_URL` (default `http://127.0.0.1:8000`).

### 4. Lint, build, and preview

```powershell
cd frontend
npm run lint
npm run build
npm run preview -- --host 127.0.0.1 --port 4173
```

## Security and public-repository hygiene

- No passwords, tokens, connection strings with credentials, or real `.env` files are included in version control.
- `.gitignore` excludes `.env` files (except `.env.example`), local backups, virtual environments, `node_modules`, `dist`, logs, database files, dumps, archives, and dataset folders.
- The backend reads SQL Server connection settings from environment variables; no machine name is hardcoded in source.
- Query Laboratory, benchmark, and SQL Server metadata pages are read-only and do not change SQL Server. The SQL Server login used by the backend still controls actual permissions.
- The dashboard has no user authentication layer and is intended for local/read-only use. Add authentication and network controls before exposing it publicly.

## Documentation

- [`documentation/NASA_FireDB_Technical_Appendix.md`](documentation/NASA_FireDB_Technical_Appendix.md) — verified schema, indexes, storage, query behavior, benchmark methodology, results, and limitations. Public copies omit local machine names and filesystem paths.
- `frontend/README.md` — frontend-specific development notes.

## Limitations

- **No database provisioning:** The repository does not contain the databases, backups, ETL scripts, or original DDL scripts. Only reconstructed DDL is documented in the technical appendix.
- **Benchmark scope:** The built-in benchmark measures only `COUNT_BIG(*)` under warm-cache sequential conditions on one SQL Server Express instance.
- **Performance variance:** Cold response times depend on SQL Server cache state, background activity, and hardware; one-run timings are observations rather than guarantees. Cache entries are process-local and reset on backend restart.
- **Stored-data views:** Global Fire Map uses a bounded sample; satellite monitoring and analytics are computed from stored records, not a live telemetry feed.
- **Distributed database:** The linked-server entry is a placeholder and is not used; no real distributed query, replication, availability group, or partitioning behavior is implemented.
- **Advanced design tradeoff:** `NASA_FireDB_Advanced` has no primary key or unique constraint on `FireID`; Traditional does.
- **Undocumented staging table:** `NASA_FireDB_Traditional` includes `dbo.FireRecords_Stage`, which increases its storage footprint and is not referenced by the application.

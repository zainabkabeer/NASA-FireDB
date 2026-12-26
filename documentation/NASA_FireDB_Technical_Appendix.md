# NASA_FireDB — Technical Appendix

**Prepared:** 19 December 2026  
**Metadata updated:** 26 December 2026 (post-inspection application performance/UI update; SQL Server facts unchanged)  
**Scope:** Verified technical facts for the NASA_FireDB university report/viva  
**Databases inspected:** `NASA_FireDB_Traditional`, `NASA_FireDB_Advanced`  
**SQL Server instance:** Local SQL Server Express instance; host/server name is machine-specific and configured through environment variables

> **Inspection note:** Database and application facts in this appendix were collected on 19 December 2026 by read-only SQL Server catalog queries, read-only API calls, and inspection of the application source at that time. No database records, schemas, indexes, permissions, or database settings were changed. On 26 December 2026 the frontend and backend application files were updated in place for performance and UI/UX; these post-inspection changes did not modify SQL Server data, schema, indexes, permissions, or settings, and the benchmark methodology was kept unchanged. No connection string, password, or access token is included in this appendix.
>
> **Post-inspection application update (26 December 2026):** Application changes after the inspection included process-local TTL response caching keyed by database/filter (with benchmark and Query Laboratory SQL kept live/uncached), consolidated analytics queries, shared frontend GET caching/in-flight deduplication, lazy-loaded pages/charts/maps, server-side pagination and filtering for Fire Detections, and a tokenized light/dark UI. Sections below retain the 19 December 2026 SQL Server inspection facts and measurement conditions; post-inspection performance figures are not SQL Server metadata and are reported separately.
>
> **Document location note:** This appendix is stored at `documentation/NASA_FireDB_Technical_Appendix.md` inside the repository. Local machine-specific paths have been removed from this public copy.

---

## 0. Key verified findings

- Both databases contain **exactly 5,452,404 rows** in `dbo.FireRecords`. The 10-million-row figure in the older external report is a project target, not the deployed row count.
- Both databases cover `acq_date` from **2025-01-01 through 2025-01-31** and `FireID` from **1 through 5,452,404** (contiguous identity range).
- `NASA_FireDB_Traditional` has:
  - `dbo.FireRecords`: clustered primary key on `FireID` plus three nonclustered rowstore indexes (`acq_date`, `frp`, and `(latitude, longitude)`).
  - An additional heap table **`dbo.FireRecords_Stage`** with **5,452,404 rows** and no indexes; it is not referenced by backend code.
- `NASA_FireDB_Advanced` has:
  - `dbo.FireRecords`: a clustered columnstore index `CCI_FireRecords` covering all 17 columns, plus one nonclustered rowstore index `IX_FireRecords_AcqDate_FRP` on `(acq_date, frp)`.
  - No primary key, unique constraint, foreign key, or check constraint.
- Both databases have **zero** stored procedures, views, functions, triggers, synonyms, sequences, partition functions, partition schemes, security policies (RLS), external tables, and full-text indexes.
- Both databases are online, compatibility level **160** (SQL Server 2022), collation `SQL_Latin1_General_CP1_CI_AS`, recovery model `SIMPLE`, Query Store enabled/`READ_WRITE`.
- No database-creation script, ETL/import script, or benchmark script was found in the project or its backups. The DDL in this appendix is reconstructed from the live SQL Server catalog, not copied from an original script.
- The implemented `/api/performance-benchmark` endpoint measures **one query only**: `SELECT COUNT_BIG(*) FROM dbo.FireRecords;` on both databases. Live 10-run measurement on 2026-12-19 returned median **547.60 ms** (Traditional) vs **8.96 ms** (Advanced), a reported **98.36%** reduction and **61.12×** speedup.

---

## 1. Environment, creation information and configuration

### 1.1 SQL Server environment

| Property | Verified value |
|---|---|
| Server / instance | Local SQL Server Express instance; host name configured via `SQL_SERVER` |
| Product | Microsoft SQL Server 2022 (RTM) — 16.0.1000.6 (X64), Express Edition (64-bit) |
| Host OS | Windows 10 Education 10.0, Build 19045 (x64, Hypervisor) |
| Server collation | `SQL_Latin1_General_CP1_CI_AS` |
| Authentication mode | Windows authentication only (`IsIntegratedSecurityOnly = 1`) |
| Clustered instance | No (`IsClustered = 0`) |
| HADR enabled | No (`IsHadrEnabled = 0`) |
| Full-text / PolyBase installed | No / No |
| Server-level triggers | 0 (`sys.server_triggers`) |
| Availability groups | 0 rows (`sys.availability_groups`) |
| Application connection mode | Integrated Windows authentication by default from `backend/main.py` (configurable via environment variables; optional SQL authentication); connection timeout 15 s. Full connection string deliberately omitted. |

Source: live SQL Server metadata (`SERVERPROPERTY`, `@@VERSION`, `sys.configurations`, `sys.servers`, `sys.availability_groups`, `sys.server_triggers`).

### 1.2 Database creation metadata

| Property | `NASA_FireDB_Traditional` | `NASA_FireDB_Advanced` |
|---|---|---|
| `database_id` | 23 | 24 |
| `create_date` (catalog value as returned) | `2026-12-12T20:46:34.367000` | `2026-12-12T20:46:35.530000` |
| Owner login | Local Windows login (machine/user name omitted) | Local Windows login (machine/user name omitted) |
| Source database ID | NULL (not a snapshot/attach) | NULL (not a snapshot/attach) |
| State / user access | `ONLINE` / `MULTI_USER` | `ONLINE` / `MULTI_USER` |
| Compatibility level | **160** | **160** |
| Collation | `SQL_Latin1_General_CP1_CI_AS` | `SQL_Latin1_General_CP1_CI_AS` |

Source query (`sys.databases`):

```sql
SELECT name, database_id, source_database_id, create_date, compatibility_level,
       collation_name, user_access_desc, state_desc, recovery_model_desc,
       page_verify_option_desc, log_reuse_wait_desc, containment_desc,
       delayed_durability_desc, is_read_only, is_auto_close_on,
       is_auto_shrink_on, is_auto_create_stats_on, is_auto_update_stats_on,
       is_auto_update_stats_async_on, is_ansi_null_default_on, is_ansi_nulls_on,
       is_ansi_padding_on, is_ansi_warnings_on, is_arithabort_on,
       is_concat_null_yields_null_on, is_numeric_roundabort_on,
       is_quoted_identifier_on, is_recursive_triggers_on,
       is_cursor_close_on_commit_on, is_local_cursor_default,
       is_fulltext_enabled, is_trustworthy_on, is_db_chaining_on,
       is_broker_enabled, is_published, is_subscribed, is_merge_published,
       is_distributor, is_sync_with_backup, is_cdc_enabled, is_encrypted,
       is_query_store_on, is_remote_data_archive_enabled,
       is_memory_optimized_elevate_to_snapshot_on,
       is_parameterization_forced, is_master_key_encrypted_by_server,
       target_recovery_time_in_seconds, is_accelerated_database_recovery_on,
       SUSER_SNAME(owner_sid) AS owner_login
FROM sys.databases
WHERE name IN ('NASA_FireDB_Traditional', 'NASA_FireDB_Advanced')
ORDER BY name;
```

### 1.3 Database options (actual values)

These values are identical for both databases except where noted:

| Category | Setting | Value |
|---|---|---|
| Recovery / availability | `recovery_model_desc` | `SIMPLE` |
| | `page_verify_option_desc` | `CHECKSUM` |
| | `log_reuse_wait_desc` | `NOTHING` |
| | `delayed_durability_desc` | `DISABLED` |
| | `containment_desc` | `NONE` |
| | `target_recovery_time_in_seconds` | 60 |
| | `is_accelerated_database_recovery_on` | 0 |
| State / files | `state_desc` / `is_read_only` | `ONLINE` / 0 |
| | `user_access_desc` | `MULTI_USER` |
| Auto options | `is_auto_close_on` | **1** (ON) |
| | `is_auto_shrink_on` | 0 |
| | `is_auto_create_stats_on` | 1 |
| | `is_auto_update_stats_on` | 1 |
| | `is_auto_update_stats_async_on` | 0 |
| Legacy ANSI/session options | `is_ansi_null_default_on`, `is_ansi_nulls_on`, `is_ansi_padding_on`, `is_ansi_warnings_on`, `is_arithabort_on`, `is_concat_null_yields_null_on`, `is_numeric_roundabort_on`, `is_quoted_identifier_on`, `is_recursive_triggers_on`, `is_cursor_close_on_commit_on`, `is_local_cursor_default` | all **0** (OFF) |
| Feature flags | `is_fulltext_enabled` | 1 (enabled flag; no full-text indexes exist) |
| | `is_trustworthy_on` | 0 |
| | `is_db_chaining_on` | 0 |
| | `is_broker_enabled` | 1 |
| | `is_cdc_enabled` | 0 |
| | `is_encrypted` | 0 |
| | `is_remote_data_archive_enabled` | 0 |
| | `is_memory_optimized_elevate_to_snapshot_on` | 0 |
| | `is_parameterization_forced` | 0 |
| | `is_master_key_encrypted_by_server` | 0 |
| Replication / sync | `is_published`, `is_subscribed`, `is_merge_published`, `is_distributor`, `is_sync_with_backup` | all **0** |
| Query Store | `is_query_store_on` | **1** (ON) |

### 1.4 Query Store, scoped configuration and tuning

Both databases report identical Query Store options:

| Query Store option | Value |
|---|---|
| `desired_state_desc` / `actual_state_desc` | `READ_WRITE` / `READ_WRITE` |
| `readonly_reason` | 0 |
| `current_storage_size_mb` / `max_storage_size_mb` | 1 / 1000 |
| `flush_interval_seconds` | 900 |
| `interval_length_minutes` | 60 |
| `stale_query_threshold_days` | 30 |
| `max_plans_per_query` | 200 |
| `query_capture_mode_desc` | `AUTO` |
| `size_based_cleanup_mode_desc` | `AUTO` |
| `wait_stats_capture_mode_desc` | `ON` |

Other database-level observations:

- **Database-scoped configuration:** all 35 configured options in both databases are at their default values (`is_value_default = 1`); no non-default overrides were found.
- **Automatic tuning:** `FORCE_LAST_GOOD_PLAN` desired state `DEFAULT`, actual state `OFF`, reason `AUTO_CONFIGURED` in both databases.
- **Persisted SKU features:** `NASA_FireDB_Advanced` persists feature `ColumnStoreIndex` (feature_id 600). `NASA_FireDB_Traditional` has no persisted SKU features.
- **Change tracking:** no row in `sys.change_tracking_databases` for either database.

### 1.5 Database files and filegroups

Both databases have one `PRIMARY` rowstore filegroup and two files (data + log). Growth is fixed 8,192 KB (8 MB) for all files; percent growth is disabled.

| Database | Logical file | Type | Current size | Used space | Auto-growth | Max size | State |
|---|---|---|---:|---:|---|---|---|
| Traditional | `NASA_FireDB_Traditional` | `ROWS` (PRIMARY) | 1,672.00 MB | 1,661.56 MB | 8,192 KB, fixed | Unlimited (`-1`) | ONLINE |
| Traditional | `NASA_FireDB_Traditional_log` | `LOG` | 2,504.00 MB | 20.16 MB | 8,192 KB, fixed | 268,435,456 (8-KB pages) | ONLINE |
| Advanced | `NASA_FireDB_Advanced` | `ROWS` (PRIMARY) | 776.00 MB | 254.88 MB | 8,192 KB, fixed | Unlimited (`-1`) | ONLINE |
| Advanced | `NASA_FireDB_Advanced_log` | `LOG` | 72.00 MB | 17.26 MB | 8,192 KB, fixed | 268,435,456 (8-KB pages) | ONLINE |

Physical files are stored in the local SQL Server `DATA` directory (machine-specific path omitted) with names `<database>.mdf` and `<database>_log.ldf`. The log files are larger than their used space (especially Traditional at 2,504 MB allocated / 20.16 MB used); current allocated size is not the same as used data size.

### 1.6 Selected server configuration values (`sys.configurations`)

| Setting | Value in use | Notes |
|---|---:|---|
| `max degree of parallelism` | 0 | Default/unrestricted |
| `cost threshold for parallelism` | 5 | Default |
| `max server memory (MB)` | 2,147,483,647 | No practical cap configured |
| `min server memory (MB)` | 16 | Configured value 0, value in use 16 |
| `max worker threads` | 0 | Auto |
| `fill factor (%)` | 0 | Default |
| `optimize for ad hoc workloads` | 0 | Off |
| `clr enabled` | 0 | Off |
| `Ad Hoc Distributed Queries` | 0 | Off |
| `cross db ownership chaining` | 0 | Off |
| `contained database authentication` | 0 | Off |
| `Ole Automation Procedures` | 0 | Off |
| `xp_cmdshell` | 0 | Off |
| `Database Mail XPs` | 0 | Off |
| `Agent XPs` | 0 | Off |
| `default trace enabled` | 1 | On |
| `remote query timeout (s)` | 600 | Default |
| `query governor cost limit` | 0 | No limit |
| `backup checksum default` | 0 | Off |
| `backup compression algorithm` | 0 | Default |
| `recovery interval (min)` | 0 | Auto |
| `user connections` | 0 | Auto |

### 1.7 Database-creation and configuration scripts: availability

- **No `.sql` files were found in the repository** (outside dependency folders), and no project source file contains `CREATE DATABASE`, `CREATE TABLE`, `CREATE INDEX`, `BULK INSERT`, or `FireRecords_Stage` statements. The only backend database files are `backend/main.py` (API/queries) and `backend/test_db.py` (connection test).
- No database-creation/import scripts were found in earlier application-source backups either; those local backups contain only earlier copies of application source files and are excluded from the public repository.
- SQL Server does not retain the original `CREATE DATABASE`/`CREATE TABLE` batch text. Therefore the live catalog is the authoritative source for current configuration; the equivalent DDL in Section 2.3 is explicitly **reconstructed** from catalog metadata, not an original script.
- An older documentation package outside the repository contains `NASA_FireDB_Final_Project_Report.docx`, `NASA_FireDB_Project_Documentation.md`, `Benchmark_Evidence_From_Screenshots.csv`, and `README.txt`. It is not included in this repository and these files are not creation scripts; see Section 7.3 for the benchmark evidence they contain.

---

## 2. `dbo.FireRecords` — complete schema

### 2.1 Columns (identical in both databases)

Order and definitions from `sys.columns` / `INFORMATION_SCHEMA.COLUMNS`:

| # | Column | Data type | Nullable | Identity | Collation / notes |
|---:|---|---|---|---|---|
| 1 | `FireID` | `bigint` | NO | **IDENTITY(1,1)** | Seed 1, increment 1; last value 5,452,404 |
| 2 | `latitude` | `float` (53-bit) | YES | No | |
| 3 | `longitude` | `float` (53-bit) | YES | No | |
| 4 | `brightness` | `float` (53-bit) | YES | No | |
| 5 | `scan` | `float` (53-bit) | YES | No | |
| 6 | `track` | `float` (53-bit) | YES | No | |
| 7 | `acq_date` | `date` | YES | No | |
| 8 | `acq_time` | `int` | YES | No | Stored as HHMM integer; range 0–2359 |
| 9 | `satellite` | `varchar(20)` | YES | No | `SQL_Latin1_General_CP1_CI_AS` |
| 10 | `instrument` | `varchar(30)` | YES | No | `SQL_Latin1_General_CP1_CI_AS` |
| 11 | `confidence` | `varchar(20)` | YES | No | `SQL_Latin1_General_CP1_CI_AS` |
| 12 | `version` | `varchar(20)` | YES | No | `SQL_Latin1_General_CP1_CI_AS` |
| 13 | `bright_t31` | `float` (53-bit) | YES | No | |
| 14 | `frp` | `float` (53-bit) | YES | No | |
| 15 | `daynight` | `char(1)` | YES | No | `SQL_Latin1_General_CP1_CI_AS`; values `D`/`N` observed in aggregates |
| 16 | `type` | `int` | YES | No | |
| 17 | `source_dataset` | `varchar(50)` | YES | No | `SQL_Latin1_General_CP1_CI_AS`; stored values include trailing carriage return (see 2.5) |

Additional column facts in both databases:

- **Default constraints:** none (`default_name` is NULL for all columns).
- **Computed columns:** none (`is_computed = 0` for all).
- **Sparse / column-set / hidden / masked:** all 0/NO.
- **Always Encrypted / encryption metadata:** none (`encryption_type_desc` NULL, no column encryption keys).
- **Generated always / temporal:** `NOT_APPLICABLE` for all columns; both tables are `NON_TEMPORAL_TABLE`.
- **Memory-optimized:** No (`is_memory_optimized = 0`).
- **Table create/modify dates (catalog):**
  - Traditional: created `2026-12-12T21:52:02.080000`, last modified `2026-12-12T22:34:49.640000`.
  - Advanced: created `2026-12-12T22:55:44.663000`, last modified `2026-12-13T01:42:14.557000`.

### 2.2 Keys and constraints

| Constraint type | `NASA_FireDB_Traditional` | `NASA_FireDB_Advanced` |
|---|---|---|
| Primary key | **Yes** — `PK__FireReco__E1DECA743C2D895D`, clustered, unique, on `(FireID ASC)`, system-named | **None** |
| Unique constraints (other than PK) | None | None |
| Foreign keys | None | None |
| Check constraints | None | None |
| Default constraints | None | None |
| Disabled/not-trusted constraints | None | None |

Important consequence: in `NASA_FireDB_Advanced`, `FireID` is `NOT NULL IDENTITY(1,1)`, but neither a primary key nor a unique constraint/index enforces uniqueness on it. In `NASA_FireDB_Traditional`, uniqueness of `FireID` is enforced by the clustered primary key. Both databases currently contain the same contiguous range 1–5,452,404.

Schema metadata query used (conceptually equivalent to the backend's column/constraint inspection):

```sql
SELECT c.column_id, c.name AS column_name, TYPE_NAME(c.user_type_id) AS data_type,
       c.max_length, c.precision, c.scale, c.collation_name, c.is_nullable,
       c.is_identity, c.is_computed, c.is_sparse, c.is_masked
FROM sys.columns c
WHERE c.object_id = OBJECT_ID('dbo.FireRecords')
ORDER BY c.column_id;

SELECT kc.name, kc.type_desc, kc.is_system_named,
       COL_NAME(ic.object_id, ic.column_id) AS column_name,
       ic.key_ordinal, ic.is_descending_key
FROM sys.key_constraints kc
JOIN sys.index_columns ic
  ON ic.object_id = kc.parent_object_id AND ic.index_id = kc.unique_index_id
WHERE kc.parent_object_id = OBJECT_ID('dbo.FireRecords')
ORDER BY kc.name, ic.key_ordinal;

SELECT name, definition, is_disabled, is_not_trusted
FROM sys.check_constraints
WHERE parent_object_id = OBJECT_ID('dbo.FireRecords');

SELECT name FROM sys.foreign_keys
WHERE parent_object_id = OBJECT_ID('dbo.FireRecords')
   OR referenced_object_id = OBJECT_ID('dbo.FireRecords');
```

### 2.3 Reconstructed equivalent DDL (not an original stored script)

**`NASA_FireDB_Traditional` — reconstructed:**

```sql
CREATE TABLE dbo.FireRecords (
    FireID        bigint IDENTITY(1,1) NOT NULL,
    latitude      float NULL,
    longitude     float NULL,
    brightness    float NULL,
    scan          float NULL,
    track         float NULL,
    acq_date      date NULL,
    acq_time      int NULL,
    satellite     varchar(20) NULL,
    instrument    varchar(30) NULL,
    confidence    varchar(20) NULL,
    version       varchar(20) NULL,
    bright_t31    float NULL,
    frp           float NULL,
    daynight      char(1) NULL,
    [type]        int NULL,
    source_dataset varchar(50) NULL,
    CONSTRAINT [PK__FireReco__E1DECA743C2D895D]
        PRIMARY KEY CLUSTERED ([FireID] ASC)
);

CREATE NONCLUSTERED INDEX [IX_FireRecords_AcqDate]
    ON dbo.FireRecords ([acq_date] ASC);
CREATE NONCLUSTERED INDEX [IX_FireRecords_FRP]
    ON dbo.FireRecords ([frp] ASC);
CREATE NONCLUSTERED INDEX [IX_FireRecords_Latitude_Longitude]
    ON dbo.FireRecords ([latitude] ASC, [longitude] ASC);
```

**`NASA_FireDB_Advanced` — reconstructed:**

```sql
CREATE TABLE dbo.FireRecords (
    FireID        bigint IDENTITY(1,1) NOT NULL,
    latitude      float NULL,
    longitude     float NULL,
    brightness    float NULL,
    scan          float NULL,
    track         float NULL,
    acq_date      date NULL,
    acq_time      int NULL,
    satellite     varchar(20) NULL,
    instrument    varchar(30) NULL,
    confidence    varchar(20) NULL,
    version       varchar(20) NULL,
    bright_t31    float NULL,
    frp           float NULL,
    daynight      char(1) NULL,
    [type]        int NULL,
    source_dataset varchar(50) NULL
);

CREATE CLUSTERED COLUMNSTORE INDEX [CCI_FireRecords]
    ON dbo.FireRecords;

CREATE NONCLUSTERED INDEX [IX_FireRecords_AcqDate_FRP]
    ON dbo.FireRecords ([acq_date] ASC, [frp] ASC);
```

Character columns inherit the database collation `SQL_Latin1_General_CP1_CI_AS`. All indexes are on filegroup `PRIMARY`; no `INCLUDE` columns, filters, partitioning, or explicit fill factor are present.

### 2.4 Other user table: `dbo.FireRecords_Stage` (Traditional only)

`NASA_FireDB_Traditional` contains a second user table that the Advanced database does not have:

| Property | Value |
|---|---|
| Schema / table | `dbo.FireRecords_Stage` |
| Type | Heap user table (`USER_TABLE`), no clustered index |
| Row count | **5,452,404** |
| Columns | 16 nullable `varchar` columns: the 15 raw fields `latitude`, `longitude`, `brightness`, `scan`, `track`, `acq_date`, `acq_time`, `satellite`, `instrument`, `confidence`, `version`, `bright_t31`, `frp`, `daynight`, `type` are `varchar(50)`; `source_dataset` is `varchar(100)` |
| Indexes / constraints | 0 indexes, no primary key or constraints |
| Create / modify date | `2026-12-12T21:56:42.110000` / same |
| Storage (`sp_spaceused`) | rows 5,452,404; reserved 658,184 KB (642.76 MB); data 657,392 KB (641.98 MB); index_size 8 KB; unused 784 KB |
| Application references | None found in `backend/main.py` or frontend source |

Its presence and business purpose are not documented in the project. It is reported here because it is a real user table in the Traditional database and affects total database size. The Advanced database contains only `dbo.FireRecords` as a user table.

### 2.5 Stored data profile (both databases are identical)

| Satellite | Instrument | `source_dataset` (as stored) | Detections | Day (`D`) | Night (`N`) |
|---|---|---|---|---:|---:|
| `SNPP` | `SNPP` | `SUOMI_VIIRS\r` | 1,728,326 | 1,320,359 | 407,967 |
| `N20` | `VIIRS` | `VIIRS_NOAA21\r` | 1,717,506 | 1,297,772 | 419,734 |
| `N21` | `VIIRS` | `VIIRS_NOAA20\r` | 1,655,473 | 1,253,137 | 402,336 |
| `Aqua` | `MODIS` | `MODIS\r` | 244,943 | 232,435 | 12,508 |
| `Terra` | `MODIS` | `MODIS\r` | 106,156 | 72,724 | 33,432 |
| **Total** | | | **5,452,404** | | |

Summary statistics from live queries:

- `COUNT_BIG(*)` = **5,452,404** in both databases.
- `MIN(FireID)` = 1; `MAX(FireID)` = 5,452,404 (dense contiguous range).
- `MIN(acq_date)` = `2025-01-01`; `MAX(acq_date)` = `2025-01-31`.
- `MIN(acq_time)` = 0; `MAX(acq_time)` = 2359.
- Distinct satellites = 5.
- Data-quality observations from the stored values: `source_dataset` values contain trailing carriage-return characters (`\r`), and satellite/instrument/source labels are not fully uniform (for example, `SNPP` has instrument `SNPP`). These are as stored in both databases; no normalization was performed during inspection.

---

## 3. Indexes in both databases (all user tables)

No other user-table indexes exist beyond those listed; `FireRecords_Stage` has none.

### 3.1 `NASA_FireDB_Traditional` — 4 indexes on `dbo.FireRecords`

| Index name | Type | Unique / PK | Key columns (ASC unless noted) | Included / filter | Data space / compression | Rows | Reserved / used |
|---|---|---|---|---:|---|---:|---|
| `PK__FireReco__E1DECA743C2D895D` | Clustered rowstore | Unique = Yes; PK = Yes | `FireID` | none / none | `PRIMARY` / `NONE` | 5,452,404 | 83,025 / 83,002 pages (648.63 / 648.45 MB) |
| `IX_FireRecords_AcqDate` | Nonclustered rowstore | No | `acq_date` | none / none | `PRIMARY` / `NONE` | 5,452,404 | 11,497 / 11,490 pages (89.82 / 89.77 MB) |
| `IX_FireRecords_FRP` | Nonclustered rowstore | No | `frp` | none / none | `PRIMARY` / `NONE` | 5,452,404 | 14,881 / 14,871 pages (116.26 / 116.18 MB) |
| `IX_FireRecords_Latitude_Longitude` | Nonclustered rowstore | No | `latitude`, `longitude` | none / none | `PRIMARY` / `NONE` | 5,452,404 | 20,369 / 20,363 pages (159.13 / 159.09 MB) |

Index facts: all enabled, non-hypothetical, no filter (`has_filter = 0`), `fill_factor = 0`, not padded, single partition, all key columns ascending.

### 3.2 `NASA_FireDB_Advanced` — 2 indexes on `dbo.FireRecords`

| Index name | Type | Unique / PK | Columns | Included / filter | Data space / compression | Rows | Reserved / used |
|---|---|---|---|---:|---|---:|---|
| `CCI_FireRecords` | Clustered columnstore | No / No | All 17 columns stored in columnstore (catalog: `key_ordinal = 0`, `is_included_column = 1` for all 17) | n/a / none | `PRIMARY` / `COLUMNSTORE` | 5,452,404 | 12,337 / 12,313 pages reserved/used; allocation units report 96.38 MB total LOB, 96.20 MB used |
| `IX_FireRecords_AcqDate_FRP` | Nonclustered rowstore | No / No | `acq_date`, `frp` (both ASC) | none / none | `PRIMARY` / `NONE` | 5,452,404 | 19,633 / 19,630 pages (153.38 / 153.36 MB) |

### 3.3 Columnstore physical details (`NASA_FireDB_Advanced`)

- `CCI_FireRecords` is the table's clustered storage, not an additional secondary index on a rowstore heap.
- **Row groups:** 6 compressed row groups, all `COMPRESSED`, zero deleted rows; five full groups of 1,048,576 rows and one residual group of 209,524 rows (total 5,452,404). Total `size_in_bytes` = 97,787,560 bytes (~93.26 MB); all groups show `has_vertipaq_optimization = true`, transition reason `INDEX_BUILD`.
- **Columnstore segments:** 108 segments, 6 containing nulls, on-disk size 97,787,560 bytes, encoding types observed 1–3.
- **Dictionaries:** 19 dictionaries, 45,587 entries, on-disk size 360,539 bytes.
- **Persisted SKU feature:** `ColumnStoreIndex` (feature_id 600) is present only in `NASA_FireDB_Advanced`.
- No columnstore row groups, segments, or dictionaries exist for Traditional.

Key diagnostic SQL:

```sql
SELECT i.name, i.type_desc, i.is_unique, i.is_primary_key, i.is_unique_constraint,
       i.is_disabled, i.has_filter, i.filter_definition, i.fill_factor,
       ds.name AS data_space_name, p.data_compression_desc, p.rows,
       p.reserved_page_count, p.used_page_count
FROM sys.indexes i
JOIN sys.tables t ON t.object_id = i.object_id
JOIN sys.data_spaces ds ON ds.data_space_id = i.data_space_id
JOIN sys.partitions p ON p.object_id = i.object_id AND p.index_id = i.index_id
WHERE t.is_ms_shipped = 0 AND i.index_id > 0
ORDER BY t.name, i.index_id, p.partition_number;

SELECT t.name, i.name AS index_name, ic.key_ordinal, ic.is_included_column,
       ic.is_descending_key, c.name AS column_name
FROM sys.index_columns ic
JOIN sys.indexes i ON i.object_id = ic.object_id AND i.index_id = ic.index_id
JOIN sys.tables t ON t.object_id = i.object_id
JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id
WHERE t.is_ms_shipped = 0 AND i.index_id > 0
ORDER BY t.name, i.index_id, ic.is_included_column, ic.key_ordinal;
```

### 3.4 Statistics objects

- **Traditional:** 13 statistics objects — 4 index/PK statistics (`PK__...`, `IX_FireRecords_AcqDate`, `IX_FireRecords_FRP`, `IX_FireRecords_Latitude_Longitude`) plus 9 auto-created `_WA_Sys_*` column statistics (on `latitude`, `longitude`, `brightness`, `acq_date`, `acq_time`, `satellite`, `instrument`, `frp`, `source_dataset`). All `modification_counter = 0` at capture; sampled rows/step counts vary by statistics object.
- **Advanced:** 11 statistics objects — 1 columnstore statistics (`CCI_FireRecords`, DMV properties null), 1 index statistics (`IX_FireRecords_AcqDate_FRP`), plus 9 auto-created `_WA_Sys_*` statistics (on `FireID`, `latitude`, `longitude`, `brightness`, `acq_date`, `satellite`, `instrument`, `frp`, `source_dataset`). All `modification_counter = 0` at capture.
- No user-created filtered statistics were found (`has_filter = 0` for all captured objects).

### 3.5 Partitioning status

- `sys.partition_functions`: **0 rows** in both databases.
- `sys.partition_schemes`: **0 rows** in both databases.
- All indexes/tables are single-partition (`partition_number = 1`).
- **Partitioning is not implemented** in either deployed database, including `NASA_FireDB_Advanced`. The "Advanced" physical design present is columnstore + composite nonclustered index, not table partitioning.

---

## 4. Stored procedures, views, functions, triggers and other programmable objects

Both databases contain **none** of the following user-defined programmable objects:

| Object category | Traditional | Advanced | Catalog checked |
|---|---:|---:|---|
| Stored procedures | 0 | 0 | `sys.objects` type `P` (non-MS-shipped) |
| Views | 0 | 0 | `sys.objects` type `V` |
| Functions (scalar, inline TVF, multi-statement TVF, CLR, assembly) | 0 | 0 | `sys.objects` types `FN`, `IF`, `TF`, `FS`, `FT` |
| DML/database-level triggers | 0 | 0 | `sys.triggers` where `is_ms_shipped = 0`; database-scoped triggers 0 |
| Server-level triggers | 0 | 0 | `sys.server_triggers` |
| SQL modules (any definition body) | 0 | 0 | `sys.sql_modules` joined to non-MS-shipped objects |
| Synonyms | 0 | 0 | `sys.synonyms` |
| Sequences | 0 | 0 | `sys.sequences` |
| Partition functions / schemes | 0 / 0 | 0 / 0 | `sys.partition_functions`, `sys.partition_schemes` |
| Security policies (RLS) | 0 | 0 | `sys.security_policies` |
| Full-text indexes / catalogs | 0 / 0 | 0 / 0 | `sys.fulltext_indexes`, `sys.fulltext_catalogs` |
| External tables | 0 | 0 | `sys.external_tables` |
| Database audit specifications | 0 | 0 | `sys.database_audit_specifications` |
| User tables | 2 (`FireRecords`, `FireRecords_Stage`) | 1 (`FireRecords`) | `sys.tables` where `is_ms_shipped = 0` |

The only schema outside system schemas is `dbo` in both databases. Traditional's non-system object counts are: 2 user tables and 1 primary-key constraint. Advanced's only non-system object is 1 user table.

Diagnostic SQL:

```sql
SELECT
  (SELECT COUNT(*) FROM sys.objects WHERE is_ms_shipped = 0 AND type = 'P') AS procedures,
  (SELECT COUNT(*) FROM sys.objects WHERE is_ms_shipped = 0 AND type = 'V') AS views,
  (SELECT COUNT(*) FROM sys.objects
   WHERE is_ms_shipped = 0 AND type IN ('FN','IF','TF','FS','FT')) AS functions,
  (SELECT COUNT(*) FROM sys.triggers WHERE is_ms_shipped = 0) AS triggers,
  (SELECT COUNT(*) FROM sys.sql_modules sm
   JOIN sys.objects o ON o.object_id = sm.object_id
   WHERE o.is_ms_shipped = 0) AS sql_modules,
  (SELECT COUNT(*) FROM sys.synonyms) AS synonyms,
  (SELECT COUNT(*) FROM sys.sequences) AS sequences,
  (SELECT COUNT(*) FROM sys.partition_functions) AS partition_functions,
  (SELECT COUNT(*) FROM sys.partition_schemes) AS partition_schemes,
  (SELECT COUNT(*) FROM sys.security_policies) AS security_policies,
  (SELECT COUNT(*) FROM sys.fulltext_indexes) AS fulltext_indexes,
  (SELECT COUNT(*) FROM sys.external_tables) AS external_tables;
```

Result for each database: every column = `0`.

---

## 5. Storage statistics and record counts

### 5.1 `sp_spaceused N'dbo.FireRecords'` (live output)

| Database | Rows | Reserved | Data | Index size | Unused |
|---|---:|---:|---:|---:|---:|
| Traditional | **5,452,404** | 1,038,176 KB (1,013.84 MB) | 660,904 KB (645.41 MB) | 376,904 KB (368.07 MB) | 368 KB (0.36 MB) |
| Advanced | **5,452,404** | 255,760 KB (249.77 MB) | 98,504 KB (96.20 MB) | 157,040 KB (153.36 MB) | 216 KB (0.21 MB) |

MB values use the application's 1 MB = 1,024 KB conversion; raw KB values are shown for exact reproduction. Traditional's separate `dbo.FireRecords_Stage` table adds: rows 5,452,404; reserved 658,184 KB (642.76 MB); data 657,392 KB (641.98 MB); index_size 8 KB; unused 784 KB.

### 5.2 Allocation-unit breakdown (`sys.allocation_units` + `sys.partitions`)

| Database / index | Allocation type | Total MB | Used MB | Data MB |
|---|---|---:|---:|---:|
| Traditional / `PK__FireReco__E1DECA743C2D895D` | `IN_ROW_DATA` | 648.63 | 648.45 | 645.41 |
| Traditional / `IX_FireRecords_AcqDate` | `IN_ROW_DATA` | 89.82 | 89.77 | 89.49 |
| Traditional / `IX_FireRecords_FRP` | `IN_ROW_DATA` | 116.26 | 116.18 | 115.76 |
| Traditional / `IX_FireRecords_Latitude_Longitude` | `IN_ROW_DATA` | 159.13 | 159.09 | 158.36 |
| Advanced / `CCI_FireRecords` | `IN_ROW_DATA` | 0.00 | 0.00 | 0.00 |
| Advanced / `CCI_FireRecords` | `LOB_DATA` | 96.38 | 96.20 | 0.00 |
| Advanced / `IX_FireRecords_AcqDate_FRP` | `IN_ROW_DATA` | 153.38 | 153.36 | 152.68 |

### 5.3 Record counts and data range (both databases)

| Metric | Value |
|---|---:|
| `COUNT_BIG(*) FROM dbo.FireRecords` | 5,452,404 |
| `MIN(FireID)` / `MAX(FireID)` | 1 / 5,452,404 |
| Identity `last_value` | 5,452,404 |
| `MIN(acq_date)` / `MAX(acq_date)` | 2025-01-01 / 2025-01-31 |
| `MIN(acq_time)` / `MAX(acq_time)` | 0 / 2359 |
| Distinct satellites | 5 |

`FireRecords_Stage` in Traditional also has exactly 5,452,404 rows (direct `SELECT COUNT_BIG(*)`).

### 5.4 Backups

`msdb.dbo.backupset` contains **no rows** for either `NASA_FireDB_Traditional` or `NASA_FireDB_Advanced` at inspection time. No `.bak` files were found under the project. This appendix therefore does not claim that a database backup exists.

---

## 6. Actual application SQL queries

All application SQL is defined inline in `backend/main.py` (FastAPI + `pyodbc`, each request opens a new connection and closes it in `finally`). SQL below is reproduced from that source; `?` denotes pyodbc parameters.

### 6.1 Health, database overview and shared helpers

**Health check** (`GET /health`, `GET /api/health`, and per database in `/api/database-status`):

```sql
SELECT DB_NAME()
```

**Database overview** (`GET /api/database-overview`):

```sql
SELECT COUNT_BIG(*)
FROM dbo.FireRecords
```

Shared storage helper used by overview, database management and distributed status:

```sql
SELECT
    SUM(CASE WHEN type = 0 THEN size ELSE 0 END) * 8.0 / 1024,
    SUM(CASE WHEN type = 1 THEN size ELSE 0 END) * 8.0 / 1024
FROM sys.database_files;
```

```sql
EXEC sp_spaceused N'dbo.FireRecords';
```

Shared server-properties helper:

```sql
SELECT
    CAST(SERVERPROPERTY('ServerName') AS nvarchar(256)),
    CAST(SERVERPROPERTY('MachineName') AS nvarchar(256)),
    CAST(SERVERPROPERTY('InstanceName') AS nvarchar(256)),
    CAST(SERVERPROPERTY('Edition') AS nvarchar(256)),
    CAST(SERVERPROPERTY('ProductVersion') AS nvarchar(64)),
    CAST(SERVERPROPERTY('ProductLevel') AS nvarchar(64)),
    CAST(SERVERPROPERTY('IsIntegratedSecurityOnly') AS int),
    CAST(SERVERPROPERTY('IsClustered') AS int),
    CAST(SERVERPROPERTY('IsHadrEnabled') AS int)
```

Shared column-list helper:

```sql
SELECT COLUMN_NAME
FROM INFORMATION_SCHEMA.COLUMNS
WHERE TABLE_SCHEMA = 'dbo'
  AND TABLE_NAME = 'FireRecords'
ORDER BY ORDINAL_POSITION
```

### 6.2 Satellite monitoring (`GET /api/satellite-monitoring?database=...`)

The backend caches each database's response in process memory for **300 seconds** (`_SATELLITE_CACHE`, `SATELLITE_CACHE_SECONDS = 300`); cached responses return `cached: true` and the original `generated_at`. The result is computed from stored records only (`live_feed_configured: false`).

```sql
SELECT
    COALESCE(satellite, 'Unknown'),
    COALESCE(instrument, 'Unknown'),
    COALESCE(source_dataset, 'Unknown'),
    COUNT_BIG(*),
    MIN(acq_date),
    MAX(acq_date),
    MIN(acq_time),
    MAX(acq_time),
    SUM(TRY_CONVERT(float, frp)),
    COUNT(TRY_CONVERT(float, frp)),
    SUM(TRY_CONVERT(float, brightness)),
    COUNT(TRY_CONVERT(float, brightness)),
    SUM(CASE WHEN daynight = 'D' THEN 1 ELSE 0 END),
    SUM(CASE WHEN daynight = 'N' THEN 1 ELSE 0 END),
    MIN(
        CONVERT(char(10), acq_date, 23) + ' ' +
        RIGHT('0000' + CAST(acq_time AS varchar(4)), 4)
    ),
    MAX(
        CONVERT(char(10), acq_date, 23) + ' ' +
        RIGHT('0000' + CAST(acq_time AS varchar(4)), 4)
    )
FROM dbo.FireRecords
GROUP BY satellite, instrument, source_dataset
ORDER BY COUNT_BIG(*) DESC
```

The response also derives per-satellite averages (`frp_sum/frp_count`, `brightness_sum/brightness_count`), first/latest observation timestamps, day/night counts, percentages, and overall coverage in Python from these grouped rows.

### 6.3 Database management (`GET /api/database-management?database=...`)

```sql
SELECT DB_NAME(), USER_NAME(), SUSER_SNAME()
```

```sql
SELECT COUNT_BIG(*)
FROM dbo.FireRecords
```

```sql
SELECT MIN(acq_date), MAX(acq_date)
FROM dbo.FireRecords
```

```sql
SELECT
    s.name,
    t.name,
    t.create_date,
    t.modify_date,
    (
        SELECT COUNT(*)
        FROM sys.columns c
        WHERE c.object_id = t.object_id
    ),
    (
        SELECT COUNT(*)
        FROM sys.indexes i
        WHERE i.object_id = t.object_id
          AND i.index_id > 0
    )
FROM sys.tables t
JOIN sys.schemas s ON s.schema_id = t.schema_id
WHERE t.name = 'FireRecords'
```

```sql
SELECT SUM(p.rows)
FROM sys.partitions p
JOIN sys.tables t ON t.object_id = p.object_id
WHERE t.name = 'FireRecords'
  AND p.index_id IN (0, 1)
```

```sql
SELECT
    c.ORDINAL_POSITION,
    c.COLUMN_NAME,
    c.DATA_TYPE,
    c.CHARACTER_MAXIMUM_LENGTH,
    c.NUMERIC_PRECISION,
    c.NUMERIC_SCALE,
    c.IS_NULLABLE
FROM INFORMATION_SCHEMA.COLUMNS c
WHERE c.TABLE_SCHEMA = 'dbo'
  AND c.TABLE_NAME = 'FireRecords'
ORDER BY c.ORDINAL_POSITION
```

```sql
SELECT
    i.name,
    i.type_desc,
    i.is_unique,
    i.is_primary_key,
    STRING_AGG(
        c.name,
        ', '
    ) WITHIN GROUP (ORDER BY ic.key_ordinal)
FROM sys.indexes i
JOIN sys.index_columns ic
  ON ic.object_id = i.object_id
 AND ic.index_id = i.index_id
JOIN sys.columns c
  ON c.object_id = ic.object_id
 AND c.column_id = ic.column_id
WHERE i.object_id = OBJECT_ID('dbo.FireRecords')
  AND i.index_id > 0
GROUP BY
    i.index_id,
    i.name,
    i.type_desc,
    i.is_unique,
    i.is_primary_key
ORDER BY i.index_id
```

This endpoint also calls the shared server-properties and storage helpers above. Note: because the index query aggregates all `sys.index_columns`, for the Advanced clustered columnstore it returns all 17 column names as `key_columns`; it does not distinguish columnstore columns from B-tree key columns.

### 6.4 Distributed status (`GET /api/distributed-status`)

The endpoint connects to `NASA_FireDB_Advanced` for server-level metadata, then opens a separate connection to each database for row-range comparison.

```sql
SELECT
    name,
    is_published,
    is_subscribed,
    is_merge_published,
    is_distributor
FROM sys.databases
WHERE name IN (?, ?)
ORDER BY name
```
*(parameters: `NASA_FireDB_Traditional`, `NASA_FireDB_Advanced`)*

```sql
SELECT
    name,
    product,
    provider,
    data_source,
    catalog,
    is_linked
FROM sys.servers
WHERE is_linked = 1
ORDER BY name
```

```sql
SELECT
    ag.name,
    ar.replica_server_name,
    ar.availability_mode_desc,
    ar.failover_mode_desc,
    ars.role_desc,
    ars.synchronization_health_desc
FROM sys.availability_groups ag
JOIN sys.availability_replicas ar
  ON ar.group_id = ag.group_id
LEFT JOIN sys.dm_hadr_availability_replica_states ars
  ON ars.replica_id = ar.replica_id
ORDER BY ag.name, ar.replica_server_name
```

Per database:

```sql
SELECT
    COUNT_BIG(*),
    MIN(acq_date),
    MAX(acq_date),
    MIN(FireID),
    MAX(FireID)
FROM dbo.FireRecords
```

Actual topology result: 1 node; 2 aligned database copies; `distributed_processing.available = false`; no AG, no replication, `HADR` disabled, not clustered. The single `sys.servers` linked entry returned is `CampusB_Server` with provider `SQLNCLI`, `data_source = YourServerName`, `is_remote_login_enabled = false`, `is_rpc_out_enabled = false`, `is_data_access_enabled = true`, `is_collation_compatible = false`, `uses_remote_collation = true`. The backend marks it `verified: false` and does not contact it.

### 6.5 Security overview (`GET /api/security-overview`)

```sql
SELECT SUSER_SNAME(), IS_SRVROLEMEMBER('sysadmin')
```

```sql
SELECT COUNT(*)
FROM sys.server_principals
WHERE type IN ('S', 'U', 'G')
```

```sql
SELECT COUNT(*)
FROM sys.server_principals
WHERE type = 'R'
```

```sql
SELECT r.name
FROM sys.server_role_members m
JOIN sys.server_principals r
  ON r.principal_id = m.role_principal_id
WHERE m.member_principal_id = SUSER_ID()
ORDER BY r.name
```

```sql
SELECT
    session_id,
    login_name,
    host_name,
    program_name,
    status,
    login_time
FROM sys.dm_exec_sessions
WHERE is_user_process = 1
ORDER BY session_id
```

Per database:

```sql
SELECT
    DB_NAME(),
    USER_NAME(),
    SUSER_SNAME(),
    IS_SRVROLEMEMBER('sysadmin'),
    IS_ROLEMEMBER('db_owner'),
    IS_ROLEMEMBER('db_datareader'),
    IS_ROLEMEMBER('db_datawriter'),
    IS_ROLEMEMBER('db_ddladmin'),
    IS_ROLEMEMBER('db_securityadmin')
```

```sql
SELECT
    HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'SELECT'),
    HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'INSERT'),
    HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'UPDATE'),
    HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'DELETE'),
    HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'ALTER'),
    HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'CONTROL')
```

```sql
SELECT r.name
FROM sys.database_role_members m
JOIN sys.database_principals r
  ON r.principal_id = m.role_principal_id
WHERE m.member_principal_id = USER_ID()
ORDER BY r.name
```

```sql
SELECT name, type_desc
FROM sys.database_principals
WHERE type IN ('S', 'U', 'G')
  AND name NOT IN ('guest', 'INFORMATION_SCHEMA', 'sys')
ORDER BY name
```

Observed security facts: current Windows login is `sysadmin`; database user is `dbo`; `HAS_PERMS_BY_NAME` returns true for SELECT, INSERT, UPDATE, DELETE, ALTER and CONTROL in both databases; 10 server principals counted as logins (`S`/`U`/`G`) and 19 server roles. The API has no write/admin endpoints; Query Laboratory rejects write statements and rolls back. These are application-level controls and do not remove the login's SQL Server permissions.

### 6.6 Fire detections (`GET /api/fire-detections`)

Optional filters are constructed as `acq_date >= ?` and/or `acq_date <= ?` joined by `AND` into `{where_clause}`. The endpoint first counts filtered rows:

```sql
SELECT COUNT_BIG(*)
FROM dbo.FireRecords
{where_clause}
```

If a date filter is present, it separately obtains the unfiltered count:

```sql
SELECT COUNT_BIG(*)
FROM dbo.FireRecords
```

For unfiltered requests it checks whether FireIDs are dense:

```sql
SELECT MIN([FireID]), MAX([FireID])
FROM dbo.FireRecords
```

Then one of these paths is used:

- **Sampled global-map path** (`sample=true` and no date filter):

```sql
SELECT TOP (?)
    *
FROM dbo.FireRecords
WHERE FireID % 10000 = 0
  AND latitude IS NOT NULL
  AND longitude IS NOT NULL
```

- **Dense-ID unfiltered page path** (no date filter; `MAX(FireID) - MIN(FireID) + 1 = COUNT(*)`):

```sql
SELECT *
FROM dbo.FireRecords
WHERE [FireID] BETWEEN ? AND ?
ORDER BY [FireID]
```

- **Unfiltered first page / all offset-0 requests** (uses `TOP` to avoid full sort on columnstore):

```sql
SELECT TOP (?)
    *
FROM dbo.FireRecords
{where_clause}
ORDER BY [FireID]
OPTION (RECOMPILE)
```

- **Filtered/offset pagination (offset > 0 or non-dense IDs):**

```sql
SELECT *
FROM dbo.FireRecords
{where_clause}
ORDER BY [FireID]
OFFSET ? ROWS
FETCH NEXT ? ROWS ONLY
OPTION (RECOMPILE)
```

### 6.7 Analytics (`GET /api/analytics`)

The backend reads actual column names from `INFORMATION_SCHEMA.COLUMNS` (helper above), resolves `frp`, `brightness` (falling back to `bright_ti4`/`bright_t31`), `satellite` (or `instrument`) and `acq_date` (or `date`/`acquisition_date`), and builds dynamic identifiers. Actual table has `frp`, `brightness`, `satellite`, `acq_date`.

```sql
SELECT COUNT_BIG(*)
FROM dbo.FireRecords
```

When a satellite filter is supplied, the filtered count is:

```sql
SELECT COUNT_BIG(*)
FROM dbo.FireRecords
 WHERE [satellite] = ?
```

Average fire radiative power:

```sql
SELECT AVG(TRY_CONVERT(float, [frp])) FROM dbo.FireRecords
```
*(followed by the optional `WHERE [satellite] = ?` filter)*

Average brightness:

```sql
SELECT AVG(TRY_CONVERT(float, [brightness])) FROM dbo.FireRecords
```
*(followed by the optional `WHERE [satellite] = ?` filter)*

Satellite distribution (always unfiltered so the filter list remains complete):

```sql
SELECT [satellite], COUNT_BIG(*)
FROM dbo.FireRecords
GROUP BY [satellite]
ORDER BY COUNT_BIG(*) DESC, [satellite]
```

Monthly activity (uses TRY_CONVERT and optional satellite predicate):

```sql
SELECT
    CONVERT(char(7), TRY_CONVERT(date, [acq_date]), 120),
    COUNT_BIG(*)
FROM dbo.FireRecords
WHERE TRY_CONVERT(date, [acq_date]) IS NOT NULL
AND [satellite] = ?
GROUP BY CONVERT(
    char(7),
    TRY_CONVERT(date, [acq_date]),
    120
)
ORDER BY 1
```
*(the `AND [satellite] = ?` line is omitted when no satellite filter is supplied)*

### 6.8 Query Laboratory (`POST /api/query`)

Before execution the backend validates the submitted SQL using `validate_read_only_query`:

- Strips string literals, bracket identifiers, `--` comments and `/* ... */` comments (including nested block comments).
- Accepts only a single statement that, after normalization, starts with `SELECT` or `WITH`.
- Rejects any internal semicolon (only a trailing semicolon is stripped).
- Rejects these keywords anywhere outside literals/comments: `ALTER`, `BACKUP`, `BULK`, `CHECKPOINT`, `CREATE`, `DBCC`, `DECLARE`, `DELETE`, `DENY`, `DROP`, `EXEC`, `EXECUTE`, `GRANT`, `INSERT`, `INTO`, `KILL`, `MERGE`, `OPENQUERY`, `OPENROWSET`, `OPENDATASOURCE`, `RECONFIGURE`, `RESTORE`, `REVOKE`, `SET`, `SHUTDOWN`, `TRUNCATE`, `UPDATE`, `UPDATETEXT`, `USE`, `WAITFOR`, `WRITETEXT`.
- Rejects `sp_*` / `xp_*` system procedure names.

Transaction/session setup before executing the user SELECT:

```sql
SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED; SET LOCK_TIMEOUT 15000;
```

Then the submitted SELECT is executed, results are fetched (default `max_rows = 1000`, allowed 1–5000; row cap enforced), and the transaction is **always rolled back** before closing the connection. This is an application guard, not a SQL Server permission boundary.

### 6.9 Benchmark query (`GET /api/performance-benchmark`)

Benchmark session setup and measured query (identical query on both databases):

```sql
SET STATISTICS IO ON; SET STATISTICS TIME ON; SET NOCOUNT ON;
```

```sql
SELECT COUNT_BIG(*)
FROM dbo.FireRecords;
```

The backend parses SQL Server's STATISTICS messages for `CPU time = <n> ms` (takes the last CPU message) and `logical reads <n>` (sums logical-read messages). See Section 7 for methodology and measured output.

---

## 7. Benchmark methodology and actual recorded results

### 7.1 Implemented application benchmark: methodology

Source: `backend/main.py` — `measure_count_query()` and `GET /api/performance-benchmark`; frontend: `frontend/src/pages/PerformanceBenchmark.jsx`.

**Exact query (same on both databases):**

```sql
SELECT COUNT_BIG(*)
FROM dbo.FireRecords;
```

**Procedure implemented in `backend/main.py`:**

1. **Warm-up:** one unrecorded `measure_count_query()` call is made for each database, in `DATABASES` order (`NASA_FireDB_Traditional`, then `NASA_FireDB_Advanced`).
2. **Measured runs:** `runs` iterations (API default 3; allowed 1–10; frontend choices 1, 3, 5, 10). Execution order alternates to reduce order bias:
   - even run number: Traditional, then Advanced;
   - odd run number: Advanced, then Traditional.
3. **Per-run measurement:**
   - Opens a fresh connection (connection setup excluded from timing).
   - Runs `SET STATISTICS IO ON; SET STATISTICS TIME ON; SET NOCOUNT ON;` and drains result sets.
   - Starts `time.perf_counter()`, executes `SELECT COUNT_BIG(*) FROM dbo.FireRecords;`, fetches the single result row, then stops the timer. Timing therefore covers execute + first fetch, not connection setup, `SET STATISTICS`, or later message collection.
   - Reads SQL Server messages after execution: last `CPU time = ... ms` value and sum of `logical reads <n>` values (integer logical-read count reported as a number by the API).
   - Verifies returned `total_records` (5,452,404 on both).
4. **Aggregation:** per database, `statistics.median` is computed for elapsed ms, CPU ms and logical reads. API response reports medians, `total_records` from the last sample, `runs`, and all `individual_runs_ms`.
5. **Comparison:** `improvement_percent = (traditional_median - advanced_median) / traditional_median * 100`; `speedup = traditional_median / advanced_median`.
6. **Reported fields:** query string, `runs_per_database`, `warmup_runs: 1`, `measurement: "Median execution time in milliseconds"`, results array, comparison object.

**Conditions and limitations of this benchmark:**

- Both databases were already online and served from the same single SQL Server Express instance; the SQL Server buffer pool/cache was **warm** because of the explicit warm-up and repeated runs. No `DBCC DROPCLEANBUFFERS` or cache-clearing step is implemented.
- One client ran queries sequentially; no concurrent workload, network variation or cold-cache test is included.
- The benchmark measures only `COUNT_BIG(*)`; it does not record execution plans or run the eight experiment types listed in the older report (indexing variants, partitioning, joins, aggregation strategies, scalability, concurrency, distributed query).
- The API's returned `logical_reads` for Traditional (11,490 median) and Advanced (14 median) are SQL Server counter outputs for different physical access paths; they should not be interpreted as the same page type without plan inspection.

### 7.2 Live results measured during this inspection (19 Dec 2026)

Request: `GET http://127.0.0.1:8000/api/performance-benchmark?runs=10`  
HTTP status: `200`; client wall time: ~6,134.5 ms. Raw response:

```json
{"status":"success","query":"SELECT COUNT_BIG(*) FROM dbo.FireRecords","runs_per_database":10,"warmup_runs":1,"measurement":"Median execution time in milliseconds","results":[{"database":"NASA_FireDB_Traditional","elapsed_ms":547.6,"cpu_ms":546.5,"logical_reads":11490.0,"result_rows":1,"total_records":5452404,"runs":10,"individual_runs_ms":[564.2,566.81,526.08,512.63,524.06,588.28,557.6,537.6,557.63,520.86]},{"database":"NASA_FireDB_Advanced","elapsed_ms":8.96,"cpu_ms":7.5,"logical_reads":14.0,"result_rows":1,"total_records":5452404,"runs":10,"individual_runs_ms":[8.39,8.83,9.08,9.01,9.91,9.45,9.12,8.85,8.9,8.68]}],"comparison":{"improvement_percent":98.36,"speedup":61.12}}
```

**Recorded summary (exact API medians):**

| Metric | `NASA_FireDB_Traditional` | `NASA_FireDB_Advanced` |
|---|---:|---:|
| Query | `SELECT COUNT_BIG(*) FROM dbo.FireRecords` | same |
| Warm-up runs (unrecorded) | 1 | 1 |
| Measured runs | 10 | 10 |
| Total records returned/checked | 5,452,404 | 5,452,404 |
| Result rows | 1 | 1 |
| Median elapsed | **547.60 ms** | **8.96 ms** |
| Median CPU time | 546.50 ms | 7.50 ms |
| Median logical reads | 11,490 | 14 |
| Individual elapsed (ms) | 564.20, 566.81, 526.08, 512.63, 524.06, 588.28, 557.60, 537.60, 557.63, 520.86 | 8.39, 8.83, 9.08, 9.01, 9.91, 9.45, 9.12, 8.85, 8.90, 8.68 |
| Min–max individual elapsed | 512.63–588.28 ms | 8.39–9.91 ms |
| Arithmetic mean of individual runs (derived here) | 545.58 ms | 9.02 ms |
| Reported improvement | — | **98.36% lower** (returned by API) |
| Reported speedup | — | **61.12×** (returned by API) |

Observation: the live result is consistent with the deployed physical designs differing substantially for this scan-style query (rowstore B-tree storage in Traditional versus clustered columnstore storage in Advanced), but the result is specific to this query, warm-cache conditions, and this machine. It should not be generalized to point lookups or write workloads.

### 7.3 Previously recorded screenshot-derived benchmark evidence (external documentation package)

While searching for existing documentation, an older documentation package was found outside the project (not included in this repository):

- `NASA_FireDB_Final_Project_Report.docx`
- `NASA_FireDB_Project_Documentation.md`
- `Benchmark_Evidence_From_Screenshots.csv`
- `README.txt`

The CSV records data transcribed from SSMS screenshots supplied earlier to that documentation effort. The original screenshots and the SQL script(s) for that legacy benchmark were **not found in the project**; the exact benchmark query and run conditions for these values are therefore not recorded in the available files. The CSV states:

```csv
Database,Run,Elapsed_ms,CPU_ms,Evidence_status
NASA_FireDB_Traditional,1,5068,5000,Visible completed run in supplied screenshot
NASA_FireDB_Traditional,2,5181,4984,Visible completed run in supplied screenshot
NASA_FireDB_Traditional,3,5152,5000,Visible completed run in supplied screenshot
NASA_FireDB_Traditional,4,5197,5047,Visible completed run in supplied screenshot
NASA_FireDB_Traditional,5,5202,5047,Visible completed run in supplied screenshot
NASA_FireDB_Advanced,1,1668,1609,Visible completed run in supplied screenshot
NASA_FireDB_Advanced,2,1830,1610,Visible completed run in supplied screenshot
NASA_FireDB_Advanced,3,1760,1609,Visible completed run in supplied screenshot
NASA_FireDB_Advanced,4,1750,1594,Visible completed run in supplied screenshot
```

The companion Markdown/report files describe this as preliminary evidence with unequal sample counts:

| Legacy screenshot-derived metric | Traditional (5 visible runs) | Advanced (4 visible runs) | Status / caveat |
|---|---:|---:|---|
| Elapsed values (ms) | 5068, 5181, 5152, 5197, 5202 | 1668, 1830, 1760, 1750 | Fifth advanced run shown beginning only; completion not legible |
| CPU values (ms) | 5000, 4984, 5000, 5047, 5047 | 1609, 1610, 1609, 1594 | Transcribed in external CSV |
| Mean elapsed | 5160.0 ms | 1752.0 ms | Unequal run counts; legacy unknown query |
| Median elapsed | 5181.0 ms | 1755.0 ms | Descriptive only |
| Claimed reduction / ratio | — | 66.0% lower mean; ~2.95× | Derived from unequal samples in external doc |
| I/O visible in screenshots | 83,002 logical reads | 2,733 LOB logical reads; 6 segment reads; 0 segment skipped | Not equivalent counters as documented there |

This legacy evidence is **not interchangeable** with the current live `/api/performance-benchmark` result (which uses `COUNT_BIG(*)` and 10 runs per database). It is included for completeness and provenance. The screenshots themselves were not available to re-verify.

### 7.4 Benchmarks / experiments with no recorded results

The older report lists eight intended benchmark experiments (indexing, partitioning, rowstore vs columnstore, join performance, aggregation strategies, scalability, concurrency, distributed query). No scripts, result tables (`BenchmarkRuns`, `BenchmarkResults` do not exist), CSV files inside the project, or API endpoints for those eight experiments were found. Therefore only the following actual measurements are available in this appendix:

1. Current live application `COUNT_BIG(*)` benchmark (10 runs per database; Section 7.2).
2. Legacy external screenshot-transcribed single-query evidence (unequal 5 vs 4 runs, unknown SQL; Section 7.3).

### 7.5 Other application behavior (not benchmark results)

`/api/satellite-monitoring` caches each database's grouped result for **300 seconds** in backend process memory, so first and later requests can have different latency. No controlled multi-run timing of that endpoint was part of this inspection, and no satellite-monitoring timing claims are made here. Likewise, the eight planned benchmark experiments from the older report have no recorded results in the deployed project or databases.

---

## 8. Advanced techniques and implementation status

| Technique / feature | Status | Evidence |
|---|---|---|
| Clustered columnstore index | **Implemented — Advanced only** | `CCI_FireRecords` on all 17 columns; 6 compressed row groups; 96.20 MB used data vs 645.41 MB rowstore data in Traditional; persisted SKU feature `ColumnStoreIndex` |
| Rowstore B-tree indexes | **Implemented — Traditional** | PK clustered on `FireID`; nonclustered `acq_date`, `frp`, `(latitude, longitude)` |
| Composite nonclustered index | **Implemented — Advanced** | `IX_FireRecords_AcqDate_FRP (acq_date, frp)` |
| Primary-key enforcement | **Traditional only** | PK `PK__FireReco__E1DECA743C2D895D` on `FireID`; Advanced has no PK/unique constraint |
| Table partitioning | **Not implemented** | 0 partition functions/schemes; all tables/indexes single partition |
| Query Store | **Enabled in both** | `is_query_store_on = 1`; actual state `READ_WRITE`; 1 MB current / 1,000 MB max |
| Automatic tuning (force last good plan) | **Available but off** | `actual_state_desc = OFF`, reason `AUTO_CONFIGURED`, both DBs |
| Stored procedures / views / functions / triggers | **Not implemented** | 0 of each in both databases |
| Synonyms / sequences | **Not implemented** | 0 of each |
| Database replication / Availability Groups / HADR / clustering | **Not configured** | replication flags all 0; 0 AG rows; `IsHadrEnabled = 0`; `IsClustered = 0`; backend returns `distributed_processing.available: false` |
| Linked server / distributed query | **Metadata entry only, not verified/used** | `CampusB_Server` (`SQLNCLI`, placeholder `YourServerName`); API `verified: false`; not contacted; no distributed query workload |
| In-memory OLTP | **Not implemented** | both tables `is_memory_optimized = 0` |
| Temporal tables | **Not implemented** | both `NON_TEMPORAL_TABLE` |
| Change Data Capture (CDC) | **Not implemented** | `is_cdc_enabled = 0`; no change-tracking rows |
| Transparent Data Encryption / Always Encrypted / masking | **Not implemented** | `is_encrypted = 0`; no encrypted columns; `is_masked = 0` for all columns |
| Row-level security (RLS) | **Not implemented** | 0 security policies |
| Full-text search / external tables | **Not implemented** | 0 full-text indexes/catalogs; 0 external tables |
| SQL Server backups in history | **None recorded** | no `msdb.dbo.backupset` rows for either DB; no `.bak` in project |
| ETL/staging table | **Present in Traditional only, undocumented** | `dbo.FireRecords_Stage`, heap, 5,452,404 rows, 16 `varchar` columns, 0 indexes; not referenced by app code |
| Application-level response cache | **Implemented** | Satellite monitoring cache, 300 s per database, process-local in-memory only; not persisted |
| Application-level read-only controls | **Implemented** | No write endpoints; Query Lab single-SELECT guard, rollback, READ UNCOMMITTED, lock timeout 15 s; CORS limited to localhost/127.0.0.1 origins; current login still has full SQL Server permissions |
| Query-shape optimizations in app | **Implemented in backend** | Dense `FireID` key-range pagination; `TOP` for offset 0; `OPTION (RECOMPILE)` on detection queries; conditional filtered counts; `TRY_CONVERT(float, ...)`; `sp_spaceused` and catalog metadata reporting |
| Benchmarking | **Implemented for one query only** | `GET /api/performance-benchmark` with warm-up, alternating order, median elapsed/CPU/logical reads; see Section 7 |
| FireRecords analytical dataset scope | **Limited actual scope** | 5,452,404 rows covering 2025-01-01 to 2025-01-31 (target of 10 million in older docs is not met) |

**Data quality notes observed without modifying data:** `source_dataset` values include trailing `\r` characters; `SNPP` has instrument value `SNPP`; source labels do not follow one uniform naming convention. Also, `FireRecords_Stage` duplicates 5.45M rows in Traditional as raw `varchar` fields, which materially increases Traditional database file usage (its 642.76 MB reserved is separate from the 1,013.84 MB reserved for `FireRecords`).

---

## 9. Unavailable or non-retrievable information and limitations

The following could not be retrieved or verified from the project/available sources; none has been invented:

1. **Existing documentation folder:** No folder named `documentation`, `docs`, `report`, or similar existed in the repository at inspection time. The `documentation` folder containing this file was created solely for the requested appendix. Older documentation files existed only outside the project and are not included.
2. **Original database creation scripts / ETL scripts:** No `.sql` or import script for creating `NASA_FireDB_Traditional`, `NASA_FireDB_Advanced`, their tables/indexes, or loading the data exists in the project or backups. The DDL in Section 2.3 is reconstructed from live catalog metadata.
3. **Original legacy benchmark SQL and screenshots:** The external documentation package records screenshot-transcribed timings but not the exact SQL or screenshots; the fifth Advanced run completion is missing, sample counts are unequal (5 vs 4), and the 83,002 vs 2,733 I/O counters are not equivalent metric types.
4. **Stored benchmark history in the project/database:** No benchmark result table, CSV/JSON result file, or benchmark script exists in the project or databases; only the live API call performed in this inspection produced the 10-run result in Section 7.2. The eight planned benchmark experiments have no recorded results.
5. **Execution plans for benchmark:** The `/api/performance-benchmark` response does not include or persist execution-plan XML. Exact plan operators/access paths were not captured by the endpoint; only elapsed time, CPU time and logical reads are reported.
6. **Purpose/lineage of `dbo.FireRecords_Stage`:** The table exists in Traditional with 5,452,404 rows and raw varchar columns, but no code references or creation/load script was found to explain its intended use or when/how it was populated.
7. **Backup evidence:** `msdb.dbo.backupset` has no backup history for either database at inspection time, so actual backup/restore capability or last backup time cannot be documented from recorded evidence.
8. **Distributed query behavior:** The linked-server entry `CampusB_Server` points at placeholder `YourServerName` and is not contacted by the application (`verified: false`); no availability group, replication, HADR, or second server exists. Actual linked-server query latency/failure behavior could not be tested from configured evidence and was not tested here.
9. **Live satellite telemetry / FIRMS feed:** Not configured. The application explicitly reports `monitoring_mode: "Stored NASA FIRMS records"` and `live_feed_configured: false`; all satellite statistics are derived from stored SQL Server records.
10. **Undocumented/unimplemented database features:** No stored procedures, views, functions, triggers, partitioning, RLS, CDC, temporal tables, in-memory OLTP, Always Encrypted/TDE, synonyms, sequences, full-text indexes, external tables, or automatic tuning enablement were found. They are listed as not implemented/not enabled rather than assumed from course requirements.
11. **Timestamps/time zones:** Catalog timestamps are reported exactly as returned by SQL Server. The session clock observed `2026-12-19 00:52:11 +05:00` local and `2026-12-18 19:52:11 UTC`; no conversion was applied to catalog `create_date`/`modify_date` values. Where a precise time-of-day matters, verify against the server's clock/time-zone settings.

### Primary sources checked

- `backend/main.py` — all API endpoints, SQL strings, guards, cache and benchmark code.
- `backend/test_db.py` — connection test only.
- `frontend/src/pages/PerformanceBenchmark.jsx` — benchmark UI and request to `/api/performance-benchmark?runs=...`.
- `frontend/src/services/api.js` — other frontend API calls.
- Read-only SQL Server catalog/DMV queries against the configured local SQL Server instance (live outputs reported above).
- Older external documentation package referenced in Section 7.3 (not included in this repository; clearly separated from live verification).

*Document location:*  
`documentation/NASA_FireDB_Technical_Appendix.md`


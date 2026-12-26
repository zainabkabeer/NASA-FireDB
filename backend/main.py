
import copy
import os
import re
import statistics
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime, timedelta
from decimal import Decimal
from pathlib import Path

import pyodbc
from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field


def load_local_env():
    """Loads key=value pairs from the repository-root .env if present."""

    dotenv_path = Path(__file__).resolve().parent.parent / ".env"

    if not dotenv_path.is_file():
        return

    try:
        lines = dotenv_path.read_text(encoding="utf-8-sig").splitlines()
    except OSError:
        return

    for raw_line in lines:
        line = raw_line.strip()

        if not line or line.startswith("#") or "=" not in line:
            continue

        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip()

        if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
            value = value[1:-1]

        if key:
            os.environ.setdefault(key, value)


load_local_env()


def env_flag(name, default):
    raw_value = os.getenv(name)

    if raw_value is None:
        return default

    return raw_value.strip().lower() in {"1", "true", "yes", "on"}


# ---------------------------------------------------------
# APPLICATION
# ---------------------------------------------------------

app = FastAPI(
    title="NASA FireDB API",
    description="API for NASA FireDB Traditional and Advanced databases",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173"
    ],
    allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)


# ---------------------------------------------------------
# DATABASE CONFIGURATION
# ---------------------------------------------------------

SERVER = os.getenv("SQL_SERVER", r"localhost\SQLEXPRESS").strip()
SQL_DRIVER = os.getenv("SQL_DRIVER", "{SQL Server}").strip().strip("{}")
SQL_TRUSTED_CONNECTION = env_flag("SQL_TRUSTED_CONNECTION", True)
SQL_TRUST_SERVER_CERTIFICATE = env_flag("SQL_TRUST_SERVER_CERTIFICATE", True)
SQL_USER = os.getenv("SQL_USER", "").strip()
SQL_PASSWORD = os.getenv("SQL_PASSWORD", "")
SQL_CONNECTION_TIMEOUT = int(os.getenv("SQL_CONNECTION_TIMEOUT", "15"))

DATABASES = [
    "NASA_FireDB_Traditional",
    "NASA_FireDB_Advanced"
]

# Aggregating 5.4M stored records by satellite takes tens of seconds on
# the rowstore (Traditional) copy, so successful results are cached briefly
# per database. The cache is process-local and in-memory only.
_SATELLITE_CACHE = {}
SATELLITE_CACHE_SECONDS = 300


# ---------------------------------------------------------
# READ-THROUGH RESPONSE CACHE
# ---------------------------------------------------------
# The stored dataset is historical and read-only, so repeated identical
# requests can be served from a small bounded in-memory cache. Keys include
# every database/filter/pagination parameter so responses never leak across
# different query shapes. Nothing is written back to SQL Server.

class TTLCache:
    def __init__(self, ttl_seconds, max_entries):
        self.ttl_seconds = ttl_seconds
        self.max_entries = max_entries
        self._items = {}
        self._lock = threading.Lock()

    def get(self, key):
        now = time.monotonic()
        with self._lock:
            item = self._items.get(key)
            if not item:
                return None
            expires_at, value = item
            if expires_at <= now:
                self._items.pop(key, None)
                return None
            return copy.deepcopy(value)

    def set(self, key, value):
        now = time.monotonic()
        with self._lock:
            if key not in self._items and len(self._items) >= self.max_entries:
                expired = [
                    item_key
                    for item_key, (expires_at, _) in self._items.items()
                    if expires_at <= now
                ]
                for item_key in expired:
                    self._items.pop(item_key, None)
                if len(self._items) >= self.max_entries:
                    oldest_key = min(
                        self._items,
                        key=lambda item_key: self._items[item_key][0]
                    )
                    self._items.pop(oldest_key, None)
            self._items[key] = (now + self.ttl_seconds, copy.deepcopy(value))

    def __len__(self):
        with self._lock:
            return len(self._items)


CACHE_TTLS = {
    "overview": 120,
    "analytics": 300,
    "fire_detections": 300,
    "management": 300,
    "topology": 300,
    "security": 60
}

_OVERVIEW_CACHE = TTLCache(CACHE_TTLS["overview"], max_entries=4)
_ANALYTICS_CACHE = TTLCache(CACHE_TTLS["analytics"], max_entries=32)
_ANALYTICS_SATELLITE_GROUPS_CACHE = TTLCache(
    CACHE_TTLS["analytics"], max_entries=8
)
_FIRE_DETECTIONS_CACHE = TTLCache(
    CACHE_TTLS["fire_detections"], max_entries=128
)
_MANAGEMENT_CACHE = TTLCache(CACHE_TTLS["management"], max_entries=8)
_TOPOLOGY_CACHE = TTLCache(CACHE_TTLS["topology"], max_entries=2)
_SECURITY_CACHE = TTLCache(CACHE_TTLS["security"], max_entries=2)
_QUICK_SUMMARY_CACHE = TTLCache(30, max_entries=8)


def get_cached(cache, key):
    """Returns a copy of a fresh cached response marked as cached."""

    cached = cache.get(key)
    if cached is None:
        return None

    cached["cached"] = True
    cached["cache_ttl_seconds"] = cache.ttl_seconds
    return cached


def store_cached(cache, key, payload):
    """Stores a completed successful payload and returns it unchanged."""

    payload["cached"] = False
    payload["cache_ttl_seconds"] = cache.ttl_seconds
    cache.set(key, payload)
    return payload


AGGREGATE_WORKERS = 4


def dense_fire_id_ranges(database, workers=AGGREGATE_WORKERS):
    """Returns disjoint FireID ranges covering a dense, keyed table.

    The stored FireRecords table has a dense FireID range. Splitting a
    full-table aggregate into a few key-range reads lets the rowstore
    (Traditional) copy use multiple SQL connections without changing any
    query semantics. Sparse or unexpected layouts fall back to one query.
    """

    connection = None

    try:
        connection = get_connection(database)
        cursor = connection.cursor()

        cursor.execute("""
            SELECT MIN([FireID]), MAX([FireID])
            FROM dbo.FireRecords
        """)
        bounds = cursor.fetchone()
        row_count = get_table_row_count(cursor)

        if (
            not bounds
            or bounds[0] is None
            or bounds[1] is None
            or not row_count
            or row_count <= 0
        ):
            return None

        min_fire_id = int(bounds[0])
        max_fire_id = int(bounds[1])

        if max_fire_id - min_fire_id + 1 != row_count:
            return None

        chunk_count = max(1, min(workers, row_count))
        width = (row_count + chunk_count - 1) // chunk_count
        ranges = []

        for index in range(chunk_count):
            start = min_fire_id + index * width
            if start > max_fire_id:
                break
            end = min(max_fire_id, start + width - 1)
            ranges.append((start, end))

        return ranges
    except Exception:
        return None
    finally:
        if connection:
            connection.close()


def _execute_chunk_query(database, sql, params):
    connection = None

    try:
        connection = get_connection(database)
        cursor = connection.cursor()
        cursor.execute("SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;")
        cursor.execute(sql, *params)
        return cursor.fetchall()
    finally:
        if connection:
            connection.close()


def run_chunked_aggregate_queries(
    database,
    queries,
    workers=AGGREGATE_WORKERS
):
    """Runs aggregate SQL templates over dense FireID chunks in parallel.

    queries is a list of (sql_template, where_clause, params) tuples. Each
    template must contain a {where} placeholder for the FireID range predicate.
    Returns a list of row lists (one per query), or None when the table layout
    is not dense so the caller can run its original single query.
    """

    ranges = dense_fire_id_ranges(database, workers)
    if not ranges:
        return None

    tasks = []
    results = [[] for _ in queries]

    for query_index, (template, where_clause, params) in enumerate(queries):
        extra_clause = (
            f" AND ({where_clause})" if where_clause else ""
        )
        sql = template.replace(
            "{where}",
            f"[FireID] BETWEEN ? AND ?{extra_clause}"
        )

        for start, end in ranges:
            tasks.append((
                query_index,
                sql,
                (start, end, *params)
            ))

    with ThreadPoolExecutor(max_workers=min(workers, len(tasks))) as pool:
        future_map = {
            pool.submit(_execute_chunk_query, database, sql, params):
                query_index
            for query_index, sql, params in tasks
        }

        for future in as_completed(future_map):
            query_index = future_map[future]
            results[query_index].extend(future.result())

    return results


def dataset_quick_summary(database):
    """Returns fast stored-dataset metadata for immediate page context."""

    cached = get_cached(_QUICK_SUMMARY_CACHE, database)
    if cached is not None:
        return cached

    connection = None

    try:
        connection = get_connection(database)
        cursor = connection.cursor()

        cursor.execute("""
            SELECT MIN(acq_date), MAX(acq_date)
            FROM dbo.FireRecords
        """)
        bounds = cursor.fetchone()

        total_records = get_table_row_count(cursor)
        if total_records is None:
            cursor.execute("SELECT COUNT_BIG(*) FROM dbo.FireRecords")
            count_row = cursor.fetchone()
            total_records = int(count_row[0]) if count_row else 0

        first_date = to_date_value(bounds[0]) if bounds else None
        last_date = to_date_value(bounds[1]) if bounds else None

        result = {
            "status": "success",
            "database": database,
            "total_records": int(total_records),
            "coverage": {
                "first_acquisition_date": (
                    first_date.isoformat() if first_date else None
                ),
                "last_acquisition_date": (
                    last_date.isoformat() if last_date else None
                ),
                "days": (
                    (last_date - first_date).days + 1
                    if first_date and last_date else 0
                )
            },
            "generated_at": datetime.now().isoformat(timespec="seconds"),
            "partial": True
        }

        return store_cached(_QUICK_SUMMARY_CACHE, database, result)

    except Exception as error:
        return {
            "status": "error",
            "database": database,
            "message": str(error)
        }

    finally:
        if connection:
            connection.close()


def format_observation_key(value):
    """Formats a numeric YYYYMMDD * 10000 + HHMM sort key as ISO text."""

    if value is None:
        return None
    number = int(value)
    days, minutes = divmod(number, 10000)
    observation_date = date(1900, 1, 1) + timedelta(days=days)
    return f"{observation_date.isoformat()} {minutes:04d}"


def get_connection(database: str):
    if database not in DATABASES:
        raise ValueError("Invalid database name")

    connection_parts = [
        f"DRIVER={{{SQL_DRIVER}}};",
        f"SERVER={SERVER};",
        f"DATABASE={database};"
    ]

    if SQL_TRUSTED_CONNECTION:
        connection_parts.append("Trusted_Connection=yes;")
    else:
        if not SQL_USER:
            raise RuntimeError(
                "SQL_USER must be set when SQL_TRUSTED_CONNECTION is disabled"
            )
        connection_parts.append(f"UID={SQL_USER};PWD={SQL_PASSWORD};")

    if SQL_TRUST_SERVER_CERTIFICATE:
        connection_parts.append("TrustServerCertificate=yes;")

    connection_string = "".join(connection_parts)

    return pyodbc.connect(connection_string, timeout=SQL_CONNECTION_TIMEOUT)


def json_value(value):
    if isinstance(value, (datetime, date)):
        return value.isoformat()

    if isinstance(value, Decimal):
        return float(value)

    if value is not None and not isinstance(
        value, (str, int, float, bool)
    ):
        return str(value)

    return value


def get_table_columns(cursor):
    cursor.execute("""
        SELECT COLUMN_NAME
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = 'dbo'
          AND TABLE_NAME = 'FireRecords'
        ORDER BY ORDINAL_POSITION
    """)

    return [row[0] for row in cursor.fetchall()]


def get_table_column_types(cursor):
    cursor.execute("""
        SELECT COLUMN_NAME, DATA_TYPE
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = 'dbo'
          AND TABLE_NAME = 'FireRecords'
    """)

    return {
        str(row[0]).lower(): str(row[1]).lower()
        for row in cursor.fetchall()
    }


def size_to_mb(value):
    """Converts a SQL Server size string such as '660904 KB' to MB."""

    match = re.search(
        r"([\d.]+)\s*(KB|MB|GB|TB)",
        str(value or ""),
        re.IGNORECASE
    )

    if not match:
        return None

    amount = float(match.group(1))
    unit = match.group(2).upper()

    factors = {
        "KB": 1 / 1024,
        "MB": 1.0,
        "GB": 1024.0,
        "TB": 1024.0 * 1024.0
    }

    return round(amount * factors[unit], 2)


def get_server_properties(cursor):
    """Returns real SQL Server instance properties."""

    cursor.execute("""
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
    """)

    row = cursor.fetchone()

    if not row:
        return {}

    keys = [
        "server_name",
        "machine_name",
        "instance_name",
        "edition",
        "product_version",
        "product_level",
        "windows_authentication_only",
        "is_clustered",
        "is_hadr_enabled"
    ]

    properties = dict(zip(keys, row))

    for key in (
        "windows_authentication_only",
        "is_clustered",
        "is_hadr_enabled"
    ):
        properties[key] = bool(properties.get(key))

    return properties


def to_date_value(value):
    """Normalizes SQL Server date values returned as date or string."""

    if value is None:
        return None

    if isinstance(value, datetime):
        return value.date()

    if isinstance(value, date):
        return value

    try:
        return date.fromisoformat(str(value)[:10])
    except (TypeError, ValueError):
        return None


def format_acq_time(value):
    """Formats a SQL Server HHMM integer as HH:MM."""

    if value is None:
        return None

    return str(int(value)).zfill(4)[:2] + ":" + \
        str(int(value)).zfill(4)[2:]


def format_observation(value):
    """Formats 'YYYY-MM-DD HHMM' from SQL Server as 'YYYY-MM-DD HH:MM'."""

    if value is None:
        return None

    text = str(value).strip()

    if len(text) == 15 and text[10] == " " and text[11:].isdigit():
        return f"{text[:10]} {text[11:13]}:{text[13:15]}"

    return text


def get_table_row_count(cursor):
    """Reads the stored table row count from SQL Server partition metadata."""

    cursor.execute("""
        SELECT SUM(p.rows)
        FROM sys.partitions p
        JOIN sys.tables t ON t.object_id = p.object_id
        JOIN sys.schemas s ON s.schema_id = t.schema_id
        WHERE s.name = 'dbo'
          AND t.name = 'FireRecords'
          AND p.index_id IN (0, 1)
    """)

    row = cursor.fetchone()
    if row and row[0] is not None:
        return int(row[0])

    return None


def get_storage_info(cursor):
    """Returns real database and FireRecords storage sizes."""

    storage = {}

    cursor.execute("""
        SELECT
            SUM(CASE WHEN type = 0 THEN size ELSE 0 END) * 8.0 / 1024,
            SUM(CASE WHEN type = 1 THEN size ELSE 0 END) * 8.0 / 1024
        FROM sys.database_files
    """)

    row = cursor.fetchone()

    if row:
        storage["data_size_mb"] = (
            round(float(row[0]), 2) if row[0] is not None else None
        )
        storage["log_size_mb"] = (
            round(float(row[1]), 2) if row[1] is not None else None
        )

    try:
        cursor.execute("EXEC sp_spaceused N'dbo.FireRecords';")

        if cursor.description:
            columns = [column[0] for column in cursor.description]
            values = cursor.fetchone()

            if values:
                info = dict(zip(columns, values))

                storage["table_rows"] = int(str(info.get("rows", "0")).strip())
                storage["table_reserved_mb"] = size_to_mb(info.get("reserved"))
                storage["table_data_mb"] = size_to_mb(info.get("data"))
                storage["table_index_mb"] = size_to_mb(info.get("index_size"))
                storage["table_unused_mb"] = size_to_mb(info.get("unused"))

        while cursor.nextset():
            pass

    except Exception:
        # Storage details are supplementary and must not break the page.
        pass

    return storage


def _strip_sql_noise(sql):
    """
    Removes comments and string/bracket contents so the read-only guard
    cannot be bypassed by hiding keywords inside literals or comments.
    """

    output = []
    index = 0
    length = len(sql)

    while index < length:
        character = sql[index]
        next_character = sql[index + 1] if index + 1 < length else ""

        if character == "'":
            index += 1

            while index < length:
                if sql[index] == "'":
                    if index + 1 < length and sql[index + 1] == "'":
                        index += 2
                        continue
                    index += 1
                    break
                index += 1

            output.append(" ")
            continue

        if character == "[":
            index += 1

            while index < length:
                if sql[index] == "]":
                    if index + 1 < length and sql[index + 1] == "]":
                        index += 2
                        continue
                    index += 1
                    break
                index += 1

            output.append(" ")
            continue

        if character == "-" and next_character == "-":
            index += 2

            while index < length and sql[index] not in "\r\n":
                index += 1

            output.append(" ")
            continue

        if character == "/" and next_character == "*":
            index += 2
            depth = 1

            while index < length and depth:
                if sql[index] == "/" and index + 1 < length \
                        and sql[index + 1] == "*":
                    depth += 1
                    index += 2
                elif sql[index] == "*" and index + 1 < length \
                        and sql[index + 1] == "/":
                    depth -= 1
                    index += 2
                else:
                    index += 1

            output.append(" ")
            continue

        output.append(character)
        index += 1

    return "".join(output)


FORBIDDEN_SQL_KEYWORDS = (
    "ALTER", "BACKUP", "BULK", "CHECKPOINT", "CREATE", "DBCC",
    "DECLARE", "DELETE", "DENY", "DROP", "EXEC", "EXECUTE",
    "GRANT", "INSERT", "INTO", "KILL", "MERGE", "OPENQUERY",
    "OPENROWSET", "OPENDATASOURCE", "RECONFIGURE", "RESTORE",
    "REVOKE", "SET", "SHUTDOWN", "TRUNCATE", "UPDATE", "UPDATETEXT",
    "USE", "WAITFOR", "WRITETEXT"
)


def validate_read_only_query(sql):
    """
    Allows a single SELECT/CTE statement and blocks schema or data changes.
    This is a guard for the Query Laboratory, not an execution path.
    """

    if not isinstance(sql, str) or not sql.strip():
        return False, "Query is empty."

    cleaned = _strip_sql_noise(sql)
    statement = cleaned.strip()

    if not statement:
        return False, "Query is empty."

    without_trailing = statement.strip(";").strip()

    if ";" in without_trailing:
        return False, "Only one SQL statement is allowed."

    normalized = re.sub(r"\s+", " ", without_trailing).upper()

    if not (
        normalized.startswith("SELECT")
        or normalized.startswith("WITH")
    ):
        return False, "Only read-only SELECT queries are allowed."

    for keyword in FORBIDDEN_SQL_KEYWORDS:
        if re.search(r"\b" + keyword + r"\b", normalized):
            return False, (
                f"The query contains a blocked command: {keyword}. "
                "Only read-only SELECT queries are permitted."
            )

    if re.search(r"\b(?:sp|xp)_\w+", normalized):
        return False, "System stored procedures are not allowed."

    return True, ""


class QueryRequest(BaseModel):
    database: str = "NASA_FireDB_Advanced"
    query: str
    max_rows: int = Field(default=1000, ge=1, le=5000)


# ---------------------------------------------------------
# HOME
# ---------------------------------------------------------

@app.get("/")
def home():
    return {
        "message": "NASA FireDB API is running",
        "databases": DATABASES
    }


# ---------------------------------------------------------
# HEALTH
# ---------------------------------------------------------

@app.get("/health")
@app.get("/api/health")
def health():
    results = {}

    for database in DATABASES:
        connection = None

        try:
            connection = get_connection(database)
            cursor = connection.cursor()
            cursor.execute("SELECT DB_NAME()")

            results[database] = {
                "status": "connected",
                "database": cursor.fetchone()[0]
            }

        except Exception as error:
            results[database] = {
                "status": "disconnected",
                "message": str(error)
            }

        finally:
            if connection:
                connection.close()

    return results


# ---------------------------------------------------------
# DATABASE OVERVIEW
# ---------------------------------------------------------

@app.get("/api/database-overview")
def database_overview():
    cached = get_cached(_OVERVIEW_CACHE, "overview")
    if cached is not None:
        return cached

    results = {}

    for database in DATABASES:
        connection = None

        try:
            connection = get_connection(database)
            cursor = connection.cursor()
            storage = get_storage_info(cursor)
            total = storage.get("table_rows")

            if total is None:
                cursor.execute("""
                    SELECT COUNT_BIG(*)
                    FROM dbo.FireRecords
                """)
                total = int(cursor.fetchone()[0])

            results[database] = {
                "status": "success",
                "database": database,
                "total_records": int(total),
                **storage
            }

        except Exception as error:
            results[database] = {
                "status": "error",
                "database": database,
                "message": str(error)
            }

        finally:
            if connection:
                connection.close()

    if all(item.get("status") == "success" for item in results.values()):
        return store_cached(_OVERVIEW_CACHE, "overview", results)

    return results


# ---------------------------------------------------------
# DATABASE STATUS
# ---------------------------------------------------------

@app.get("/api/database-status")
def database_status():
    return {
        "project": "NASA_FireDB",
        "databases": DATABASES,
        "connections": health()
    }


# ---------------------------------------------------------
# SATELLITE MONITORING
# ---------------------------------------------------------

@app.get("/api/satellite-monitoring/summary")
def satellite_monitoring_summary(
    database: str = "NASA_FireDB_Advanced"
):
    if database not in DATABASES:
        return {
            "status": "error",
            "message": "Invalid database name"
        }

    return dataset_quick_summary(database)


@app.get("/api/satellite-monitoring")
def satellite_monitoring(
    database: str = "NASA_FireDB_Advanced"
):
    if database not in DATABASES:
        return {
            "status": "error",
            "message": "Invalid database name"
        }

    cached = _SATELLITE_CACHE.get(database)

    if cached and (
        time.monotonic() - cached["stored_at"] < SATELLITE_CACHE_SECONDS
    ):
        result = dict(cached["payload"])
        result["cached"] = True
        return result

    connection = None

    try:
        connection = get_connection(database)
        cursor = connection.cursor()

        satellite_query = """
            SELECT
                COALESCE(satellite, 'Unknown'),
                COALESCE(instrument, 'Unknown'),
                COALESCE(source_dataset, 'Unknown'),
                COUNT_BIG(*),
                MIN(acq_date),
                MAX(acq_date),
                MIN(acq_time),
                MAX(acq_time),
                SUM(frp),
                COUNT(frp),
                SUM(brightness),
                COUNT(brightness),
                SUM(CASE WHEN daynight = 'D' THEN 1 ELSE 0 END),
                SUM(CASE WHEN daynight = 'N' THEN 1 ELSE 0 END),
                MIN(
                    CONVERT(bigint, DATEDIFF(
                        day, '19000101', acq_date
                    )) * 10000 + acq_time
                ),
                MAX(
                    CONVERT(bigint, DATEDIFF(
                        day, '19000101', acq_date
                    )) * 10000 + acq_time
                )
            FROM dbo.FireRecords
            WHERE {where}
            GROUP BY satellite, instrument, source_dataset
        """

        chunked = run_chunked_aggregate_queries(
            database,
            [(satellite_query, "", ())]
        )

        if chunked is not None:
            grouped = chunked[0]
        else:
            cursor.execute("""
                SELECT
                    COALESCE(satellite, 'Unknown'),
                    COALESCE(instrument, 'Unknown'),
                    COALESCE(source_dataset, 'Unknown'),
                    COUNT_BIG(*),
                    MIN(acq_date),
                    MAX(acq_date),
                    MIN(acq_time),
                    MAX(acq_time),
                    SUM(frp),
                    COUNT(frp),
                    SUM(brightness),
                    COUNT(brightness),
                    SUM(CASE WHEN daynight = 'D' THEN 1 ELSE 0 END),
                    SUM(CASE WHEN daynight = 'N' THEN 1 ELSE 0 END),
                    MIN(
                        CONVERT(bigint, DATEDIFF(
                            day, CONVERT(date, '19000101', 112), acq_date
                        )) * 10000 + acq_time
                    ),
                    MAX(
                        CONVERT(bigint, DATEDIFF(
                            day, CONVERT(date, '19000101', 112), acq_date
                        )) * 10000 + acq_time
                    )
                FROM dbo.FireRecords
                GROUP BY satellite, instrument, source_dataset
                ORDER BY COUNT_BIG(*) DESC
            """)
            grouped = cursor.fetchall()

        satellites = {}
        total_records = 0
        overall_first = None
        overall_last = None
        overall_first_obs = None
        overall_last_obs = None
        overall_min_time = None
        overall_max_time = None

        for row in grouped:
            (
                satellite,
                instrument,
                source_dataset,
                detections,
                first_date,
                last_date,
                min_time,
                max_time,
                frp_sum,
                frp_count,
                brightness_sum,
                brightness_count,
                day_detections,
                night_detections,
                first_obs,
                last_obs
            ) = row

            detections = int(detections)
            total_records += detections
            first_date = to_date_value(first_date)
            last_date = to_date_value(last_date)
            first_obs = format_observation_key(first_obs)
            last_obs = format_observation_key(last_obs)

            item = satellites.setdefault(satellite, {
                "name": satellite,
                "instruments": set(),
                "sources": set(),
                "detections": 0,
                "first_date": None,
                "last_date": None,
                "first_obs": None,
                "last_obs": None,
                "min_time": None,
                "max_time": None,
                "frp_sum": 0.0,
                "frp_count": 0,
                "brightness_sum": 0.0,
                "brightness_count": 0,
                "day_detections": 0,
                "night_detections": 0
            })

            item["instruments"].add(instrument)
            item["sources"].add(source_dataset)
            item["detections"] += detections
            item["frp_sum"] += float(frp_sum or 0)
            item["frp_count"] += int(frp_count or 0)
            item["brightness_sum"] += float(brightness_sum or 0)
            item["brightness_count"] += int(brightness_count or 0)
            item["day_detections"] += int(day_detections or 0)
            item["night_detections"] += int(night_detections or 0)

            if first_date is not None:
                if item["first_date"] is None or first_date < item["first_date"]:
                    item["first_date"] = first_date

            if last_date is not None:
                if item["last_date"] is None or last_date > item["last_date"]:
                    item["last_date"] = last_date

            if first_obs is not None:
                if item["first_obs"] is None or first_obs < item["first_obs"]:
                    item["first_obs"] = first_obs

            if last_obs is not None:
                if item["last_obs"] is None or last_obs > item["last_obs"]:
                    item["last_obs"] = last_obs

            if min_time is not None:
                if item["min_time"] is None or min_time < item["min_time"]:
                    item["min_time"] = min_time

            if max_time is not None:
                if item["max_time"] is None or max_time > item["max_time"]:
                    item["max_time"] = max_time

            if first_date is not None:
                if overall_first is None or first_date < overall_first:
                    overall_first = first_date

            if last_date is not None:
                if overall_last is None or last_date > overall_last:
                    overall_last = last_date

            if first_obs is not None:
                if overall_first_obs is None or first_obs < overall_first_obs:
                    overall_first_obs = first_obs

            if last_obs is not None:
                if overall_last_obs is None or last_obs > overall_last_obs:
                    overall_last_obs = last_obs

            if min_time is not None:
                if overall_min_time is None or min_time < overall_min_time:
                    overall_min_time = min_time

            if max_time is not None:
                if overall_max_time is None or max_time > overall_max_time:
                    overall_max_time = max_time

        satellite_rows = []

        for item in satellites.values():
            average_frp = (
                item["frp_sum"] / item["frp_count"]
                if item["frp_count"] else None
            )

            average_brightness = (
                item["brightness_sum"] / item["brightness_count"]
                if item["brightness_count"] else None
            )

            first_observation = format_observation(item["first_obs"])
            last_observation = format_observation(item["last_obs"])

            satellite_rows.append({
                "name": item["name"],
                "instruments": sorted(item["instruments"]),
                "sources": sorted(item["sources"]),
                "detections": item["detections"],
                "percentage": round(
                    item["detections"] / total_records * 100, 2
                ) if total_records else 0,
                "first_acquisition_date": (
                    item["first_date"].isoformat()
                    if item["first_date"] else None
                ),
                "last_acquisition_date": (
                    item["last_date"].isoformat()
                    if item["last_date"] else None
                ),
                "first_observation": first_observation,
                "last_observation": last_observation,
                "first_acquisition_time": (
                    first_observation[11:16]
                    if first_observation and len(first_observation) >= 16
                    else None
                ),
                "last_acquisition_time": (
                    last_observation[11:16]
                    if last_observation and len(last_observation) >= 16
                    else None
                ),
                "latest_observation": last_observation,
                "time_of_day_min": format_acq_time(item["min_time"]),
                "time_of_day_max": format_acq_time(item["max_time"]),
                "average_frp": (
                    round(average_frp, 2)
                    if average_frp is not None else None
                ),
                "average_brightness": (
                    round(average_brightness, 2)
                    if average_brightness is not None else None
                ),
                "day_detections": item["day_detections"],
                "night_detections": item["night_detections"],
                "status": "stored_records"
            })

        satellite_rows.sort(
            key=lambda row: row["detections"],
            reverse=True
        )

        overall_first_observation = format_observation(overall_first_obs)
        overall_last_observation = format_observation(overall_last_obs)

        result = {
            "status": "success",
            "database": database,
            "total_records": total_records,
            "satellite_count": len(satellite_rows),
            "satellites": satellite_rows,
            "coverage": {
                "first_acquisition_date": (
                    overall_first.isoformat() if overall_first else None
                ),
                "last_acquisition_date": (
                    overall_last.isoformat() if overall_last else None
                ),
                "first_observation": overall_first_observation,
                "last_observation": overall_last_observation,
                "first_acquisition_time": (
                    overall_first_observation[11:16]
                    if overall_first_observation
                    and len(overall_first_observation) >= 16
                    else None
                ),
                "last_acquisition_time": (
                    overall_last_observation[11:16]
                    if overall_last_observation
                    and len(overall_last_observation) >= 16
                    else None
                ),
                "time_of_day_min": format_acq_time(overall_min_time),
                "time_of_day_max": format_acq_time(overall_max_time),
                "days": (
                    (overall_last - overall_first).days + 1
                    if overall_first and overall_last else 0
                )
            },
            "monitoring_mode": "Stored NASA FIRMS records",
            "live_feed_configured": False,
            "generated_at": datetime.now().isoformat(timespec="seconds"),
            "cached": False,
            "cache_seconds": SATELLITE_CACHE_SECONDS,
            "note": (
                "Satellite status is derived from records stored in "
                "SQL Server. No live satellite telemetry feed is configured."
            )
        }

        _SATELLITE_CACHE[database] = {
            "stored_at": time.monotonic(),
            "payload": result
        }

        return result

    except Exception as error:
        return {
            "status": "error",
            "database": database,
            "message": str(error)
        }

    finally:
        if connection:
            connection.close()


# ---------------------------------------------------------
# DATABASE MANAGEMENT
# ---------------------------------------------------------

@app.get("/api/database-management")
def database_management(
    database: str = "NASA_FireDB_Advanced"
):
    if database not in DATABASES:
        return {
            "status": "error",
            "message": "Invalid database name"
        }

    cached = get_cached(_MANAGEMENT_CACHE, database)
    if cached is not None:
        return cached

    connection = None

    try:
        connection = get_connection(database)
        cursor = connection.cursor()

        cursor.execute("""
            SELECT DB_NAME(), USER_NAME(), SUSER_SNAME()
        """)

        database_name, database_user, server_login = cursor.fetchone()

        cursor.execute("""
            SELECT COUNT_BIG(*)
            FROM dbo.FireRecords
        """)

        total_records = int(cursor.fetchone()[0])

        cursor.execute("""
            SELECT MIN(acq_date), MAX(acq_date)
            FROM dbo.FireRecords
        """)

        first_date, last_date = cursor.fetchone()
        first_date = to_date_value(first_date)
        last_date = to_date_value(last_date)

        cursor.execute("""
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
        """)

        table_row = cursor.fetchone()

        cursor.execute("""
            SELECT SUM(p.rows)
            FROM sys.partitions p
            JOIN sys.tables t ON t.object_id = p.object_id
            WHERE t.name = 'FireRecords'
              AND p.index_id IN (0, 1)
        """)

        partition_rows = cursor.fetchone()[0]
        partition_rows = (
            int(partition_rows) if partition_rows is not None else 0
        )

        cursor.execute("""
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
        """)

        columns = [
            {
                "ordinal": int(row[0]),
                "name": row[1],
                "type": row[2],
                "max_length": row[3],
                "precision": row[4],
                "scale": row[5],
                "nullable": row[6] == "YES"
            }
            for row in cursor.fetchall()
        ]

        indexes = []

        try:
            cursor.execute("""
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
            """)

            indexes = [
                {
                    "name": row[0],
                    "type": row[1],
                    "unique": bool(row[2]),
                    "primary_key": bool(row[3]),
                    "key_columns": row[4]
                }
                for row in cursor.fetchall()
            ]

        except Exception:
            indexes = []

        server = get_server_properties(cursor)
        storage = get_storage_info(cursor)

        result = {
            "status": "success",
            "database": database_name,
            "server": server,
            "connection": {
                "database_user": database_user,
                "server_login": server_login
            },
            "total_records": total_records,
            "partition_rows": partition_rows,
            "row_count_matches": total_records == partition_rows,
            "coverage": {
                "first_acquisition_date": (
                    first_date.isoformat() if first_date else None
                ),
                "last_acquisition_date": (
                    last_date.isoformat() if last_date else None
                )
            },
            "table": {
                "schema": table_row[0] if table_row else "dbo",
                "name": table_row[1] if table_row else "FireRecords",
                "created": (
                    table_row[2].isoformat() if table_row else None
                ),
                "modified": (
                    table_row[3].isoformat() if table_row else None
                ),
                "column_count": table_row[4] if table_row else len(columns),
                "index_count": table_row[5] if table_row else len(indexes)
            },
            "columns": columns,
            "indexes": indexes,
            "storage": storage,
            "read_only": True,
            "write_operations_available": False
        }

        return store_cached(_MANAGEMENT_CACHE, database, result)

    except Exception as error:
        return {
            "status": "error",
            "database": database,
            "message": str(error)
        }

    finally:
        if connection:
            connection.close()


# ---------------------------------------------------------
# DISTRIBUTED DATABASE
# ---------------------------------------------------------

@app.get("/api/distributed-status")
def distributed_status():
    cached = get_cached(_TOPOLOGY_CACHE, "topology")
    if cached is not None:
        return cached

    connection = None

    try:
        connection = get_connection("NASA_FireDB_Advanced")
        cursor = connection.cursor()

        server = get_server_properties(cursor)

        cursor.execute("""
            SELECT
                name,
                is_published,
                is_subscribed,
                is_merge_published,
                is_distributor
            FROM sys.databases
            WHERE name IN (?, ?)
            ORDER BY name
        """, *DATABASES)

        replication_databases = []

        for row in cursor.fetchall():
            replication_databases.append({
                "database": row[0],
                "published": bool(row[1]),
                "subscribed": bool(row[2]),
                "merge_published": bool(row[3]),
                "distributor": bool(row[4])
            })

        replication_configured = any(
            item["published"]
            or item["subscribed"]
            or item["merge_published"]
            or item["distributor"]
            for item in replication_databases
        )

        cursor.execute("""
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
        """)

        linked_servers = [
            {
                "name": row[0],
                "product": row[1],
                "provider": row[2],
                "data_source": row[3],
                "catalog": row[4],
                "verified": False
            }
            for row in cursor.fetchall()
        ]

        availability_groups = []
        availability_error = ""

        try:
            cursor.execute("""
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
            """)

            availability_groups = [
                {
                    "group": row[0],
                    "replica_server": row[1],
                    "availability_mode": row[2],
                    "failover_mode": row[3],
                    "role": row[4],
                    "health": row[5]
                }
                for row in cursor.fetchall()
            ]

        except Exception as error:
            availability_error = str(error)

        databases = []

        for database in DATABASES:
            item = {
                "database": database,
                "status": "disconnected"
            }

            db_connection = None

            try:
                db_connection = get_connection(database)
                db_cursor = db_connection.cursor()

                db_cursor.execute("""
                    SELECT
                        MIN(acq_date),
                        MAX(acq_date),
                        MIN(FireID),
                        MAX(FireID)
                    FROM dbo.FireRecords
                """)

                (
                    first_date,
                    last_date,
                    min_fire_id,
                    max_fire_id
                ) = db_cursor.fetchone()

                first_date = to_date_value(first_date)
                last_date = to_date_value(last_date)

                storage = get_storage_info(db_cursor)
                total_records = storage.get("table_rows")

                if total_records is None:
                    db_cursor.execute("""
                        SELECT COUNT_BIG(*)
                        FROM dbo.FireRecords
                    """)
                    total_records = int(db_cursor.fetchone()[0])

                item = {
                    "database": database,
                    "status": "connected",
                    "total_records": int(total_records),
                    "first_acquisition_date": (
                        first_date.isoformat() if first_date else None
                    ),
                    "last_acquisition_date": (
                        last_date.isoformat() if last_date else None
                    ),
                    "min_fire_id": (
                        int(min_fire_id) if min_fire_id is not None else None
                    ),
                    "max_fire_id": (
                        int(max_fire_id) if max_fire_id is not None else None
                    ),
                    "data_size_mb": storage.get("data_size_mb"),
                    "table_reserved_mb": storage.get(
                        "table_reserved_mb"
                    )
                }

            except Exception as error:
                item["message"] = str(error)

            finally:
                if db_connection:
                    db_connection.close()

            databases.append(item)

        aligned = (
            len(databases) == 2
            and all(item.get("status") == "connected" for item in databases)
            and databases[0].get("total_records")
                == databases[1].get("total_records")
            and databases[0].get("first_acquisition_date")
                == databases[1].get("first_acquisition_date")
            and databases[0].get("last_acquisition_date")
                == databases[1].get("last_acquisition_date")
            and databases[0].get("min_fire_id")
                == databases[1].get("min_fire_id")
            and databases[0].get("max_fire_id")
                == databases[1].get("max_fire_id")
        )

        result = {
            "status": "success",
            "server": server,
            "node": {
                "name": server.get("server_name"),
                "machine_name": server.get("machine_name"),
                "instance_name": server.get("instance_name"),
                "status": "connected",
                "role": "SQL Server instance",
                "database_count": len(DATABASES)
            },
            "node_count": 1,
            "databases": databases,
            "topology": {
                "multiple_servers_configured": False,
                "linked_server_entries_configured": bool(linked_servers),
                "availability_groups_configured": bool(
                    availability_groups
                ),
                "availability_groups": availability_groups,
                "availability_error": availability_error,
                "hadr_enabled": server.get("is_hadr_enabled", False),
                "clustered": server.get("is_clustered", False),
                "replication_configured": replication_configured,
                "replication_databases": replication_databases,
                "linked_servers": linked_servers
            },
            "copies": {
                "aligned": aligned,
                "method": (
                    "Record counts, FireID range, and acquisition date "
                    "range are compared across both databases."
                )
            },
            "distributed_processing": {
                "available": False,
                "note": (
                    "No availability group, replication, or synchronization "
                    "service is configured. Both NASA databases reside on a "
                    "single SQL Server instance. Linked-server entries are "
                    "configuration metadata and are not contacted here."
                )
            }
        }

        return store_cached(_TOPOLOGY_CACHE, "topology", result)

    except Exception as error:
        return {
            "status": "error",
            "message": str(error)
        }

    finally:
        if connection:
            connection.close()


# ---------------------------------------------------------
# SECURITY & ADMINISTRATION
# ---------------------------------------------------------

@app.get("/api/security-overview")
def security_overview():
    cached = get_cached(_SECURITY_CACHE, "security")
    if cached is not None:
        return cached

    server_connection = None

    try:
        server_connection = get_connection("NASA_FireDB_Advanced")
        cursor = server_connection.cursor()

        server = get_server_properties(cursor)

        cursor.execute("""
            SELECT SUSER_SNAME(), IS_SRVROLEMEMBER('sysadmin')
        """)

        server_login, is_sysadmin = cursor.fetchone()
        is_sysadmin = bool(is_sysadmin)

        cursor.execute("""
            SELECT COUNT(*)
            FROM sys.server_principals
            WHERE type IN ('S', 'U', 'G')
        """)

        login_count = int(cursor.fetchone()[0])

        cursor.execute("""
            SELECT COUNT(*)
            FROM sys.server_principals
            WHERE type = 'R'
        """)

        server_role_count = int(cursor.fetchone()[0])

        cursor.execute("""
            SELECT r.name
            FROM sys.server_role_members m
            JOIN sys.server_principals r
              ON r.principal_id = m.role_principal_id
            WHERE m.member_principal_id = SUSER_ID()
            ORDER BY r.name
        """)

        server_roles = [row[0] for row in cursor.fetchall()]

        sessions = []

        try:
            cursor.execute("""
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
            """)

            sessions = [
                {
                    "session_id": int(row[0]),
                    "login_name": row[1],
                    "host_name": row[2],
                    "program_name": row[3],
                    "status": row[4],
                    "login_time": (
                        row[5].isoformat() if row[5] else None
                    )
                }
                for row in cursor.fetchall()
            ]

        except Exception:
            sessions = []

        database_access = []

        for database in DATABASES:
            connection = None

            try:
                connection = get_connection(database)
                db_cursor = connection.cursor()

                db_cursor.execute("""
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
                """)

                row = db_cursor.fetchone()

                db_cursor.execute("""
                    SELECT
                        HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'SELECT'),
                        HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'INSERT'),
                        HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'UPDATE'),
                        HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'DELETE'),
                        HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'ALTER'),
                        HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'CONTROL')
                """)

                permissions = db_cursor.fetchone()

                db_cursor.execute("""
                    SELECT r.name
                    FROM sys.database_role_members m
                    JOIN sys.database_principals r
                      ON r.principal_id = m.role_principal_id
                    WHERE m.member_principal_id = USER_ID()
                    ORDER BY r.name
                """)

                database_roles = [item[0] for item in db_cursor.fetchall()]

                db_cursor.execute("""
                    SELECT name, type_desc
                    FROM sys.database_principals
                    WHERE type IN ('S', 'U', 'G')
                      AND name NOT IN (
                          'guest', 'INFORMATION_SCHEMA', 'sys'
                      )
                    ORDER BY name
                """)

                database_users = [
                    {
                        "name": item[0],
                        "type": item[1]
                    }
                    for item in db_cursor.fetchall()
                ]

                database_access.append({
                    "database": row[0],
                    "database_user": row[1],
                    "server_login": row[2],
                    "sysadmin": bool(row[3]),
                    "roles": {
                        "db_owner": bool(row[4]),
                        "db_datareader": bool(row[5]),
                        "db_datawriter": bool(row[6]),
                        "db_ddladmin": bool(row[7]),
                        "db_securityadmin": bool(row[8])
                    },
                    "explicit_roles": database_roles,
                    "permissions": {
                        "select": bool(permissions[0]),
                        "insert": bool(permissions[1]),
                        "update": bool(permissions[2]),
                        "delete": bool(permissions[3]),
                        "alter": bool(permissions[4]),
                        "control": bool(permissions[5])
                    },
                    "users": database_users
                })

            except Exception as error:
                database_access.append({
                    "database": database,
                    "status": "error",
                    "message": str(error)
                })

            finally:
                if connection:
                    connection.close()

        checks = [
            {
                "key": "windows_authentication",
                "category": "sql_server",
                "label": "Windows-only authentication",
                "status": (
                    "pass"
                    if server.get("windows_authentication_only")
                    else "warning"
                ),
                "detail": (
                    "SQL Server accepts Windows authentication only."
                    if server.get("windows_authentication_only")
                    else "SQL Server also accepts SQL Server logins."
                )
            },
            {
                "key": "sysadmin",
                "category": "sql_server",
                "label": "Current login has sysadmin privileges",
                "status": "warning" if is_sysadmin else "pass",
                "detail": (
                    "The trusted Windows login is a sysadmin on this instance."
                    if is_sysadmin
                    else "The current login is not a sysadmin."
                )
            },
            {
                "key": "query_laboratory",
                "category": "application",
                "label": "Query Laboratory blocks write statements",
                "status": "pass",
                "detail": (
                    "Application-level guard: only a single SELECT or CTE is "
                    "accepted, write keywords are rejected before execution, "
                    "and the transaction is always rolled back. This is not a "
                    "SQL Server permission restriction."
                )
            },
            {
                "key": "cors",
                "category": "application",
                "label": "CORS allows local browser origins only",
                "status": "pass",
                "detail": (
                    "Application configuration: cross-origin browser reads "
                    "are limited to localhost and 127.0.0.1 origins. CORS is "
                    "a browser policy and does not restrict non-browser "
                    "clients or grant SQL Server permissions."
                )
            },
            {
                "key": "credentials",
                "category": "application",
                "label": "No credentials in API responses",
                "status": "pass",
                "detail": (
                    "Application behavior: connection strings, passwords, and "
                    "access tokens are not included in API responses. Login "
                    "and server names are metadata, not credentials."
                )
            }
        ]

        write_permissions = ("insert", "update", "delete", "alter", "control")
        login_has_write_permissions = any(
            item.get("permissions", {}).get(permission)
            for item in database_access
            for permission in write_permissions
        )

        result = {
            "status": "success",
            "server": server,
            "current_login": server_login,
            "current_database_user": (
                database_access[0].get("database_user")
                if database_access else None
            ),
            "is_sysadmin": is_sysadmin,
            "server_roles": server_roles,
            "server_role_count": server_role_count,
            "login_count": login_count,
            "database_access": database_access,
            "sessions": sessions,
            "session_count": len(sessions),
            "checks": checks,
            "administrative_operations": [],
            "read_only": True,
            "application_read_only": True,
            "login_has_write_permissions": login_has_write_permissions,
            "application_controls_note": (
                "The API exposes no write endpoints and the Query Laboratory "
                "rejects write statements and rolls back its transaction. "
                "Those are application-level restrictions; they do not "
                "reduce the current login's SQL Server permissions."
            ),
            "note": (
                "This page reads SQL Server security metadata only. It does "
                "not change logins, roles, permissions, or server settings. "
                "Application-level read-only behavior does not alter SQL "
                "Server permissions."
            )
        }

        return store_cached(_SECURITY_CACHE, "security", result)

    except Exception as error:
        return {
            "status": "error",
            "message": str(error)
        }

    finally:
        if server_connection:
            server_connection.close()


# ---------------------------------------------------------
# FIRE DETECTIONS
# ---------------------------------------------------------

@app.get("/api/fire-detections")
def fire_detections(
    database: str = "NASA_FireDB_Advanced",
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    start_date: str = "",
    end_date: str = "",
    sample: bool = False
):
    if database not in DATABASES:
        return {
            "status": "error",
            "message": "Invalid database name"
        }

    parsed_start = None
    parsed_end = None

    try:
        if start_date:
            parsed_start = date.fromisoformat(start_date)

        if end_date:
            parsed_end = date.fromisoformat(end_date)
    except ValueError:
        return {
            "status": "error",
            "message": "Dates must use the YYYY-MM-DD format."
        }

    if parsed_start and parsed_end and parsed_start > parsed_end:
        return {
            "status": "error",
            "message": "The start date must be before the end date."
        }

    cache_key = (
        database,
        limit,
        offset,
        parsed_start.isoformat() if parsed_start else "",
        parsed_end.isoformat() if parsed_end else "",
        bool(sample)
    )
    cached = get_cached(_FIRE_DETECTIONS_CACHE, cache_key)
    if cached is not None:
        return cached

    connection = None

    try:
        connection = get_connection(database)
        cursor = connection.cursor()

        where_parts = []
        where_params = []

        if parsed_start:
            where_parts.append("acq_date >= ?")
            where_params.append(parsed_start.isoformat())

        if parsed_end:
            where_parts.append("acq_date <= ?")
            where_params.append(parsed_end.isoformat())

        where_clause = (
            " WHERE " + " AND ".join(where_parts)
            if where_parts else ""
        )
        where_condition = " AND ".join(where_parts)

        sampled = bool(sample and not where_clause)

        # The stored dataset is read-only. Its table row count is available
        # directly from SQL Server partition metadata, so unfiltered pages
        # do not need to rescan millions of rows just to paginate.
        database_total = get_table_row_count(cursor)

        if database_total is None:
            cursor.execute("""
                SELECT COUNT_BIG(*)
                FROM dbo.FireRecords
            """)
            database_total = int(cursor.fetchone()[0])

        if where_clause:
            chunked_counts = run_chunked_aggregate_queries(
                database,
                [(
                    "SELECT COUNT_BIG(*) FROM dbo.FireRecords WHERE {where}",
                    where_condition,
                    tuple(where_params)
                )]
            )

            if chunked_counts is not None:
                total = sum(
                    int(row[0]) for row in chunked_counts[0]
                )
            else:
                cursor.execute(
                    f"""
                    SELECT COUNT_BIG(*)
                    FROM dbo.FireRecords
                    {where_clause}
                    """,
                    *where_params
                )
                total = int(cursor.fetchone()[0])
        else:
            total = database_total

        # The Advanced database stores FireRecords as a clustered
        # columnstore without a FireID order. Sorting millions of rows for
        # every OFFSET/FETCH page takes several seconds. When FireIDs are
        # dense and unfiltered, a direct key range returns the same rows
        # as an ordered OFFSET in milliseconds on both databases.
        dense_fire_ids = False
        first_fire_id = 0

        if not where_clause and database_total > 0:
            cursor.execute("""
                SELECT MIN([FireID]), MAX([FireID])
                FROM dbo.FireRecords
            """)

            min_fire_id, max_fire_id = cursor.fetchone()

            if min_fire_id is not None and max_fire_id is not None:
                first_fire_id = int(min_fire_id)
                dense_fire_ids = (
                    int(max_fire_id) - first_fire_id + 1 == database_total
                )

        if sampled:
            # A systematic sample gives the global map a representative
            # spatial spread. TABLESAMPLE page sampling can return rows
            # from only one page and therefore only one region.
            cursor.execute(
                """
                SELECT TOP (?)
                    *
                FROM dbo.FireRecords
                WHERE FireID % 10000 = 0
                  AND latitude IS NOT NULL
                  AND longitude IS NOT NULL
                """,
                limit
            )
        elif dense_fire_ids:
            page_start = first_fire_id + offset
            page_end = page_start + limit - 1

            cursor.execute(
                """
                SELECT *
                FROM dbo.FireRecords
                WHERE [FireID] BETWEEN ? AND ?
                ORDER BY [FireID]
                """,
                page_start,
                page_end
            )
        elif offset == 0:
            # TOP avoids the full sort that OFFSET/FETCH performs on the
            # columnstore table when the first page is requested.
            cursor.execute(
                f"""
                SELECT TOP (?)
                    *
                FROM dbo.FireRecords
                {where_clause}
                ORDER BY [FireID]
                OPTION (RECOMPILE)
                """,
                limit,
                *where_params
            )
        else:
            cursor.execute(
                f"""
                SELECT *
                FROM dbo.FireRecords
                {where_clause}
                ORDER BY [FireID]
                OFFSET ? ROWS
                FETCH NEXT ? ROWS ONLY
                OPTION (RECOMPILE)
                """,
                *where_params,
                offset,
                limit
            )

        columns = [column[0] for column in cursor.description]

        records = []

        for row in cursor.fetchall():
            records.append({
                column: json_value(value)
                for column, value in zip(columns, row)
            })

        result = {
            "status": "success",
            "database": database,
            "total_records": total,
            "database_records": database_total,
            "limit": limit,
            "offset": offset,
            "start_date": parsed_start.isoformat() if parsed_start else None,
            "end_date": parsed_end.isoformat() if parsed_end else None,
            "sampled": sampled,
            "columns": columns,
            "records": records
        }

        return store_cached(_FIRE_DETECTIONS_CACHE, cache_key, result)

    except Exception as error:
        return {
            "status": "error",
            "message": str(error)
        }

    finally:
        if connection:
            connection.close()


# ---------------------------------------------------------
# ANALYTICS
# ---------------------------------------------------------

@app.get("/api/analytics/summary")
def analytics_summary(
    database: str = "NASA_FireDB_Advanced"
):
    if database not in DATABASES:
        return {
            "status": "error",
            "message": "Invalid database name"
        }

    return dataset_quick_summary(database)


@app.get("/api/analytics")
def get_analytics(
    database: str = "NASA_FireDB_Advanced",
    satellite: str = ""
):
    if database not in DATABASES:
        return {
            "status": "error",
            "message": "Invalid database name"
        }

    selected_satellite = satellite.strip()
    cache_key = (database, selected_satellite)

    cached = get_cached(_ANALYTICS_CACHE, cache_key)
    if cached is not None:
        return cached

    connection = None

    try:
        connection = get_connection(database)
        cursor = connection.cursor()

        columns = get_table_columns(cursor)
        column_types = get_table_column_types(cursor)
        column_lookup = {column.lower(): column for column in columns}

        def find_column(*names):
            for name in names:
                if name.lower() in column_lookup:
                    return column_lookup[name.lower()]
            return None

        frp_col = find_column("frp")
        brightness_col = find_column(
            "brightness", "bright_ti4", "bright_t31"
        )
        satellite_col = find_column("satellite", "instrument")
        date_col = find_column("acq_date", "date", "acquisition_date")

        numeric_types = {
            "float", "real", "int", "bigint", "smallint", "tinyint",
            "decimal", "numeric", "money", "smallmoney"
        }

        def value_expression(column):
            if column_types.get(column.lower(), "") in numeric_types:
                return f"[{column}]"
            return f"TRY_CONVERT(float, [{column}])"

        frp_expr = value_expression(frp_col) if frp_col else None
        brightness_expr = (
            value_expression(brightness_col) if brightness_col else None
        )

        date_type = (
            column_types.get(date_col.lower(), "") if date_col else ""
        )

        if date_col:
            if date_type in (
                "date", "datetime", "datetime2", "smalldatetime"
            ):
                date_expr = f"[{date_col}]"
            else:
                date_expr = f"TRY_CONVERT(date, [{date_col}])"
        else:
            date_expr = None

        def fetch_aggregate(template, condition="", params=()):
            chunked = run_chunked_aggregate_queries(
                database,
                [(template, condition, tuple(params))]
            )
            if chunked is not None:
                return chunked[0]

            cursor.execute(
                template.replace("{where}", condition or "1 = 1"),
                *params
            )
            return cursor.fetchall()

        def empty_accumulator():
            return {
                "count": 0,
                "frp_sum": 0.0,
                "frp_count": 0,
                "brightness_sum": 0.0,
                "brightness_count": 0
            }

        def accumulate_aggregate(acc, row, offset=0):
            acc["count"] += int(row[offset] or 0)
            next_index = offset + 1
            if frp_col:
                acc["frp_sum"] += float(row[next_index] or 0)
                acc["frp_count"] += int(row[next_index + 1] or 0)
                next_index += 2
            if brightness_col:
                acc["brightness_sum"] += float(row[next_index] or 0)
                acc["brightness_count"] += int(row[next_index + 1] or 0)

        def add_sum_fields(row):
            return [
                f"SUM({frp_expr})" if frp_col else None,
                f"COUNT({frp_expr})" if frp_col else None,
                f"SUM({brightness_expr})" if brightness_col else None,
                f"COUNT({brightness_expr})" if brightness_col else None
            ]

        total = 0
        average_frp = None
        average_brightness = None
        monthly_activity = []
        satellite_counts = {}
        overall = empty_accumulator()

        if selected_satellite and satellite_col:
            condition = f"[{satellite_col}] = ?"
            condition_params = [selected_satellite]

            if date_col:
                select_parts = [
                    f"{date_expr} AS date_key",
                    f"GROUPING({date_expr}) AS is_total",
                    "COUNT_BIG(*) AS total_rows"
                ]
                select_parts.extend(
                    part for part in add_sum_fields(None) if part
                )

                rows = fetch_aggregate(
                    "SELECT " + ", ".join(select_parts)
                    + " FROM dbo.FireRecords WHERE {where}"
                    + " GROUP BY GROUPING SETS (("
                    + date_expr + "), ())",
                    condition,
                    condition_params
                )

                daily_counts = {}

                for row in rows:
                    is_total = int(row[1]) == 1
                    if is_total:
                        accumulate_aggregate(overall, row, 2)
                        continue

                    date_key = to_date_value(row[0])
                    if date_key is not None:
                        daily_counts[date_key] = (
                            daily_counts.get(date_key, 0) + int(row[2] or 0)
                        )

                monthly_counts = {}
                for date_key, count in daily_counts.items():
                    month_key = f"{date_key.year:04d}-{date_key.month:02d}"
                    monthly_counts[month_key] = (
                        monthly_counts.get(month_key, 0) + count
                    )

                monthly_activity = [
                    {"month": month, "detections": count}
                    for month, count in sorted(monthly_counts.items())
                ]
                total = overall["count"]
            else:
                select_parts = ["COUNT_BIG(*) AS total_rows"]
                select_parts.extend(
                    part for part in add_sum_fields(None) if part
                )

                rows = fetch_aggregate(
                    "SELECT " + ", ".join(select_parts)
                    + " FROM dbo.FireRecords WHERE {where}",
                    condition,
                    condition_params
                )

                for row in rows:
                    accumulate_aggregate(overall, row)

                total = overall["count"]

        elif satellite_col and date_col:
            select_parts = [
                f"COALESCE([{satellite_col}], 'Unknown') AS sat_key",
                f"{date_expr} AS date_key",
                f"GROUPING(COALESCE([{satellite_col}], 'Unknown')) AS g_sat",
                f"GROUPING({date_expr}) AS g_date",
                "COUNT_BIG(*) AS total_rows"
            ]
            select_parts.extend(
                part for part in add_sum_fields(None) if part
            )

            rows = fetch_aggregate(
                "SELECT " + ", ".join(select_parts)
                + " FROM dbo.FireRecords WHERE {where}"
                + " GROUP BY GROUPING SETS (("
                + f"COALESCE([{satellite_col}], 'Unknown')"
                + "), (" + date_expr + "))"
            )

            daily_counts = {}

            for row in rows:
                g_sat = int(row[2] or 0)
                g_date = int(row[3] or 0)
                count = int(row[4] or 0)

                if g_sat == 0:
                    name = (
                        str(row[0]) if row[0] is not None else "Unknown"
                    )
                    satellite_counts[name] = (
                        satellite_counts.get(name, 0) + count
                    )
                    accumulate_aggregate(overall, row, 4)
                elif g_date == 0:
                    date_key = to_date_value(row[1])
                    if date_key is not None:
                        daily_counts[date_key] = (
                            daily_counts.get(date_key, 0) + count
                        )

            monthly_counts = {}
            for date_key, count in daily_counts.items():
                month_key = f"{date_key.year:04d}-{date_key.month:02d}"
                monthly_counts[month_key] = (
                    monthly_counts.get(month_key, 0) + count
                )

            monthly_activity = [
                {"month": month, "detections": count}
                for month, count in sorted(monthly_counts.items())
            ]
            total = overall["count"]

        elif date_col:
            select_parts = [
                f"{date_expr} AS date_key",
                f"GROUPING({date_expr}) AS is_total",
                "COUNT_BIG(*) AS total_rows"
            ]
            select_parts.extend(
                part for part in add_sum_fields(None) if part
            )

            rows = fetch_aggregate(
                "SELECT " + ", ".join(select_parts)
                + " FROM dbo.FireRecords WHERE {where}"
                + " GROUP BY GROUPING SETS (("
                + date_expr + "), ())"
            )

            daily_counts = {}
            for row in rows:
                if int(row[1]) == 1:
                    accumulate_aggregate(overall, row, 2)
                    continue

                date_key = to_date_value(row[0])
                if date_key is not None:
                    daily_counts[date_key] = (
                        daily_counts.get(date_key, 0) + int(row[2] or 0)
                    )

            monthly_counts = {}
            for date_key, count in daily_counts.items():
                month_key = f"{date_key.year:04d}-{date_key.month:02d}"
                monthly_counts[month_key] = (
                    monthly_counts.get(month_key, 0) + count
                )

            monthly_activity = [
                {"month": month, "detections": count}
                for month, count in sorted(monthly_counts.items())
            ]
            total = overall["count"]

        elif satellite_col:
            select_parts = [
                f"COALESCE([{satellite_col}], 'Unknown') AS sat_key",
                "COUNT_BIG(*) AS total_rows"
            ]
            select_parts.extend(
                part for part in add_sum_fields(None) if part
            )

            rows = fetch_aggregate(
                "SELECT " + ", ".join(select_parts)
                + " FROM dbo.FireRecords WHERE {where}"
                + " GROUP BY COALESCE(["
                + satellite_col + "], 'Unknown')"
            )

            for row in rows:
                name = str(row[0]) if row[0] is not None else "Unknown"
                satellite_counts[name] = (
                    satellite_counts.get(name, 0) + int(row[1] or 0)
                )
                accumulate_aggregate(overall, row, 1)

            total = overall["count"]

        else:
            select_parts = ["COUNT_BIG(*) AS total_rows"]
            select_parts.extend(
                part for part in add_sum_fields(None) if part
            )

            rows = fetch_aggregate(
                "SELECT " + ", ".join(select_parts)
                + " FROM dbo.FireRecords WHERE {where}"
            )

            for row in rows:
                accumulate_aggregate(overall, row)

            total = overall["count"]

        if overall["frp_count"]:
            average_frp = overall["frp_sum"] / overall["frp_count"]
        if overall["brightness_count"]:
            average_brightness = (
                overall["brightness_sum"] / overall["brightness_count"]
            )

        satellite_sources = 0
        satellite_comparison = []
        satellite_options = []
        database_total = None

        if satellite_col:
            group_cache_key = (database, satellite_col.lower())
            group_rows = None

            if not selected_satellite and satellite_counts:
                group_rows = sorted(
                    [
                        [name, int(count)]
                        for name, count in satellite_counts.items()
                    ],
                    key=lambda item: (-item[1], item[0])
                )
                _ANALYTICS_SATELLITE_GROUPS_CACHE.set(
                    group_cache_key, group_rows
                )
            else:
                group_rows = _ANALYTICS_SATELLITE_GROUPS_CACHE.get(
                    group_cache_key
                )

            if group_rows is None:
                rows = fetch_aggregate(
                    f"SELECT [{satellite_col}], COUNT_BIG(*) "
                    "FROM dbo.FireRecords WHERE {where} "
                    f"GROUP BY [{satellite_col}]"
                )

                counts = {}
                for row in rows:
                    name = (
                        str(row[0]) if row[0] is not None else "Unknown"
                    )
                    counts[name] = counts.get(name, 0) + int(row[1] or 0)

                group_rows = sorted(
                    [[name, count] for name, count in counts.items()],
                    key=lambda item: (-item[1], item[0])
                )
                _ANALYTICS_SATELLITE_GROUPS_CACHE.set(
                    group_cache_key, group_rows
                )

            database_total = sum(row[1] for row in group_rows)

            for satellite_name, count in group_rows:
                satellite_options.append(satellite_name)
                satellite_comparison.append({
                    "satellite": satellite_name,
                    "total_detections": count,
                    "percentage": round(
                        (count / database_total * 100), 2
                    ) if database_total else 0
                })

            satellite_sources = len(satellite_comparison)

        if database_total is None:
            database_total = total

        result = {
            "status": "success",
            "database": database,
            "total_detections": total,
            "database_total_detections": database_total,
            "average_frp": average_frp,
            "average_brightness": average_brightness,
            "satellite_sources": satellite_sources,
            "selected_satellite": selected_satellite or None,
            "satellite_options": satellite_options,
            "satellite_comparison": satellite_comparison,
            "monthly_activity": monthly_activity,
            "generated_at": datetime.now().isoformat(timespec="seconds")
        }

        return store_cached(_ANALYTICS_CACHE, cache_key, result)

    except Exception as error:
        return {
            "status": "error",
            "message": str(error)
        }

    finally:
        if connection:
            connection.close()


# ---------------------------------------------------------
# QUERY LABORATORY
# ---------------------------------------------------------

@app.post("/api/query")
def run_query(request: QueryRequest):
    if request.database not in DATABASES:
        return {
            "status": "error",
            "message": "Invalid database name"
        }

    allowed, message = validate_read_only_query(request.query)

    if not allowed:
        return {
            "status": "error",
            "message": message
        }

    connection = None
    start_time = None

    try:
        connection = get_connection(request.database)
        connection.autocommit = False
        connection.timeout = 30

        setup_cursor = connection.cursor()
        setup_cursor.execute(
            "SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED; "
            "SET LOCK_TIMEOUT 15000;"
        )

        while setup_cursor.nextset():
            pass

        cursor = connection.cursor()

        start_time = time.perf_counter()
        cursor.execute(request.query)

        if cursor.description is None:
            raise ValueError("The query did not return a result set.")

        columns = [
            column[0] if column[0] else f"Column {index + 1}"
            for index, column in enumerate(cursor.description)
        ]

        rows = []
        truncated = False

        while True:
            remaining = request.max_rows + 1 - len(rows)

            if remaining <= 0:
                truncated = True
                break

            batch = cursor.fetchmany(min(remaining, 500))

            if not batch:
                break

            rows.extend(batch)

        if len(rows) > request.max_rows:
            truncated = True
            rows = rows[:request.max_rows]

        execution_ms = (time.perf_counter() - start_time) * 1000

        serialized_rows = [
            [json_value(value) for value in row]
            for row in rows
        ]

        # The transaction is always rolled back; SELECT INTO and other
        # write paths are blocked before execution as an extra safeguard.
        connection.rollback()

        return {
            "status": "success",
            "database": request.database,
            "query": request.query,
            "columns": columns,
            "rows": serialized_rows,
            "row_count": len(serialized_rows),
            "execution_ms": round(execution_ms, 2),
            "max_rows": request.max_rows,
            "truncated": truncated
        }

    except Exception as error:
        execution_ms = (
            (time.perf_counter() - start_time) * 1000
            if start_time is not None else None
        )

        if connection:
            try:
                connection.rollback()
            except Exception:
                pass

        return {
            "status": "error",
            "message": str(error),
            "execution_ms": (
                round(execution_ms, 2)
                if execution_ms is not None else None
            )
        }

    finally:
        if connection:
            connection.close()


# ---------------------------------------------------------
# BENCHMARK HELPER
# ---------------------------------------------------------

def parse_statistics_messages(messages):
    """Extracts real CPU time and logical reads from SQL Server messages."""

    text = "\n".join(
        str(message[1]) for message in messages if len(message) > 1
    )

    cpu_values = [
        float(value)
        for value in re.findall(r"CPU time\s*=\s*(\d+(?:\.\d+)?)\s*ms", text)
    ]

    logical_values = [
        int(value)
        for value in re.findall(r"logical reads\s+(\d+)", text)
    ]

    return {
        "cpu_ms": round(cpu_values[-1], 2) if cpu_values else None,
        "logical_reads": sum(logical_values) if logical_values else None
    }


def measure_count_query(database: str):
    """
    Measures the same COUNT_BIG query on both databases.
    Connection setup is excluded from the measured duration.
    """

    connection = None

    try:
        connection = get_connection(database)

        setup_cursor = connection.cursor()
        setup_cursor.execute(
            "SET STATISTICS IO ON; SET STATISTICS TIME ON; SET NOCOUNT ON;"
        )

        while setup_cursor.nextset():
            pass

        cursor = connection.cursor()

        start_time = time.perf_counter()

        cursor.execute("""
            SELECT COUNT_BIG(*)
            FROM dbo.FireRecords;
        """)

        row = cursor.fetchone()

        elapsed_ms = (time.perf_counter() - start_time) * 1000

        messages = []

        while True:
            messages.extend(cursor.messages)

            if not cursor.nextset():
                break

        statistics = parse_statistics_messages(messages)
        total_records = int(row[0])

        return {
            "elapsed_ms": round(elapsed_ms, 2),
            "total_records": total_records,
            "result_rows": 1,
            "cpu_ms": statistics["cpu_ms"],
            "logical_reads": statistics["logical_reads"]
        }

    finally:
        if connection:
            connection.close()


def median_or_none(values):
    if not values:
        return None

    return round(statistics.median(values), 2)


# ---------------------------------------------------------
# PERFORMANCE BENCHMARK
# ---------------------------------------------------------

@app.get("/api/performance-benchmark")
def performance_benchmark(
    runs: int = Query(default=3, ge=1, le=10)
):
    measurements = {
        database: []
        for database in DATABASES
    }

    try:
        # Warm-up: one unrecorded query for each database.
        for database in DATABASES:
            measure_count_query(database)

        # Alternate execution order to reduce order bias.
        for run_number in range(runs):
            if run_number % 2 == 0:
                execution_order = DATABASES
            else:
                execution_order = list(reversed(DATABASES))

            for database in execution_order:
                result = measure_count_query(database)
                measurements[database].append(result)

        results = []

        for database in DATABASES:
            samples = measurements[database]

            elapsed_values = [
                sample["elapsed_ms"] for sample in samples
            ]

            cpu_values = [
                sample["cpu_ms"] for sample in samples
                if sample["cpu_ms"] is not None
            ]

            logical_read_values = [
                sample["logical_reads"] for sample in samples
                if sample["logical_reads"] is not None
            ]

            record_counts = [
                sample["total_records"] for sample in samples
            ]

            results.append({
                "database": database,
                "elapsed_ms": median_or_none(elapsed_values),
                "cpu_ms": median_or_none(cpu_values),
                "logical_reads": median_or_none(logical_read_values),
                "result_rows": 1,
                "total_records": record_counts[-1],
                "runs": len(samples),
                "individual_runs_ms": elapsed_values
            })

        traditional = next(
            item for item in results
            if item["database"] == "NASA_FireDB_Traditional"
        )

        advanced = next(
            item for item in results
            if item["database"] == "NASA_FireDB_Advanced"
        )

        traditional_time = traditional["elapsed_ms"]
        advanced_time = advanced["elapsed_ms"]

        if traditional_time and advanced_time \
                and traditional_time > 0 and advanced_time > 0:
            improvement = (
                (traditional_time - advanced_time)
                / traditional_time
            ) * 100

            speedup = traditional_time / advanced_time
        else:
            improvement = None
            speedup = None

        return {
            "status": "success",
            "query": "SELECT COUNT_BIG(*) FROM dbo.FireRecords",
            "runs_per_database": runs,
            "warmup_runs": 1,
            "measurement": "Median execution time in milliseconds",
            "results": results,
            "comparison": {
                "improvement_percent": (
                    round(improvement, 2)
                    if improvement is not None else None
                ),
                "speedup": (
                    round(speedup, 2)
                    if speedup is not None else None
                )
            }
        }

    except Exception as error:
        return {
            "status": "error",
            "message": str(error)
        }

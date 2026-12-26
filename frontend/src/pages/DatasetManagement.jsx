import { useState } from "react";
import {
  CheckCircle2,
  Database,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Table2
} from "lucide-react";

import DataTable from "../components/DataTable";
import {
  ErrorAlert,
  LoadingChip,
  NoticeBanner,
  Skeleton
} from "../components/Feedback";
import { useApiResource } from "../hooks/useApiResource";
import { getDatabaseManagement } from "../services/api";
import { formatMb, formatNumber } from "../services/format";
import { usePreferences } from "../services/preferences";

const DATABASES = ["NASA_FireDB_Traditional", "NASA_FireDB_Advanced"];

export default function DatasetManagement() {
  const preferences = usePreferences();
  const [database, setDatabase] = useState(preferences.defaultDatabase);

  const resource = useApiResource(
    ({ signal, force }) => getDatabaseManagement({ database, signal, force }),
    [database]
  );

  const data = resource.data;
  const loading = resource.loading;
  const error = resource.error;

  const columnRows = (data?.columns || []).map((column) => ({
    "#": column.ordinal,
    Column: column.name,
    Type: column.type,
    Length: column.max_length ?? "—",
    Precision: column.precision ?? "—",
    Scale: column.scale ?? "—",
    Nullable: column.nullable ? "YES" : "NO"
  }));

  const indexRows = (data?.indexes || []).map((index) => ({
    Index: index.name,
    Type: index.type,
    Unique: index.unique ? "YES" : "NO",
    "Primary key": index.primary_key ? "YES" : "NO",
    "Key / included columns": index.key_columns || "—"
  }));

  const storageRows = data
    ? [
        ["Database data file", data.storage.data_size_mb],
        ["Transaction log", data.storage.log_size_mb],
        ["Table reserved", data.storage.table_reserved_mb],
        ["Table data", data.storage.table_data_mb],
        ["Index size", data.storage.table_index_mb],
        ["Unused space", data.storage.table_unused_mb]
      ]
    : [];

  return (
    <div className="page-stack">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Dataset Management</h2>
            <p>
              Read-only database metadata, storage, table, and record-count
              inspection.
            </p>
          </div>

          <div className="toolbar-end" style={{ marginLeft: 0 }}>
            <label className="sr-only" htmlFor="dataset-database">
              Database
            </label>
            <select
              id="dataset-database"
              className="select"
              value={database}
              onChange={(event) => setDatabase(event.target.value)}
            >
              {DATABASES.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>

            <button
              type="button"
              className="btn btn-primary"
              onClick={resource.reload}
              disabled={loading}
            >
              <RefreshCw
                size={15}
                className={loading ? "spin" : undefined}
                aria-hidden="true"
              />
              {loading ? "Loading..." : "Refresh metadata"}
            </button>
          </div>
        </div>

        <NoticeBanner
          tone="success"
          icon={ShieldCheck}
          title="Protected read-only view"
        >
          This page inspects existing databases and tables. It provides no
          delete, truncate, update, or import controls, and no database schema
          is changed.
        </NoticeBanner>

        {loading && data ? (
          <div style={{ marginTop: 12 }}>
            <LoadingChip label="Refreshing dataset metadata..." />
          </div>
        ) : null}

        {error ? (
          <div style={{ marginTop: 12 }}>
            <ErrorAlert
              title="Unable to load dataset metadata"
              message={error}
              onRetry={resource.reload}
            />
          </div>
        ) : null}

        {loading && !data && !error ? (
          <div aria-label="Loading dataset metadata">
            <div className="stats-grid" style={{ marginTop: 16 }}>
              {[0, 1, 2, 3].map((item) => (
                <div className="stat-card" key={item}>
                  <div className="stat-top">
                    <Skeleton width="56%" height={11} />
                    <Skeleton width={38} height={38} radius={10} />
                  </div>
                  <div style={{ marginTop: 14 }}>
                    <Skeleton width="62%" height={26} radius={7} />
                  </div>
                  <div style={{ marginTop: 14 }}>
                    <Skeleton width="88%" height={11} />
                  </div>
                </div>
              ))}
            </div>

            <div className="two-col">
              {[0, 1].map((item) => (
                <section className="panel" key={item}>
                  <Skeleton width="38%" height={15} />
                  <div style={{ marginTop: 8 }}>
                    <Skeleton width="58%" height={11} />
                  </div>
                  <div className="stack-sm" style={{ marginTop: 18 }}>
                    {[0, 1, 2, 3, 4].map((row) => (
                      <div className="skeleton-list-row" key={row}>
                        <Skeleton width="34%" height={11} />
                        <Skeleton width="22%" height={11} />
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </div>
        ) : null}

        {data && !error ? (
          <>
            <div className="stats-grid" style={{ marginTop: 16 }}>
              <div className="stat-card">
                <div className="stat-top">
                  <p className="stat-title">Stored Records</p>
                  <span className="stat-icon tone-blue" aria-hidden="true">
                    <Database size={19} />
                  </span>
                </div>
                <h2>{formatNumber(data.total_records)}</h2>
                <p className="stat-description">
                  COUNT_BIG(*) from {data.table.schema}.{data.table.name}
                </p>
              </div>

              <div className="stat-card">
                <div className="stat-top">
                  <p className="stat-title">Row Count Check</p>
                  <span
                    className={`stat-icon ${
                      data.row_count_matches ? "tone-green" : "tone-red"
                    }`}
                    aria-hidden="true"
                  >
                    <CheckCircle2 size={19} />
                  </span>
                </div>
                <h2
                  style={{
                    color: data.row_count_matches
                      ? "var(--success)"
                      : "var(--danger)"
                  }}
                >
                  {data.row_count_matches ? "Matched" : "Mismatch"}
                </h2>
                <p className="stat-description">
                  Index metadata: {formatNumber(data.partition_rows)} rows
                </p>
              </div>

              <div className="stat-card">
                <div className="stat-top">
                  <p className="stat-title">FireRecords Size</p>
                  <span className="stat-icon tone-orange" aria-hidden="true">
                    <HardDrive size={19} />
                  </span>
                </div>
                <h2 style={{ fontSize: 22 }}>
                  {formatMb(data.storage.table_reserved_mb)}
                </h2>
                <p className="stat-description">
                  {formatMb(data.storage.table_data_mb)} data ·{" "}
                  {formatMb(data.storage.table_index_mb)} indexes
                </p>
              </div>

              <div className="stat-card">
                <div className="stat-top">
                  <p className="stat-title">Table Objects</p>
                  <span className="stat-icon tone-green" aria-hidden="true">
                    <Table2 size={19} />
                  </span>
                </div>
                <h2>{formatNumber(data.table.column_count)}</h2>
                <p className="stat-description">
                  Columns · {formatNumber(data.table.index_count)} indexes
                </p>
              </div>
            </div>

            <div className="two-col" style={{ marginTop: 16 }}>
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h3>Table Information</h3>
                    <p>Live catalog metadata from SQL Server</p>
                  </div>
                </div>

                <div className="key-values">
                  <div className="key-value">
                    <p className="stat-title">Object</p>
                    <strong>
                      {data.table.schema}.{data.table.name}
                    </strong>
                  </div>
                  <div className="key-value">
                    <p className="stat-title">Database</p>
                    <strong>{data.database}</strong>
                  </div>
                  <div className="key-value">
                    <p className="stat-title">Server Login</p>
                    <strong>{data.connection.server_login}</strong>
                  </div>
                  <div className="key-value">
                    <p className="stat-title">Database User</p>
                    <strong>{data.connection.database_user}</strong>
                  </div>
                  <div className="key-value">
                    <p className="stat-title">Created</p>
                    <strong>{data.table.created || "—"}</strong>
                  </div>
                  <div className="key-value">
                    <p className="stat-title">Last Modified</p>
                    <strong>{data.table.modified || "—"}</strong>
                  </div>
                  <div className="key-value">
                    <p className="stat-title">Acquisition Range</p>
                    <strong>
                      {data.coverage.first_acquisition_date || "—"} →{" "}
                      {data.coverage.last_acquisition_date || "—"}
                    </strong>
                  </div>
                  <div className="key-value">
                    <p className="stat-title">Connection</p>
                    <strong style={{ color: "var(--success)" }}>
                      ● Connected
                    </strong>
                  </div>
                </div>
              </section>

              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h3>Storage Statistics</h3>
                    <p>Database files and FireRecords allocation</p>
                  </div>
                </div>

                <div className="stack-sm">
                  {storageRows.map(([label, value]) => (
                    <div className="list-row" key={label}>
                      <span className="subtle">{label}</span>
                      <strong>{formatMb(value)}</strong>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            <div className="table-section">
              <div className="panel-heading">
                <div>
                  <h3>Columns</h3>
                  <p>
                    {data.columns.length} columns in {data.table.name}
                  </p>
                </div>
              </div>
              <DataTable
                columns={[
                  "#",
                  "Column",
                  "Type",
                  "Length",
                  "Precision",
                  "Scale",
                  "Nullable"
                ]}
                rows={columnRows}
                rowKey={(row) => `${row["#"]}-${row.Column}`}
              />
            </div>

            <div className="table-section">
              <div className="panel-heading">
                <div>
                  <h3>Indexes</h3>
                  <p>Index definitions from SQL Server</p>
                </div>
              </div>
              <DataTable
                columns={[
                  "Index",
                  "Type",
                  "Unique",
                  "Primary key",
                  "Key / included columns"
                ]}
                rows={indexRows}
                rowKey={(row) => row.Index}
              />
            </div>

            <p className="note">
              Database selection, connection status, table information, record
              counts, and storage statistics are read directly from the
              selected SQL Server database. No write operation is exposed.
              {data.cached
                ? ` Cached metadata, up to ${
                    data.cache_ttl_seconds ?? 300
                  }s old.`
                : ""}
            </p>
          </>
        ) : null}
      </section>
    </div>
  );
}

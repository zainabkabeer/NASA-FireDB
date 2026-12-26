import { Database, RefreshCw } from "lucide-react";

import { ErrorAlert, Skeleton } from "../components/Feedback";
import { useApiResource } from "../hooks/useApiResource";
import { getDatabaseOverview } from "../services/api";
import { formatMb, formatNumber } from "../services/format";

const DATABASES = ["NASA_FireDB_Advanced", "NASA_FireDB_Traditional"];

export default function DatabaseOverview() {
  const resource = useApiResource(
    ({ signal, force }) => getDatabaseOverview({ signal, force }),
    []
  );

  const data = resource.data;
  const loading = resource.loading;

  return (
    <div className="page-stack">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Database Overview</h2>
            <p>Stored SQL Server database statistics and file sizes.</p>
          </div>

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
            {loading ? "Loading..." : "Refresh"}
          </button>
        </div>

        {resource.error ? (
          <ErrorAlert
            title="Unable to load database overview"
            message={resource.error}
            onRetry={resource.reload}
          />
        ) : null}

        {loading && !data ? (
          <div
            className="stats-grid is-two-up"
            style={{ marginBottom: 0 }}
          >
            {DATABASES.map((name) => (
              <div className="stat-card" key={name}>
                <Skeleton width="40%" height={12} />
                <div style={{ marginTop: 14 }}>
                  <Skeleton width="65%" height={26} radius={7} />
                </div>
                <div style={{ marginTop: 16 }}>
                  <Skeleton width="90%" height={12} />
                </div>
                <div style={{ marginTop: 8 }}>
                  <Skeleton width="75%" height={12} />
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {data && !resource.error ? (
          <>
            <div className="stats-grid is-two-up" style={{ marginBottom: 0 }}>
              {DATABASES.map((name) => {
                const db = data[name];
                const success = db?.status === "success";

                return (
                  <article className="stat-card" key={name}>
                    <div className="stat-top">
                      <div>
                        <h3 style={{ margin: 0, fontSize: 15 }}>
                          {name.replace("NASA_FireDB_", "")} Database
                        </h3>
                        <p className="subtle" style={{ marginTop: 3 }}>
                          {name}
                        </p>
                      </div>
                      <span
                        className={`stat-icon ${
                          success ? "tone-blue" : "tone-red"
                        }`}
                        aria-hidden="true"
                      >
                        <Database size={19} />
                      </span>
                    </div>

                    <p className="stat-title" style={{ marginTop: 16 }}>
                      Total fire records
                    </p>
                    <h2>
                      {success
                        ? formatNumber(db.total_records)
                        : "Unavailable"}
                    </h2>

                    {success ? (
                      <div
                        className="stack-sm"
                        style={{
                          marginTop: 14,
                          paddingTop: 12,
                          borderTop: "1px solid var(--border)",
                          fontSize: 12,
                          color: "var(--muted)"
                        }}
                      >
                        <div>Database data: {formatMb(db.data_size_mb)}</div>
                        <div>Transaction log: {formatMb(db.log_size_mb)}</div>
                        <div>
                          FireRecords table: {formatMb(db.table_reserved_mb)}
                        </div>
                        <div>
                          Table data: {formatMb(db.table_data_mb)} · indexes:{" "}
                          {formatMb(db.table_index_mb)}
                        </div>
                      </div>
                    ) : null}

                    <p
                      style={{
                        color: success ? "var(--success)" : "var(--danger)",
                        fontSize: 12,
                        margin: "12px 0 0"
                      }}
                    >
                      ●{" "}
                      {success
                        ? "Connected successfully"
                        : db?.message || "Unavailable"}
                    </p>
                  </article>
                );
              })}
            </div>

            {data.cached ? (
              <p className="note">
                Served from a short-lived read-only metadata cache
                {data.cache_ttl_seconds
                  ? ` (up to ${data.cache_ttl_seconds}s)`
                  : ""}
                . Counts reflect stored records, not a live feed.
              </p>
            ) : null}
          </>
        ) : null}
      </section>

      <section className="panel dashboard-note">
        <h3>Traditional vs Advanced Database</h3>
        <p>
          Both databases contain the stored NASA FIRMS fire-observation
          dataset. Their query performance can be compared using the controlled
          Performance Benchmark and Query Laboratory pages.
        </p>
        <p>
          This page only reads catalog and storage metadata; it never changes
          database contents, schemas, indexes, or settings.
        </p>
      </section>
    </div>
  );
}

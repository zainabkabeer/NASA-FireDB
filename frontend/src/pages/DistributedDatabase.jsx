import {
  AlertCircle,
  CheckCircle2,
  Database,
  HardDrive,
  Network,
  RefreshCw,
  Server,
  XCircle
} from "lucide-react";

import {
  ErrorAlert,
  LoadingChip,
  NoticeBanner,
  Skeleton
} from "../components/Feedback";
import { BarSeriesChart } from "../components/LazyCharts";
import { useApiResource } from "../hooks/useApiResource";
import { getDistributedStatus } from "../services/api";
import { formatNumber } from "../services/format";

export default function DistributedDatabase() {
  const resource = useApiResource(
    ({ signal, force }) => getDistributedStatus({ signal, force }),
    []
  );

  const data = resource.data;
  const loading = resource.loading;
  const error = resource.error;

  const storageData = (data?.databases || []).map((item) => ({
    database: item.database.replace("NASA_FireDB_", ""),
    "Data file (MB)": Number(item.data_size_mb ?? 0),
    "FireRecords table (MB)": Number(item.table_reserved_mb ?? 0)
  }));

  const topology = data?.topology;
  const distributed = data?.distributed_processing;

  return (
    <div className="page-stack">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Distributed Database</h2>
            <p>
              Actual SQL Server topology and dataset-copy status for this
              project.
            </p>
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
            {loading ? "Refreshing..." : "Refresh topology"}
          </button>
        </div>

        <NoticeBanner
          tone="info"
          icon={Network}
          title="Configuration read from SQL Server"
        >
          {distributed?.note ||
            "Topology information is read-only; no synchronization operations run from this page."}
        </NoticeBanner>

        {loading && data ? (
          <div style={{ marginTop: 12 }}>
            <LoadingChip label="Refreshing topology metadata..." />
          </div>
        ) : null}

        {error ? (
          <div style={{ marginTop: 12 }}>
            <ErrorAlert
              title="Unable to load distributed status"
              message={error}
              onRetry={resource.reload}
            />
          </div>
        ) : null}

        {loading && !data && !error ? (
          <div aria-label="Loading topology metadata">
            <div className="stats-grid" style={{ marginTop: 16 }}>
              {[0, 1, 2, 3].map((item) => (
                <div className="stat-card" key={item}>
                  <div className="stat-top">
                    <Skeleton width="52%" height={11} />
                    <Skeleton width={38} height={38} radius={10} />
                  </div>
                  <div style={{ marginTop: 14 }}>
                    <Skeleton width="58%" height={26} radius={7} />
                  </div>
                  <div style={{ marginTop: 14 }}>
                    <Skeleton width="86%" height={11} />
                  </div>
                </div>
              ))}
            </div>

            <div className="two-col-even">
              {[0, 1].map((item) => (
                <section className="panel" key={item}>
                  <Skeleton width="42%" height={15} />
                  <div style={{ marginTop: 8 }}>
                    <Skeleton width="64%" height={11} />
                  </div>
                  <div className="stats-grid" style={{ marginTop: 18, marginBottom: 0 }}>
                    {[0, 1, 2, 3].map((cell) => (
                      <div key={cell}>
                        <Skeleton width="72%" height={10} />
                        <div style={{ marginTop: 9 }}>
                          <Skeleton width="88%" height={15} />
                        </div>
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
                  <p className="stat-title">Connected Nodes</p>
                  <span className="stat-icon tone-blue" aria-hidden="true">
                    <Server size={19} />
                  </span>
                </div>
                <h2>{formatNumber(data.node_count)}</h2>
                <p className="stat-description">Single SQL Server instance</p>
              </div>

              <div className="stat-card">
                <div className="stat-top">
                  <p className="stat-title">Project Databases</p>
                  <span className="stat-icon tone-green" aria-hidden="true">
                    <Database size={19} />
                  </span>
                </div>
                <h2>{formatNumber(data.databases.length)}</h2>
                <p className="stat-description">
                  Traditional and Advanced copies
                </p>
              </div>

              <div className="stat-card">
                <div className="stat-top">
                  <p className="stat-title">Copies Aligned</p>
                  <span
                    className={`stat-icon ${
                      data.copies?.aligned ? "tone-green" : "tone-red"
                    }`}
                    aria-hidden="true"
                  >
                    <CheckCircle2 size={19} />
                  </span>
                </div>
                <h2
                  style={{
                    color: data.copies?.aligned
                      ? "var(--success)"
                      : "var(--danger)"
                  }}
                >
                  {data.copies?.aligned ? "Yes" : "No"}
                </h2>
                <p className="stat-description">
                  Counts, FireID range, and date range compared
                </p>
              </div>

              <div className="stat-card">
                <div className="stat-top">
                  <p className="stat-title">HA / Replication</p>
                  <span
                    className={`stat-icon ${
                      topology?.replication_configured ||
                      topology?.availability_groups_configured
                        ? "tone-green"
                        : "tone-orange"
                    }`}
                    aria-hidden="true"
                  >
                    {topology?.replication_configured ||
                    topology?.availability_groups_configured ? (
                      <CheckCircle2 size={19} />
                    ) : (
                      <XCircle size={19} />
                    )}
                  </span>
                </div>
                <h2 style={{ fontSize: 19 }}>
                  {topology?.replication_configured ||
                  topology?.availability_groups_configured
                    ? "Configured"
                    : "Not configured"}
                </h2>
                <p className="stat-description">
                  Availability Groups / replication
                </p>
              </div>
            </div>

            {topology?.availability_error ? (
              <div style={{ marginBottom: 16 }}>
                <NoticeBanner tone="warning" title="Availability metadata note">
                  {topology.availability_error}
                </NoticeBanner>
              </div>
            ) : null}

            <section className="panel" style={{ marginBottom: 16 }}>
              <div className="panel-heading">
                <div>
                  <h3>SQL Server Instance</h3>
                  <p>Real connection and configuration metadata</p>
                </div>
              </div>

              <div className="key-values">
                <div className="key-value">
                  <p className="stat-title">Server</p>
                  <strong>{data.server.server_name}</strong>
                </div>
                <div className="key-value">
                  <p className="stat-title">Machine / Instance</p>
                  <strong>
                    {data.server.machine_name} / {data.server.instance_name}
                  </strong>
                </div>
                <div className="key-value">
                  <p className="stat-title">Edition</p>
                  <strong>{data.server.edition}</strong>
                </div>
                <div className="key-value">
                  <p className="stat-title">Version</p>
                  <strong>
                    {data.server.product_version} ({data.server.product_level})
                  </strong>
                </div>
                <div className="key-value">
                  <p className="stat-title">Node Status</p>
                  <strong
                    style={{
                      color:
                        data.node.status === "connected"
                          ? "var(--success)"
                          : "var(--danger)"
                    }}
                  >
                    ● {data.node.status}
                  </strong>
                </div>
                <div className="key-value">
                  <p className="stat-title">Windows Auth Only</p>
                  <strong>
                    {data.server.windows_authentication_only ? "Yes" : "No"}
                  </strong>
                </div>
              </div>
            </section>

            <div className="two-col-even" style={{ marginBottom: 16 }}>
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h3>Database Copies</h3>
                    <p>Connection status and stored dataset range</p>
                  </div>
                </div>

                <div className="stack-sm">
                  {data.databases.map((item) => (
                    <div
                      key={item.database}
                      style={{
                        padding: 13,
                        borderRadius: 9,
                        background: "var(--surface-muted)",
                        border: "1px solid var(--border)"
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          gap: 10,
                          flexWrap: "wrap"
                        }}
                      >
                        <strong style={{ fontSize: 12 }}>{item.database}</strong>
                        <span
                          style={{
                            color:
                              item.status === "connected"
                                ? "var(--success)"
                                : "var(--danger)",
                            fontSize: 11
                          }}
                        >
                          ● {item.status}
                        </span>
                      </div>

                      {item.status === "connected" ? (
                        <div
                          className="key-values"
                          style={{
                            marginTop: 11,
                            gridTemplateColumns:
                              "repeat(auto-fit, minmax(130px, 1fr))",
                            gap: 10,
                            fontSize: 11,
                            color: "var(--muted)"
                          }}
                        >
                          <div>
                            Records
                            <br />
                            <strong style={{ color: "var(--text)" }}>
                              {formatNumber(item.total_records)}
                            </strong>
                          </div>
                          <div>
                            FireID
                            <br />
                            <strong style={{ color: "var(--text)" }}>
                              {formatNumber(item.min_fire_id)}–
                              {formatNumber(item.max_fire_id)}
                            </strong>
                          </div>
                          <div>
                            Acquisition dates
                            <br />
                            <strong style={{ color: "var(--text)" }}>
                              {item.first_acquisition_date} →{" "}
                              {item.last_acquisition_date}
                            </strong>
                          </div>
                          <div>
                            Data / table size
                            <br />
                            <strong style={{ color: "var(--text)" }}>
                              {formatNumber(item.data_size_mb, 2)} /{" "}
                              {formatNumber(item.table_reserved_mb, 2)} MB
                            </strong>
                          </div>
                        </div>
                      ) : (
                        <p
                          style={{
                            color: "var(--danger)",
                            margin: "9px 0 0",
                            fontSize: 12
                          }}
                        >
                          {item.message || "Database unavailable."}
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                <p className="note">
                  {data.copies?.method}{" "}
                  {data.copies?.aligned
                    ? "The two copies currently match."
                    : "The copies currently differ or one database is unavailable."}
                </p>
              </section>

              <section className="panel chart-card">
                <div className="chart-card-head">
                  <h3>Storage Distribution</h3>
                  <p>Database and FireRecords allocation by copy</p>
                </div>

                <BarSeriesChart
                  data={storageData}
                  categoryKey="database"
                  series={[
                    {
                      key: "Data file (MB)",
                      name: "Data file (MB)",
                      color: "#22b8cf"
                    },
                    {
                      key: "FireRecords table (MB)",
                      name: "FireRecords table (MB)",
                      color: "#f97316"
                    }
                  ]}
                  showLegend
                  height={260}
                  ariaLabel="Storage in megabytes by database copy"
                />

                <p className="note">
                  <HardDrive
                    size={13}
                    aria-hidden="true"
                    style={{ verticalAlign: "-2px", marginRight: 5 }}
                  />
                  Storage values come from real SQL Server file and table
                  statistics.
                </p>
              </section>
            </div>

            <div className="two-col-even">
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h3>Distributed Features</h3>
                    <p>Actual configuration state</p>
                  </div>
                </div>

                <div className="stack-sm">
                  {[
                    [
                      "Availability Groups",
                      topology?.availability_groups_configured
                        ? `${topology.availability_groups.length} group(s)`
                        : "Not configured"
                    ],
                    ["HADR enabled", topology?.hadr_enabled ? "Yes" : "No"],
                    [
                      "Windows failover cluster",
                      topology?.clustered ? "Yes" : "No"
                    ],
                    [
                      "Replication",
                      topology?.replication_configured
                        ? "Configured"
                        : "Not configured"
                    ],
                    ["Synchronization service", "Not configured"]
                  ].map(([label, value]) => (
                    <div className="list-row" key={label}>
                      <span className="subtle">{label}</span>
                      <strong>{value}</strong>
                    </div>
                  ))}
                </div>

                <p className="note">
                  No replication, Availability Group, or synchronization
                  operation is available in this project.
                  {topology?.replication_databases?.length
                    ? ` Replication metadata lists: ${topology.replication_databases
                        .map((item) => {
                          if (typeof item === "string") {
                            return item;
                          }

                          const name = item?.database || "Unknown database";
                          const flags = [
                            `published: ${item?.published ? "yes" : "no"}`,
                            `subscribed: ${item?.subscribed ? "yes" : "no"}`
                          ].join(", ");

                          return `${name} (${flags})`;
                        })
                        .join(", ")}.`
                    : ""}
                </p>
              </section>

              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h3>Linked Server Entries</h3>
                    <p>
                      Configuration metadata only; availability is not tested
                    </p>
                  </div>
                </div>

                {topology?.linked_servers?.length ? (
                  <div className="stack-sm">
                    {topology.linked_servers.map((server) => (
                      <div
                        key={server.name}
                        style={{
                          padding: 12,
                          borderRadius: 9,
                          background: "var(--surface-muted)",
                          border: "1px solid var(--border)"
                        }}
                      >
                        <strong style={{ fontSize: 12 }}>{server.name}</strong>
                        <p className="note" style={{ marginTop: 5 }}>
                          Provider: {server.provider || "—"} · Data source:{" "}
                          {server.data_source || "—"} · Verified: No
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="subtle">
                    No linked servers are configured.
                  </p>
                )}

                <p className="note">
                  A configured linked-server entry is not proof that another
                  server is online. This page does not connect to it or modify
                  its configuration.
                </p>
              </section>
            </div>

            <p className="note">
              This page is read-only. It does not create nodes, replicate data,
              or change database configuration.
              {data.cached
                ? ` Cached topology metadata, up to ${
                    data.cache_ttl_seconds ?? 300
                  }s old.`
                : ""}
            </p>
          </>
        ) : !loading && !error ? (
          <div className="empty-state" style={{ marginTop: 16 }}>
            <AlertCircle size={28} aria-hidden="true" />
            <strong>No topology information loaded</strong>
            <p>Refresh to inspect SQL Server topology metadata.</p>
          </div>
        ) : null}
      </section>
    </div>
  );
}

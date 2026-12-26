import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Database,
  Lock,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Users
} from "lucide-react";

import DataTable from "../components/DataTable";
import {
  ErrorAlert,
  LoadingChip,
  NoticeBanner,
  Skeleton
} from "../components/Feedback";
import { useApiResource } from "../hooks/useApiResource";
import { getSecurityOverview } from "../services/api";
import { formatNumber } from "../services/format";

function yesNo(value) {
  return value ? "YES" : "NO";
}

function checkColor(status) {
  if (status === "pass") return "var(--success)";
  if (status === "warning") return "var(--warning)";
  return "var(--danger)";
}

export default function SecurityAdministration() {
  const resource = useApiResource(
    ({ signal, force }) => getSecurityOverview({ signal, force }),
    []
  );

  const data = resource.data;
  const loading = resource.loading;
  const error = resource.error;

  const accessRows = (data?.database_access || []).map((item) => {
    if (item.status === "error") {
      return {
        Database: item.database,
        User: "Unavailable",
        "Server login": "—",
        Sysadmin: "—",
        db_owner: "—",
        SELECT: "—",
        INSERT: "—",
        UPDATE: "—",
        DELETE: "—",
        ALTER: "—",
        CONTROL: "—"
      };
    }

    return {
      Database: item.database,
      User: item.database_user,
      "Server login": item.server_login,
      Sysadmin: yesNo(item.sysadmin),
      db_owner: yesNo(item.roles?.db_owner),
      SELECT: yesNo(item.permissions?.select),
      INSERT: yesNo(item.permissions?.insert),
      UPDATE: yesNo(item.permissions?.update),
      DELETE: yesNo(item.permissions?.delete),
      ALTER: yesNo(item.permissions?.alter),
      CONTROL: yesNo(item.permissions?.control)
    };
  });

  const sessionRows = (data?.sessions || []).map((session) => ({
    Session: session.session_id,
    Login: session.login_name,
    Host: session.host_name,
    Program: session.program_name,
    Status: session.status,
    "Login time": session.login_time
      ? String(session.login_time).replace("T", " ").slice(0, 19)
      : "—"
  }));

  const checks = data?.checks || [];
  const sqlServerChecks = checks.filter(
    (check) => check.category === "sql_server"
  );
  const applicationChecks = checks.filter(
    (check) => check.category === "application"
  );

  function renderCheck(check) {
    return (
      <div className="check-row" key={check.key}>
        {check.status === "pass" ? (
          <CheckCircle2
            size={16}
            color={checkColor(check.status)}
            aria-hidden="true"
            style={{ flexShrink: 0, marginTop: 1 }}
          />
        ) : (
          <ShieldAlert
            size={16}
            color={checkColor(check.status)}
            aria-hidden="true"
            style={{ flexShrink: 0, marginTop: 1 }}
          />
        )}
        <div>
          <strong>{check.label}</strong>
          <span>{check.detail}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="page-stack">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Security &amp; Administration</h2>
            <p>
              SQL Server identity, role, permission, and session metadata.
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
            {loading ? "Refreshing..." : "Refresh security view"}
          </button>
        </div>

        <NoticeBanner
          tone="success"
          icon={ShieldCheck}
          title="Read-only by application design"
        >
          This page and the API expose no write operations. That restriction is
          enforced by application code, not by restricted SQL Server
          permissions — the current login&apos;s actual SQL Server privileges
          are shown below. Connection strings and passwords are never
          returned.
        </NoticeBanner>

        {loading && data ? (
          <div style={{ marginTop: 12 }}>
            <LoadingChip label="Refreshing security metadata..." />
          </div>
        ) : null}

        {error ? (
          <div style={{ marginTop: 12 }}>
            <ErrorAlert
              title="Unable to load security metadata"
              message={error}
              onRetry={resource.reload}
            />
          </div>
        ) : null}

        {loading && !data && !error ? (
          <div aria-label="Loading security metadata">
            <div className="stats-grid" style={{ marginTop: 16 }}>
              {[0, 1, 2, 3].map((item) => (
                <div className="stat-card" key={item}>
                  <div className="stat-top">
                    <Skeleton width="50%" height={11} />
                    <Skeleton width={38} height={38} radius={10} />
                  </div>
                  <div style={{ marginTop: 14 }}>
                    <Skeleton width="64%" height={24} radius={7} />
                  </div>
                  <div style={{ marginTop: 14 }}>
                    <Skeleton width="84%" height={11} />
                  </div>
                </div>
              ))}
            </div>

            <div className="two-col-even">
              {[0, 1].map((item) => (
                <section className="panel" key={item}>
                  <Skeleton width="44%" height={15} />
                  <div style={{ marginTop: 8 }}>
                    <Skeleton width="62%" height={11} />
                  </div>
                  <div className="stack-sm" style={{ marginTop: 18 }}>
                    {[0, 1, 2, 3].map((row) => (
                      <div className="skeleton-list-row" key={row}>
                        <Skeleton width="34%" height={11} />
                        <Skeleton width="28%" height={11} />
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
                  <p className="stat-title">Current Login</p>
                  <span className="stat-icon tone-blue" aria-hidden="true">
                    <Users size={19} />
                  </span>
                </div>
                <h2 style={{ fontSize: 18 }}>{data.current_login}</h2>
                <p className="stat-description">
                  Database user: {data.current_database_user || "—"}
                </p>
              </div>

              <div className="stat-card">
                <div className="stat-top">
                  <p className="stat-title">Authentication</p>
                  <span className="stat-icon tone-green" aria-hidden="true">
                    <Lock size={19} />
                  </span>
                </div>
                <h2 style={{ fontSize: 20 }}>
                  {data.server?.windows_authentication_only
                    ? "Windows only"
                    : "Mixed mode"}
                </h2>
                <p className="stat-description">{data.server?.edition}</p>
              </div>

              <div className="stat-card">
                <div className="stat-top">
                  <p className="stat-title">Current Privilege</p>
                  <span
                    className={`stat-icon ${
                      data.is_sysadmin ? "tone-orange" : "tone-green"
                    }`}
                    aria-hidden="true"
                  >
                    {data.is_sysadmin ? (
                      <ShieldAlert size={19} />
                    ) : (
                      <ShieldCheck size={19} />
                    )}
                  </span>
                </div>
                <h2
                  style={{
                    fontSize: 20,
                    color: data.is_sysadmin
                      ? "var(--warning)"
                      : "var(--success)"
                  }}
                >
                  {data.is_sysadmin ? "sysadmin" : "Standard"}
                </h2>
                <p className="stat-description">
                  Explicit server role:{" "}
                  {data.server_roles?.join(", ") || "none"}
                </p>
              </div>

              <div className="stat-card">
                <div className="stat-top">
                  <p className="stat-title">Active Sessions</p>
                  <span className="stat-icon tone-purple" aria-hidden="true">
                    <Activity size={19} />
                  </span>
                </div>
                <h2>{formatNumber(data.session_count)}</h2>
                <p className="stat-description">
                  User-process SQL Server sessions
                </p>
              </div>
            </div>

            <div className="two-col-even" style={{ marginBottom: 16 }}>
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h3>SQL Server Instance</h3>
                    <p>Real connection and authentication metadata</p>
                  </div>
                </div>

                <div className="key-values">
                  <div className="key-value">
                    <p className="stat-title">Server</p>
                    <strong>{data.server?.server_name}</strong>
                  </div>
                  <div className="key-value">
                    <p className="stat-title">Version</p>
                    <strong>
                      {data.server?.product_version} (
                      {data.server?.product_level})
                    </strong>
                  </div>
                  <div className="key-value">
                    <p className="stat-title">Logins</p>
                    <strong>{formatNumber(data.login_count)}</strong>
                  </div>
                  <div className="key-value">
                    <p className="stat-title">Server Roles</p>
                    <strong>{formatNumber(data.server_role_count)}</strong>
                  </div>
                  <div className="key-value">
                    <p className="stat-title">HADR</p>
                    <strong>
                      {data.server?.is_hadr_enabled ? "Enabled" : "Disabled"}
                    </strong>
                  </div>
                  <div className="key-value">
                    <p className="stat-title">Cluster</p>
                    <strong>
                      {data.server?.is_clustered ? "Clustered" : "Standalone"}
                    </strong>
                  </div>
                </div>

                <div style={{ marginTop: 14 }}>
                  <p className="stat-title">Explicit Server Roles</p>
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: 7,
                      marginTop: 7
                    }}
                  >
                    {(data.server_roles || []).map((role) => (
                      <span
                        key={role}
                        style={{
                          background: "var(--surface-muted)",
                          border: "1px solid var(--border)",
                          color: "var(--muted)",
                          borderRadius: 5,
                          padding: "5px 8px",
                          fontSize: 11
                        }}
                      >
                        {role}
                      </span>
                    ))}
                    {!data.server_roles?.length ? (
                      <span className="subtle">
                        No explicit server-role membership.
                      </span>
                    ) : null}
                  </div>
                </div>
              </section>

              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h3>Security Posture</h3>
                    <p>
                      SQL Server settings and application controls are shown
                      separately
                    </p>
                  </div>
                </div>

                <p className="stat-title">
                  SQL Server configuration ({sqlServerChecks.length})
                </p>
                <div className="stack-sm" style={{ margin: "7px 0 14px" }}>
                  {sqlServerChecks.map(renderCheck)}
                </div>

                <p className="stat-title">
                  Application controls ({applicationChecks.length})
                </p>
                <div className="stack-sm" style={{ marginTop: 7 }}>
                  {applicationChecks.map(renderCheck)}
                </div>

                <p className="note">
                  Application controls describe how this API behaves. They do
                  not grant or restrict SQL Server permissions; the
                  login&apos;s real permissions are listed under Database
                  access.
                </p>
              </section>
            </div>

            <div className="table-section">
              <div className="panel-heading">
                <div>
                  <h3>Database Access</h3>
                  <p>
                    Actual SQL Server roles and effective permissions for the
                    current login in each project database, independent of the
                    application&apos;s read-only interface
                  </p>
                </div>
              </div>

              <DataTable
                columns={[
                  "Database",
                  "User",
                  "Server login",
                  "Sysadmin",
                  "db_owner",
                  "SELECT",
                  "INSERT",
                  "UPDATE",
                  "DELETE",
                  "ALTER",
                  "CONTROL"
                ]}
                rows={accessRows}
                rowKey={(row) => row.Database}
              />
            </div>

            <div className="two-col-even" style={{ marginTop: 16 }}>
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h3>Database Users</h3>
                    <p>Mapped users returned by SQL Server</p>
                  </div>
                </div>

                <div className="stack-sm">
                  {(data.database_access || []).map((item) => (
                    <div key={item.database}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 7,
                          color: "var(--text)",
                          fontSize: 12,
                          fontWeight: 600
                        }}
                      >
                        <Database
                          size={15}
                          color="var(--accent)"
                          aria-hidden="true"
                        />
                        {item.database}
                      </div>

                      {item.status === "error" ? (
                        <p
                          style={{
                            color: "var(--danger)",
                            fontSize: 12,
                            margin: "6px 0 0"
                          }}
                        >
                          {item.message}
                        </p>
                      ) : (
                        <div
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            gap: 6,
                            marginTop: 7
                          }}
                        >
                          {(item.users || []).map((user) => (
                            <span
                              key={user.name}
                              style={{
                                background: "var(--surface-muted)",
                                border: "1px solid var(--border)",
                                color: "var(--muted)",
                                borderRadius: 5,
                                padding: "5px 8px",
                                fontSize: 11
                              }}
                            >
                              {user.name} · {user.type}
                            </span>
                          ))}

                          {!item.users?.length ? (
                            <span className="subtle">
                              No non-system database users.
                            </span>
                          ) : null}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>

              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h3>Administrative Operations</h3>
                    <p>No write operation is exposed by this interface</p>
                  </div>
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 9,
                    color: "var(--muted)",
                    fontSize: 12
                  }}
                >
                  <Server
                    size={16}
                    color="var(--accent)"
                    aria-hidden="true"
                    style={{ flexShrink: 0, marginTop: 2 }}
                  />
                  <span>
                    Role changes, login creation, permission grants, session
                    termination, and password operations require server-level
                    administration in SQL Server Management Studio. They are
                    intentionally unavailable in this application; SQL Server
                    permissions themselves are not modified.
                  </span>
                </div>

                <p className="note">{data.note}</p>
              </section>
            </div>

            <div className="table-section">
              <div className="panel-heading">
                <div>
                  <h3>Active SQL Server Sessions</h3>
                  <p>User-process sessions visible to the current login</p>
                </div>
              </div>

              <DataTable
                columns={[
                  "Session",
                  "Login",
                  "Host",
                  "Program",
                  "Status",
                  "Login time"
                ]}
                rows={sessionRows}
                rowKey={(row) => row.Session}
                emptyMessage="No user-process sessions are currently visible."
              />
            </div>

            <p className="note">
              Security information is read directly from SQL Server catalog and
              session views. Passwords, connection strings, and secrets are not
              included in this response.
              {data.cached
                ? ` Cached metadata, up to ${
                    data.cache_ttl_seconds ?? 60
                  }s old.`
                : ""}
            </p>
          </>
        ) : !loading && !error ? (
          <div className="empty-state" style={{ marginTop: 16 }}>
            <AlertCircle size={28} aria-hidden="true" />
            <strong>No security metadata loaded</strong>
            <p>Refresh to read SQL Server security metadata.</p>
          </div>
        ) : null}
      </section>
    </div>
  );
}

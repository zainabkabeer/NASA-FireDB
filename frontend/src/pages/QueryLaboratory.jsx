import { useEffect, useRef, useState } from "react";
import {
  Code2,
  Play,
  ShieldCheck,
  X
} from "lucide-react";

import { ErrorAlert, LoadingChip, NoticeBanner } from "../components/Feedback";
import { isAbortError, runQuery } from "../services/api";
import { formatNumber } from "../services/format";

const DATABASES = ["NASA_FireDB_Advanced", "NASA_FireDB_Traditional"];

export default function QueryLaboratory() {
  const [query, setQuery] = useState("SELECT TOP 10 * FROM dbo.FireRecords;");
  const [database, setDatabase] = useState(DATABASES[0]);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [errorTime, setErrorTime] = useState(null);
  const [loading, setLoading] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const controllerRef = useRef(null);

  useEffect(
    () => () => {
      controllerRef.current?.abort();
    },
    []
  );

  function changeDatabase(value) {
    setDatabase(value);
    setResult(null);
    setError("");
    setErrorTime(null);
    setCancelled(false);
  }

  async function executeQuery() {
    if (!query.trim() || loading) {
      return;
    }

    const controller = new AbortController();
    controllerRef.current = controller;

    setLoading(true);
    setResult(null);
    setError("");
    setErrorTime(null);
    setCancelled(false);

    try {
      const data = await runQuery({
        database,
        query,
        maxRows: 1000,
        signal: controller.signal
      });

      setResult(data);
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted) {
        if (controllerRef.current === controller) {
          setCancelled(true);
        }
      } else {
        setError(err.message || "Unable to execute the query.");
        setErrorTime(
          err.executionMs == null ? null : Number(err.executionMs)
        );
      }
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setLoading(false);
      }
    }
  }

  function handleEditorKeyDown(event) {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      executeQuery();
    }
  }

  return (
    <div className="page-stack">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Query Laboratory</h2>
            <p>
              Execute read-only SQL SELECT queries against either database
              through the FastAPI backend.
            </p>
          </div>

          <div className="toolbar-end" style={{ marginLeft: 0 }}>
            <label className="sr-only" htmlFor="query-database">
              Database
            </label>
            <select
              id="query-database"
              className="select"
              value={database}
              onChange={(event) => changeDatabase(event.target.value)}
              disabled={loading}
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
              onClick={executeQuery}
              disabled={loading || !query.trim()}
            >
              {loading ? (
                <span className="spin" aria-hidden="true">
                  <Code2 size={15} />
                </span>
              ) : (
                <Play size={15} aria-hidden="true" />
              )}
              {loading ? "Executing..." : "Execute query"}
            </button>

            {loading ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => controllerRef.current?.abort()}
              >
                <X size={15} aria-hidden="true" />
                Cancel
              </button>
            ) : null}
          </div>
        </div>

        <label className="field" htmlFor="sql-query">
          <span>SQL query</span>
          <textarea
            id="sql-query"
            className="sql-editor"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleEditorKeyDown}
            rows={9}
            spellCheck={false}
            placeholder="SELECT TOP 10 * FROM dbo.FireRecords;"
          />
        </label>

        <div className="toolbar" style={{ marginTop: 10, marginBottom: 0 }}>
          <span className="subtle inline-flex">
            <ShieldCheck
              size={15}
              color="var(--success)"
              aria-hidden="true"
              style={{ verticalAlign: "-3px", marginRight: 5 }}
            />
            Read-only SELECT queries only. Destructive commands and multiple
            statements are blocked by the backend.
          </span>
          <span className="panel-badge" style={{ marginLeft: "auto" }}>
            Ctrl + Enter to run
          </span>
        </div>

        {loading ? (
          <div style={{ marginTop: 12 }}>
            <LoadingChip label="Executing read-only query..." />
          </div>
        ) : null}

        {cancelled ? (
          <div style={{ marginTop: 12 }}>
            <NoticeBanner tone="warning" title="Query cancelled">
              The in-flight request was aborted. No data was changed.
            </NoticeBanner>
          </div>
        ) : null}

        {error ? (
          <div style={{ marginTop: 14 }}>
            <ErrorAlert
              title="Query error"
              message={`${error}${
                errorTime != null
                  ? ` (failed after ${errorTime.toFixed(2)} ms)`
                  : ""
              }`}
            />
          </div>
        ) : null}
      </section>

      {result ? (
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h3>Query Result</h3>
              <p>Completed in {Number(result.execution_ms).toFixed(2)} ms</p>
            </div>
          </div>

          <div className="metric-row" style={{ marginBottom: 16 }}>
            <div className="metric-box">
              <p className="stat-title">Execution time</p>
              <h3>{Number(result.execution_ms).toFixed(2)} ms</h3>
            </div>
            <div className="metric-box">
              <p className="stat-title">Rows returned</p>
              <h3>{formatNumber(result.row_count)}</h3>
            </div>
            <div className="metric-box">
              <p className="stat-title">Database</p>
              <h3 style={{ fontSize: 16 }}>{result.database}</h3>
            </div>
          </div>

          {result.rows?.length > 0 ? (
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    {result.columns.map((column, index) => (
                      <th key={`${column}-${index}`}>{column}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      {row.map((value, columnIndex) => (
                        <td key={columnIndex}>
                          {value === null || value === undefined
                            ? "—"
                            : String(value)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state">
              <strong>No rows returned</strong>
              <p>The query completed successfully but returned no rows.</p>
            </div>
          )}

          <p className="note">
            {result.truncated
              ? `Showing the first ${formatNumber(
                  result.max_rows
                )} rows because the result set was larger.`
              : `All ${formatNumber(result.row_count)} returned rows are displayed.`}
            {result.cached ? " Served from cache." : ""}
          </p>
        </section>
      ) : !loading && !error ? (
        <section className="panel">
          <div className="empty-state" style={{ border: 0 }}>
            <Code2 size={32} color="var(--accent)" aria-hidden="true" />
            <strong>Run a read-only query</strong>
            <p>
              Results show the returned rows, execution time, and row count
              from SQL Server.
            </p>
          </div>
        </section>
      ) : null}
    </div>
  );
}

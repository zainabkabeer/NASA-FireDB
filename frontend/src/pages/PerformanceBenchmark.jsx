import { useEffect, useRef, useState } from "react";
import {
  Clock,
  Database,
  Gauge,
  Play,
  RefreshCw,
  TrendingUp,
  X
} from "lucide-react";

import { ErrorAlert, NoticeBanner } from "../components/Feedback";
import { BarSeriesChart } from "../components/LazyCharts";
import StatCard from "../components/StatCard";
import { getPerformanceBenchmark, isAbortError } from "../services/api";
import { formatNumber } from "../services/format";

const RUN_OPTIONS = [1, 3, 5, 10];

export default function PerformanceBenchmark() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [cancelled, setCancelled] = useState(false);
  const [runs, setRuns] = useState(3);
  const controllerRef = useRef(null);

  useEffect(
    () => () => {
      controllerRef.current?.abort();
    },
    []
  );

  async function runBenchmark() {
    controllerRef.current?.abort();

    const controller = new AbortController();
    controllerRef.current = controller;

    setLoading(true);
    setError("");
    setCancelled(false);

    try {
      const result = await getPerformanceBenchmark({
        runs,
        signal: controller.signal
      });

      if (!Array.isArray(result.results)) {
        throw new Error("The API returned an invalid results format.");
      }

      const traditional = result.results.find(
        (item) => item.database === "NASA_FireDB_Traditional"
      );
      const advanced = result.results.find(
        (item) => item.database === "NASA_FireDB_Advanced"
      );

      if (!traditional || !advanced) {
        throw new Error("Results for both databases were not returned.");
      }

      if (
        traditional.elapsed_ms == null ||
        advanced.elapsed_ms == null
      ) {
        throw new Error("Execution-time measurements are missing.");
      }

      setData(result);
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted) {
        if (controllerRef.current === controller) {
          setCancelled(true);
        }
      } else {
        setError(err.message || "Unable to run benchmark. Check the backend.");
      }
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setLoading(false);
      }
    }
  }

  const traditional = data?.results?.find(
    (item) => item.database === "NASA_FireDB_Traditional"
  );
  const advanced = data?.results?.find(
    (item) => item.database === "NASA_FireDB_Advanced"
  );

  const improvement = data?.comparison?.improvement_percent;
  const speedup = data?.comparison?.speedup;

  const chartData =
    traditional && advanced
      ? [
          {
            metric: "Elapsed time",
            Traditional: Number(traditional.elapsed_ms),
            Advanced: Number(advanced.elapsed_ms)
          }
        ]
      : [];

  return (
    <div className="page-stack">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Performance Benchmark</h2>
            <p>
              Compare the same live SQL Server query on the Traditional and
              Advanced databases.
            </p>
          </div>

          <div className="toolbar-end" style={{ marginLeft: 0 }}>
            <label className="sr-only" htmlFor="benchmark-runs">
              Measured runs per database
            </label>
            <select
              id="benchmark-runs"
              className="select"
              value={runs}
              onChange={(event) => setRuns(Number(event.target.value))}
              disabled={loading}
            >
              {RUN_OPTIONS.map((count) => (
                <option key={count} value={count}>
                  {count} {count === 1 ? "run" : "runs"}
                </option>
              ))}
            </select>

            <button
              type="button"
              className="btn btn-primary"
              onClick={runBenchmark}
              disabled={loading}
            >
              {loading ? (
                <RefreshCw size={15} className="spin" aria-hidden="true" />
              ) : (
                <Play size={15} aria-hidden="true" />
              )}
              {loading ? "Running..." : "Run benchmark"}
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

        <NoticeBanner
          tone="info"
          title="Live read-only measurement"
          icon={Gauge}
        >
          Each benchmark performs one warm-up run per database, then the
          selected number of measured runs of the same query. Results are
          measured live and are never cached, so timings can vary with server
          load. No database, schema, index, or setting is modified.
        </NoticeBanner>

        {error ? (
          <div style={{ marginTop: 14 }}>
            <ErrorAlert
              title="Benchmark failed"
              message={error}
              onRetry={runBenchmark}
            />
          </div>
        ) : null}

        {cancelled ? (
          <div style={{ marginTop: 14 }}>
            <NoticeBanner tone="warning" title="Benchmark cancelled">
              The in-flight request was aborted. Any previous completed result
              remains visible below.
            </NoticeBanner>
          </div>
        ) : null}

        {loading ? (
          <div className="panel" style={{ marginTop: 14, textAlign: "center" }}>
            <RefreshCw
              size={26}
              className="spin"
              color="var(--accent)"
              aria-hidden="true"
            />
            <h3 style={{ marginTop: 10 }}>Benchmark in progress...</h3>
            <p className="subtle" style={{ marginTop: 5 }}>
              Measuring the same query on both databases. You can cancel this
              request; the rest of the dashboard remains usable.
            </p>
          </div>
        ) : null}

        {!data && !loading && !error && !cancelled ? (
          <div className="empty-state" style={{ marginTop: 14 }}>
            <Gauge size={34} color="var(--accent)" aria-hidden="true" />
            <strong>Ready to benchmark</strong>
            <p>
              Select the number of measured runs and choose Run benchmark. One
              warm-up run is performed for each database before measurements
              begin.
            </p>
          </div>
        ) : null}
      </section>

      {data && traditional && advanced ? (
        <>
          <div className="stats-grid" style={{ marginBottom: 0 }}>
            <StatCard
              title="Traditional Execution"
              value={`${formatNumber(traditional.elapsed_ms)} ms`}
              description="Median execution time across measured runs"
              icon={Clock}
              color="orange"
            />
            <StatCard
              title="Advanced Execution"
              value={`${formatNumber(advanced.elapsed_ms)} ms`}
              description="Median execution time across measured runs"
              icon={Database}
              color="blue"
            />
            <StatCard
              title="Performance Improvement"
              value={
                improvement == null
                  ? "N/A"
                  : `${formatNumber(improvement)}%`
              }
              description="Based on median execution time"
              icon={TrendingUp}
              color="green"
            />
            <StatCard
              title="Speedup"
              value={speedup == null ? "N/A" : `${formatNumber(speedup)}x`}
              description="Traditional time ÷ Advanced time"
              icon={Gauge}
              color="purple"
            />
          </div>

          <div className="two-col-even">
            {[traditional, advanced].map((item) => (
              <div className="metric-box" key={item.database}>
                <h3 style={{ marginTop: 0, fontSize: 15 }}>
                  {item.database === "NASA_FireDB_Traditional"
                    ? "Traditional Database"
                    : "Advanced Database"}
                </h3>
                <p className="subtle">Database: {item.database}</p>
                <p className="subtle">
                  Total records: {formatNumber(item.total_records)}
                </p>
                <p className="subtle">
                  CPU time: {formatNumber(item.cpu_ms)} ms
                </p>
                <p className="subtle">
                  Logical reads: {formatNumber(item.logical_reads)}
                </p>
                <p className="subtle">
                  Measured test runs: {formatNumber(item.runs)}
                </p>
              </div>
            ))}
          </div>

          <section className="panel chart-card">
            <div className="chart-card-head">
              <h3>Database Performance Comparison</h3>
              <p>Lower elapsed time indicates faster query execution.</p>
            </div>

            <BarSeriesChart
              data={chartData}
              categoryKey="metric"
              series={[
                {
                  key: "Traditional",
                  name: "Traditional (ms)",
                  color: "#f59e0b"
                },
                {
                  key: "Advanced",
                  name: "Advanced (ms)",
                  color: "#22b8cf"
                }
              ]}
              showLegend
              height={320}
              ariaLabel="Benchmark elapsed time in milliseconds for Traditional and Advanced databases"
            />
          </section>

          <NoticeBanner
            tone="success"
            title="Benchmark completed successfully"
          >
            <span>Query: {data.query}</span>
            <br />
            <span>Measured runs per database: {data.runs_per_database}</span>
            <br />
            <span>Warm-up runs per database: {data.warmup_runs}</span>
            <br />
            <span>Measurement: {data.measurement}</span>
            <br />
            <span>
              CPU time and logical reads are collected from SQL Server
              STATISTICS output for the same measured query and shown as
              medians across runs.
            </span>
          </NoticeBanner>
        </>
      ) : null}
    </div>
  );
}

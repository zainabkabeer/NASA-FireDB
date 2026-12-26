import { useState } from "react";
import {
  Activity,
  Database,
  Flame,
  RefreshCw,
  Satellite,
  Sun
} from "lucide-react";

import DataTable from "../components/DataTable";
import {
  ErrorAlert,
  LoadingChip,
  Skeleton
} from "../components/Feedback";
import { BarSeriesChart, LineTrendChart } from "../components/LazyCharts";
import StatCard from "../components/StatCard";
import { useApiResource } from "../hooks/useApiResource";
import { getAnalytics, getAnalyticsSummary } from "../services/api";
import { formatNumber } from "../services/format";

const DATABASES = ["NASA_FireDB_Advanced", "NASA_FireDB_Traditional"];

export default function AnalyticsReports() {
  const [database, setDatabase] = useState("NASA_FireDB_Advanced");
  const [satellite, setSatellite] = useState("");
  const [satelliteChoices, setSatelliteChoices] = useState({
    database: "NASA_FireDB_Advanced",
    options: []
  });

  const summary = useApiResource(
    ({ signal, force }) => getAnalyticsSummary({ database, signal, force }),
    [database]
  );

  const resource = useApiResource(
    async ({ signal, force }) => {
      const result = await getAnalytics({
        database,
        satellite,
        signal,
        force
      });

      if (result && result.database === database) {
        setSatelliteChoices({
          database,
          options: Array.isArray(result.satellite_options)
            ? result.satellite_options
            : []
        });
      }

      return result;
    },
    [database, satellite]
  );

  const data = resource.data;
  const loading = resource.loading;
  const error = resource.error;
  const summaryData = summary.data;
  const refining = summary.loading || loading;
  const satelliteOptions =
    satelliteChoices.database === database ? satelliteChoices.options : [];

  function changeDatabase(value) {
    setDatabase(value);
    setSatellite("");
  }

  function refreshAll() {
    summary.reload();
    resource.reload();
  }

  const satellites = (data?.satellite_comparison || []).map((item) => ({
    satellite: item.satellite || "Unknown",
    total: Number(item.total_detections ?? 0),
    percentage: Number(item.percentage ?? 0)
  }));

  const monthly = (data?.monthly_activity || []).map((item) => ({
    month: item.month,
    total: Number(item.detections ?? 0)
  }));

  const total = Number(data?.total_detections ?? data?.total_records ?? 0);
  const databaseTotal = Number(
    data?.database_total_detections ?? data?.total_detections ?? 0
  );
  const summaryTotal =
    !satellite && summaryData ? Number(summaryData.total_records) : null;
  const totalPending = loading && !data && summaryTotal == null;

  return (
    <div className="page-stack">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Analytics &amp; Reports</h2>
            <p>
              Detection statistics calculated from stored SQL Server records.
            </p>
          </div>

          <div className="toolbar-end" style={{ marginLeft: 0 }}>
            <label className="sr-only" htmlFor="analytics-database">
              Database
            </label>
            <select
              id="analytics-database"
              className="select"
              value={database}
              onChange={(event) => changeDatabase(event.target.value)}
            >
              {DATABASES.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>

            <label className="sr-only" htmlFor="analytics-satellite">
              Satellite filter
            </label>
            <select
              id="analytics-satellite"
              className="select"
              value={satellite}
              onChange={(event) => setSatellite(event.target.value)}
              disabled={!satelliteOptions.length}
            >
              <option value="">All satellites</option>
              {satelliteOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>

            <button
              type="button"
              className="btn btn-primary"
              onClick={refreshAll}
              disabled={refining}
            >
              <RefreshCw
                size={15}
                className={refining ? "spin" : undefined}
                aria-hidden="true"
              />
              {refining ? "Calculating..." : "Refresh"}
            </button>
          </div>
        </div>

        <div className="context-strip" aria-live="polite">
          <Database size={16} aria-hidden="true" />
          {summaryData ? (
            <span>
              <strong>Dataset snapshot:</strong>{" "}
              {formatNumber(summaryData.total_records)} stored records in{" "}
              {summaryData.database} covering{" "}
              {summaryData.coverage?.first_acquisition_date || "—"} →{" "}
              {summaryData.coverage?.last_acquisition_date || "—"} (
              {formatNumber(summaryData.coverage?.days)} days).
            </span>
          ) : summary.loading ? (
            <Skeleton width="58%" height={13} />
          ) : (
            <span>
              Dataset snapshot unavailable. Detailed analytics can still load
              below.
            </span>
          )}
        </div>

        {loading ? (
          <div style={{ marginTop: 12 }}>
            <LoadingChip
              label={
                data
                  ? "Refreshing analytics..."
                  : "Calculating filtered analytics and monthly activity from SQL Server..."
              }
            />
          </div>
        ) : null}

        {error ? (
          <div style={{ marginTop: 12 }}>
            <ErrorAlert
              title="Analytics request failed"
              message={error}
              onRetry={resource.reload}
            />
          </div>
        ) : null}

        <div className="stats-grid" style={{ marginTop: 16 }}>
          <StatCard
            title="Total Fire Detections"
            value={
              data
                ? formatNumber(total)
                : summaryTotal != null
                  ? formatNumber(summaryTotal)
                  : "—"
            }
            description={
              loading && !data
                ? satellite
                  ? `Calculating matching records for ${satellite}...`
                  : summaryTotal != null
                    ? "Stored dataset total; filtered analytics loading..."
                    : "Calculating matching records..."
                : satellite
                  ? `Matching satellite ${satellite}`
                  : `Across ${formatNumber(databaseTotal)} stored records`
            }
            icon={Flame}
            color="orange"
            loading={totalPending}
          />
          <StatCard
            title="Average FRP"
            value={
              data?.average_frp == null
                ? "—"
                : `${formatNumber(data.average_frp, 2)} MW`
            }
            description={
              loading && !data
                ? "Calculating mean Fire Radiative Power..."
                : "Mean Fire Radiative Power"
            }
            icon={Activity}
            color="blue"
            loading={loading && !data}
          />
          <StatCard
            title="Average Brightness"
            value={formatNumber(data?.average_brightness, 2)}
            description={
              loading && !data
                ? "Calculating average detected brightness..."
                : "Average detected brightness"
            }
            icon={Sun}
            color="green"
            loading={loading && !data}
          />
          <StatCard
            title="Satellite Sources"
            value={formatNumber(data?.satellite_sources)}
            description={
              loading && !data
                ? "Loading stored satellite groups..."
                : "Distinct satellite groups stored"
            }
            icon={Satellite}
            color="purple"
            loading={loading && !data}
          />
        </div>

        {data ? (
          <>
            <div className="two-col-even">
              <section className="panel chart-card">
                <div className="chart-card-head">
                  <h3>Satellite Comparison</h3>
                  <p>Stored fire detections grouped by satellite</p>
                </div>

                {satellites.length > 0 ? (
                  <BarSeriesChart
                    data={satellites}
                    categoryKey="satellite"
                    series={[
                      {
                        key: "total",
                        name: "Detections",
                        color: "#22b8cf"
                      }
                    ]}
                    height={290}
                    ariaLabel="Fire detections grouped by satellite"
                  />
                ) : (
                  <div className="empty-state">
                    No satellite statistics were returned by the API.
                  </div>
                )}
              </section>

              <section className="panel chart-card">
                <div className="chart-card-head">
                  <h3>Monthly Fire Activity</h3>
                  <p>Stored detections grouped by acquisition month</p>
                </div>

                {monthly.length > 0 ? (
                  <LineTrendChart
                    data={monthly}
                    xKey="month"
                    series={[
                      {
                        key: "total",
                        name: "Detections",
                        color: "#f97316"
                      }
                    ]}
                    height={290}
                    ariaLabel="Monthly stored fire detections"
                  />
                ) : (
                  <div className="empty-state">
                    No monthly statistics were returned by the API.
                  </div>
                )}
              </section>
            </div>

            <div className="table-section">
              <div className="panel-heading">
                <div>
                  <h3>Satellite Statistics</h3>
                  <p>Counts for the selected database and filter</p>
                </div>
              </div>
              <DataTable
                columns={["Satellite", "Total detections", "Percentage"]}
                rows={satellites.map((item) => ({
                  Satellite: item.satellite,
                  "Total detections": formatNumber(item.total),
                  Percentage: `${formatNumber(item.percentage, 2)}%`
                }))}
                emptyMessage="No satellite records are available."
                rowKey={(row) => row.Satellite}
              />
            </div>

            <div className="table-section">
              <div className="panel-heading">
                <div>
                  <h3>Monthly Detection Statistics</h3>
                  <p>Monthly totals from stored records</p>
                </div>
              </div>
              <DataTable
                columns={["Month", "Detections"]}
                rows={monthly.map((item) => ({
                  Month: item.month,
                  Detections: formatNumber(item.total)
                }))}
                emptyMessage="No monthly records are available."
                rowKey={(row) => row.Month}
              />
            </div>

            <div className="alert alert-info" style={{ marginTop: 16 }}>
              <Database size={17} className="alert-icon" aria-hidden="true" />
              <span className="alert-message">
                Database {data.database || database} ·{" "}
                {formatNumber(total)} matching records
                {satellite ? ` · satellite ${satellite}` : " · all satellites"}
                {data.generated_at
                  ? ` · generated ${String(data.generated_at).replace("T", " ")}`
                  : ""}
                {data.cached
                  ? ` · cached result (TTL ${
                      data.cache_ttl_seconds ?? 300
                    }s)`
                  : ""}
                . Results describe historical stored records, not a live feed.
              </span>
            </div>
          </>
        ) : loading && !error ? (
          <>
            <div className="two-col-even">
              <section className="panel chart-card">
                <div className="chart-card-head">
                  <h3>Satellite Comparison</h3>
                  <p>Loading stored detections grouped by satellite...</p>
                </div>
                <Skeleton height={290} radius={9} />
              </section>

              <section className="panel chart-card">
                <div className="chart-card-head">
                  <h3>Monthly Fire Activity</h3>
                  <p>Loading monthly acquisition totals...</p>
                </div>
                <Skeleton height={290} radius={9} />
              </section>
            </div>

            <div className="table-section">
              <div className="panel-heading">
                <div>
                  <h3>Satellite Statistics</h3>
                  <p>Loading satellite comparison rows...</p>
                </div>
              </div>
              <DataTable
                columns={["Satellite", "Total detections", "Percentage"]}
                rows={[]}
                loading
                skeletonRows={5}
                emptyMessage="Loading satellite statistics..."
              />
            </div>

            <div className="table-section">
              <div className="panel-heading">
                <div>
                  <h3>Monthly Detection Statistics</h3>
                  <p>Loading monthly totals...</p>
                </div>
              </div>
              <DataTable
                columns={["Month", "Detections"]}
                rows={[]}
                loading
                skeletonRows={4}
                emptyMessage="Loading monthly statistics..."
              />
            </div>
          </>
        ) : !error ? (
          <div className="empty-state" style={{ marginTop: 16 }}>
            <strong>No analytics loaded</strong>
            <p>Choose filters and refresh to load analytics.</p>
          </div>
        ) : null}
      </section>
    </div>
  );
}

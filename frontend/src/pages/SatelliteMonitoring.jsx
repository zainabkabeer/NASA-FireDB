import { useState } from "react";
import {
  Activity,
  CalendarDays,
  Clock,
  RefreshCw,
  Satellite
} from "lucide-react";

import DataTable from "../components/DataTable";
import {
  ErrorAlert,
  LoadingChip,
  NoticeBanner,
  Skeleton
} from "../components/Feedback";
import { BarSeriesChart } from "../components/LazyCharts";
import StatCard from "../components/StatCard";
import { useApiResource } from "../hooks/useApiResource";
import {
  getSatelliteMonitoring,
  getSatelliteSummary
} from "../services/api";
import { formatNumber } from "../services/format";
import { usePreferences } from "../services/preferences";

const DATABASES = ["NASA_FireDB_Traditional", "NASA_FireDB_Advanced"];

const COLUMNS = [
  "Satellite",
  "Instruments",
  "Detections",
  "Share",
  "Coverage",
  "First observation",
  "Avg FRP",
  "Avg brightness",
  "Latest observation",
  "Status"
];

export default function SatelliteMonitoring() {
  const preferences = usePreferences();
  const [database, setDatabase] = useState(preferences.defaultDatabase);
  const [satellite, setSatellite] = useState("");

  const summary = useApiResource(
    ({ signal, force }) =>
      getSatelliteSummary({ database, signal, force }),
    [database]
  );

  const resource = useApiResource(
    ({ signal, force }) =>
      getSatelliteMonitoring({ database, signal, force }),
    [database]
  );

  const summaryData = summary.data;
  const data = resource.data;
  const loading = resource.loading;
  const refreshing = summary.loading || resource.loading;
  const error = resource.error;

  const satellites = data?.satellites || [];
  const filtered = satellite
    ? satellites.filter((item) => item.name === satellite)
    : satellites;

  const chartData = filtered.map((item) => ({
    satellite: item.name,
    Day: Number(item.day_detections ?? 0),
    Night: Number(item.night_detections ?? 0)
  }));

  const rows = filtered.map((item) => ({
    Satellite: item.name,
    Instruments: item.instruments?.join(", ") || "—",
    Detections: formatNumber(item.detections),
    Share: `${formatNumber(item.percentage, 2)}%`,
    Coverage: item.first_acquisition_date
      ? `${item.first_acquisition_date} → ${item.last_acquisition_date}`
      : "—",
    "First observation": item.first_observation || "—",
    "Avg FRP": formatNumber(item.average_frp, 2),
    "Avg brightness": formatNumber(item.average_brightness, 2),
    "Latest observation": item.latest_observation || "—",
    Status: "Stored records"
  }));

  function changeDatabase(value) {
    setDatabase(value);
    setSatellite("");
  }

  function refreshAll() {
    summary.reload();
    resource.reload();
  }

  const coverage = summaryData?.coverage || data?.coverage;
  const coverageStart = coverage?.first_acquisition_date || "—";
  const coverageEnd = coverage?.last_acquisition_date || "—";
  const totalRecords = summaryData?.total_records ?? data?.total_records;

  return (
    <div className="page-stack">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Satellite Monitoring</h2>
            <p>
              Satellite sources, stored observation counts, and acquisition
              coverage from the selected database.
            </p>
          </div>

          <div className="toolbar-end" style={{ marginLeft: 0 }}>
            <label className="sr-only" htmlFor="satellite-database">
              Database
            </label>
            <select
              id="satellite-database"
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

            <label className="sr-only" htmlFor="satellite-filter">
              Satellite filter
            </label>
            <select
              id="satellite-filter"
              className="select"
              value={satellite}
              onChange={(event) => setSatellite(event.target.value)}
              disabled={!satellites.length}
            >
              <option value="">All satellites</option>
              {satellites.map((item) => (
                <option key={item.name} value={item.name}>
                  {item.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              className="btn btn-primary"
              onClick={refreshAll}
              disabled={refreshing}
            >
              <RefreshCw
                size={15}
                className={refreshing ? "spin" : undefined}
                aria-hidden="true"
              />
              {refreshing ? "Loading..." : "Refresh"}
            </button>
          </div>
        </div>

        <NoticeBanner
          tone="info"
          icon={Activity}
          title="Monitoring mode: stored dataset"
        >
          {data?.note ||
            "No live satellite telemetry feed is configured. Status reflects historical records stored in SQL Server."}
        </NoticeBanner>

        {resource.loading ? (
          <div style={{ marginTop: 12 }}>
            <LoadingChip
              label={
                data
                  ? "Refreshing satellite statistics..."
                  : summaryData
                    ? "Loading satellite groups, chart, and table. Dataset totals and coverage are available now."
                    : "Loading satellite totals and per-satellite statistics..."
              }
            />
          </div>
        ) : null}

        {summary.error ? (
          <div style={{ marginTop: 12 }}>
            <ErrorAlert
              title="Unable to load dataset summary"
              message={summary.error}
              onRetry={summary.reload}
              compact
            />
          </div>
        ) : null}

        {error ? (
          <div style={{ marginTop: 12 }}>
            <ErrorAlert
              title="Unable to load satellite monitoring"
              message={error}
              onRetry={resource.reload}
            />
          </div>
        ) : null}

        <div className="stats-grid" style={{ marginTop: 16 }}>
          <StatCard
            title="Stored Records"
            value={formatNumber(totalRecords)}
            description={`Record count in ${database}`}
            icon={Satellite}
            color="blue"
            loading={summary.loading && !summaryData}
          />
          <StatCard
            title="Satellites"
            value={formatNumber(data?.satellite_count)}
            description={
              data
                ? "Distinct satellite sources with stored data"
                : "Loading satellite groups..."
            }
            icon={Satellite}
            color="green"
            loading={loading && !data}
          />
          <StatCard
            title="Coverage"
            value={coverageStart}
            description={
              summaryData
                ? `to ${coverageEnd} · ${formatNumber(coverage?.days)} days`
                : "Loading acquisition coverage..."
            }
            icon={CalendarDays}
            color="purple"
            loading={summary.loading && !summaryData}
          />
          <StatCard
            title="Latest Observation"
            value={coverageEnd}
            description={
              data?.coverage?.last_observation
                ? `Latest stored record ${data.coverage.last_observation} · live feed not configured`
                : summaryData
                  ? "Latest stored acquisition date; live feed not configured"
                  : "Loading latest observation timestamp..."
            }
            icon={Clock}
            color="orange"
            loading={summary.loading && !summaryData}
          />
        </div>

        {data ? (
          <>
            <div className="two-col">
              <section className="panel chart-card">
                <div className="chart-card-head">
                  <h3>Day and Night Detections</h3>
                  <p>Stored detections split by day/night flag</p>
                </div>

                {chartData.length > 0 ? (
                  <BarSeriesChart
                    data={chartData}
                    categoryKey="satellite"
                    series={[
                      { key: "Day", name: "Day", color: "#f97316" },
                      { key: "Night", name: "Night", color: "#22b8cf" }
                    ]}
                    stacked
                    showLegend
                    height={280}
                    ariaLabel="Day and night stored detections by satellite"
                  />
                ) : (
                  <div className="empty-state">
                    No satellite records match the current filter.
                  </div>
                )}
              </section>

              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h3>Satellite Status</h3>
                    <p>Derived from the latest stored records</p>
                  </div>
                </div>

                <div className="stack-sm">
                  {filtered.map((item) => (
                    <div className="list-row" key={item.name}>
                      <div>
                        <strong>{item.name}</strong>
                        <p>
                          {item.instruments?.join(", ") ||
                            "Unknown instrument"}
                        </p>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div
                          style={{ color: "var(--success)", fontSize: 11 }}
                        >
                          ● Stored records
                        </div>
                        <p>{item.latest_observation || "No observations"}</p>
                      </div>
                    </div>
                  ))}

                  {!filtered.length ? (
                    <p className="subtle">
                      No satellite records match the current filter.
                    </p>
                  ) : null}
                </div>
              </section>
            </div>

            <div className="table-section">
              <div className="panel-heading">
                <div>
                  <h3>Satellite Statistics</h3>
                  <p>
                    {formatNumber(filtered.length)} of{" "}
                    {formatNumber(satellites.length)} satellite sources shown
                  </p>
                </div>
              </div>

              <DataTable
                columns={COLUMNS}
                rows={rows}
                emptyMessage="No satellite records match the current filter."
                rowKey={(row) => row.Satellite}
              />
            </div>

            <p className="note">
              Satellite status reflects records stored in SQL Server. The
              project does not receive live satellite telemetry.
              {data.generated_at
                ? ` Statistics generated ${String(data.generated_at).replace(
                    "T",
                    " "
                  )}`
                : ""}
              {data.cached
                ? ` (cached result, up to ${Math.round(
                    (data.cache_seconds || data.cache_ttl_seconds || 300) / 60
                  )} minutes old).`
                : "."}
            </p>
          </>
        ) : loading ? (
          <>
            <div className="two-col">
              <section
                className="panel chart-card"
                aria-label="Loading day and night detections"
              >
                <div className="chart-card-head">
                  <h3>Day and Night Detections</h3>
                  <p>Loading stored detections split by day/night flag...</p>
                </div>
                <Skeleton height={280} radius={9} />
              </section>

              <section className="panel" aria-label="Loading satellite status">
                <div className="panel-heading">
                  <div>
                    <h3>Satellite Status</h3>
                    <p>Loading per-satellite coverage summaries...</p>
                  </div>
                </div>
                <div className="stack-sm">
                  {[0, 1, 2, 3].map((item) => (
                    <div className="skeleton-list-row" key={item}>
                      <div>
                        <Skeleton width={92} height={13} />
                        <div style={{ marginTop: 7 }}>
                          <Skeleton width={130} height={11} />
                        </div>
                      </div>
                      <div>
                        <Skeleton width={98} height={11} />
                        <div style={{ marginTop: 7 }}>
                          <Skeleton width={120} height={11} />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            <div className="table-section">
              <div className="panel-heading">
                <div>
                  <h3>Satellite Statistics</h3>
                  <p>Loading satellite rows from SQL Server...</p>
                </div>
              </div>
              <DataTable
                columns={COLUMNS}
                rows={[]}
                loading
                skeletonRows={5}
                emptyMessage="Loading satellite statistics..."
              />
            </div>
          </>
        ) : (
          <div className="empty-state" style={{ marginTop: 16 }}>
            <strong>No satellite information loaded</strong>
            <p>Select a database and refresh to load satellite records.</p>
          </div>
        )}
      </section>
    </div>
  );
}

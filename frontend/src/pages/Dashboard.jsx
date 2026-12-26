import { Database, Flame, Globe2, RefreshCw, Satellite } from "lucide-react";

import { ErrorAlert, Skeleton } from "../components/Feedback";
import StatCard from "../components/StatCard";
import { AreaTrendChart, BarSeriesChart } from "../components/LazyCharts";
import { useApiResource } from "../hooks/useApiResource";
import { getAnalytics, getDatabaseOverview } from "../services/api";
import { formatNumber } from "../services/format";
import { usePreferences } from "../services/preferences";

export default function Dashboard() {
  const preferences = usePreferences();
  const refreshMs = preferences.refreshInterval * 1000;

  const overview = useApiResource(
    ({ signal, force }) => getDatabaseOverview({ signal, force }),
    [],
    { refreshMs }
  );

  const analytics = useApiResource(
    ({ signal, force }) =>
      getAnalytics({
        database: "NASA_FireDB_Advanced",
        signal,
        force
      }),
    [],
    { refreshMs }
  );

  const advanced = overview.data?.NASA_FireDB_Advanced;
  const traditional = overview.data?.NASA_FireDB_Traditional;
  const analyticsData = analytics.data;

  const advancedTotal =
    advanced?.status === "success" ? Number(advanced.total_records) : null;
  const traditionalTotal =
    traditional?.status === "success" ? Number(traditional.total_records) : null;

  const monthlyFireData = (analyticsData?.monthly_activity || []).map(
    (item) => ({
      month: item.month,
      detections: Number(item.detections ?? 0)
    })
  );

  const satelliteData = (analyticsData?.satellite_comparison || []).map(
    (item) => ({
      satellite: item.satellite || "Unknown",
      detections: Number(item.total_detections ?? 0)
    })
  );

  const refreshing = overview.loading || analytics.loading;
  const hasData = Boolean(overview.data || analytics.data);

  return (
    <div className="page-stack">
      <div className="welcome-section">
        <div>
          <h2>Welcome to NASA-FireDB</h2>
          <p>
            Historical wildfire observations and database analytics from
            SQL Server.
          </p>
        </div>

        <div className="toolbar-end">
          {refreshing && hasData ? (
            <span className="loading-chip" role="status">
              <RefreshCw size={13} className="spin" aria-hidden="true" />
              Refreshing
            </span>
          ) : null}
          <span className="demo-label">STORED DATASET · READ-ONLY</span>
        </div>
      </div>

      {overview.error ? (
        <ErrorAlert
          title="Database overview unavailable"
          message={overview.error}
          onRetry={overview.reload}
        />
      ) : null}

      <div className="stats-grid">
        <StatCard
          title="Total Detections"
          value={formatNumber(advancedTotal)}
          description="Advanced database record count"
          icon={Flame}
          color="orange"
          loading={overview.loading && !overview.data}
        />

        <StatCard
          title="Traditional Records"
          value={formatNumber(traditionalTotal)}
          description="Traditional database record count"
          icon={Database}
          color="blue"
          loading={overview.loading && !overview.data}
        />

        <StatCard
          title="Satellite Sources"
          value={formatNumber(analyticsData?.satellite_sources)}
          description="Distinct satellite sources in the dataset"
          icon={Satellite}
          color="green"
          loading={analytics.loading && !analytics.data}
        />

        <StatCard
          title="Average FRP"
          value={
            analyticsData
              ? `${formatNumber(analyticsData.average_frp, 2)} MW`
              : "—"
          }
          description="Mean Fire Radiative Power (Advanced)"
          icon={Globe2}
          color="purple"
          loading={analytics.loading && !analytics.data}
        />
      </div>

      {analytics.error ? (
        <ErrorAlert
          title="Analytics unavailable"
          message={analytics.error}
          onRetry={analytics.reload}
        />
      ) : null}

      <div className="charts-grid">
        <section className="panel chart-card" aria-label="Monthly fire activity">
          <div className="chart-card-head">
            <h3>Fire Activity Overview</h3>
            <p>Monthly stored detections · NASA_FireDB_Advanced</p>
          </div>

          {analytics.loading && !analytics.data ? (
            <Skeleton height={270} radius={9} />
          ) : monthlyFireData.length > 0 ? (
            <AreaTrendChart
              data={monthlyFireData}
              xKey="month"
              series={[
                {
                  key: "detections",
                  name: "Fire detections",
                  color: "#f97316"
                }
              ]}
              height={270}
              ariaLabel="Monthly fire detections in the Advanced database"
            />
          ) : (
            <div className="empty-state">
              <strong>No monthly activity returned</strong>
              <p>The analytics response did not include monthly groups.</p>
            </div>
          )}
        </section>

        <section className="panel chart-card" aria-label="Satellite comparison">
          <div className="chart-card-head">
            <h3>Satellite Comparison</h3>
            <p>Stored detection counts by satellite</p>
          </div>

          {analytics.loading && !analytics.data ? (
            <Skeleton height={270} radius={9} />
          ) : satelliteData.length > 0 ? (
            <BarSeriesChart
              data={satelliteData}
              categoryKey="satellite"
              series={[
                {
                  key: "detections",
                  name: "Detections",
                  color: "#22b8cf"
                }
              ]}
              horizontal
              categoryWidth={68}
              height={270}
              ariaLabel="Detection counts by satellite"
            />
          ) : (
            <div className="empty-state">
              <strong>No satellite groups returned</strong>
              <p>The analytics response did not include satellite counts.</p>
            </div>
          )}
        </section>
      </div>

      <section className="panel dashboard-note">
        <h3>NASA FIRMS Fire Observation Database</h3>
        <p>
          This project stores NASA satellite active-fire observations in two
          read-only SQL Server copies: NASA_FireDB_Traditional and
          NASA_FireDB_Advanced.
        </p>
        <p>
          Use Global Fire Map for a bounded sample of mapped locations, Fire
          Detections to page through stored records, and Performance Benchmark
          to compare the same query on both database designs.
        </p>
        <p className="subtle">
          Counts come from the stored dataset; no live telemetry feed is
          configured.
          {preferences.refreshInterval > 0
            ? ` Dashboard refreshes every ${preferences.refreshInterval} seconds.`
            : " Dashboard refresh is manual."}
        </p>
      </section>
    </div>
  );
}

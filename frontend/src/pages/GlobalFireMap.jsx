import { lazy, Suspense, useMemo, useState } from "react";
import { Database, Flame, MapPin, RefreshCw } from "lucide-react";

import { ErrorAlert, Skeleton } from "../components/Feedback";
import StatCard from "../components/StatCard";
import { useApiResource } from "../hooks/useApiResource";
import { getFireDetections } from "../services/api";
import { formatNumber } from "../services/format";

const FireMapCanvas = lazy(() => import("../components/FireMapCanvas"));

const DATABASES = ["NASA_FireDB_Advanced", "NASA_FireDB_Traditional"];
const MAP_SAMPLE_LIMIT = 500;

function getField(record, names) {
  for (const name of names) {
    const key = Object.keys(record || {}).find(
      (item) => item.toLowerCase() === name.toLowerCase()
    );

    if (key !== undefined) return record[key];
  }

  return null;
}

function normalizeFire(record) {
  const latitude = Number(getField(record, ["latitude", "lat"]));
  const longitude = Number(
    getField(record, ["longitude", "lon", "lng", "long"])
  );

  return {
    latitude,
    longitude,
    brightness: getField(record, ["brightness"]),
    frp: getField(record, ["frp"]),
    satellite: getField(record, ["satellite"]),
    confidence: getField(record, ["confidence"]),
    acq_date: getField(record, ["acq_date"])
  };
}

export default function GlobalFireMap() {
  const [database, setDatabase] = useState("NASA_FireDB_Advanced");

  const resource = useApiResource(
    ({ signal, force }) =>
      getFireDetections({
        database,
        limit: MAP_SAMPLE_LIMIT,
        offset: 0,
        sample: true,
        signal,
        force
      }),
    [database]
  );

  const fires = useMemo(() => {
    const records = resource.data?.records || [];

    return records
      .map(normalizeFire)
      .filter(
        (fire) =>
          Number.isFinite(fire.latitude) &&
          Number.isFinite(fire.longitude) &&
          fire.latitude >= -90 &&
          fire.latitude <= 90 &&
          fire.longitude >= -180 &&
          fire.longitude <= 180
      );
  }, [resource.data]);

  const totalRecords = Number(resource.data?.total_records || 0);
  const databaseTotal = Number(
    resource.data?.database_records ?? totalRecords
  );
  const isAdvanced = database.includes("Advanced");
  const loading = resource.loading;
  const error = resource.error;

  return (
    <div className="page-stack">
      <section className="panel map-panel">
        <div className="map-header">
          <div>
            <h2 className="section-title">Global Fire Intelligence</h2>
            <p className="subtle" style={{ margin: "5px 0 0" }}>
              A bounded sample of up to {MAP_SAMPLE_LIMIT} mapped fire
              locations, plotted over satellite imagery.
            </p>
          </div>

          <div className="toolbar-end" style={{ marginLeft: 0 }}>
            <select
              className="select"
              value={database}
              onChange={(event) => setDatabase(event.target.value)}
              aria-label="Database for map sample"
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
              {loading ? "Loading..." : "Refresh map"}
            </button>
          </div>
        </div>

        <div className="alert alert-info" style={{ marginBottom: 14 }}>
          <MapPin size={17} className="alert-icon" aria-hidden="true" />
          <span className="alert-message">
            <strong style={{ color: "var(--text)" }}>Sampled view: </strong>
            the map requests records with <code className="code">sample=true</code>{" "}
            and <code className="code">limit=500</code> so it never loads the
            full dataset into the browser. Counts on the cards describe the
            stored database, not a live feed.
          </span>
        </div>

        {error ? (
          <ErrorAlert
            title="Unable to load map sample"
            message={error}
            onRetry={resource.reload}
          />
        ) : null}
      </section>

      <div className="stats-grid" style={{ marginBottom: 0 }}>
        <StatCard
          title="Stored Database Records"
          value={formatNumber(databaseTotal)}
          description="All records in the selected database"
          icon={Database}
          color="blue"
          loading={loading && !resource.data}
        />
        <StatCard
          title="Mapped Locations"
          value={formatNumber(fires.length)}
          description={`Valid coordinates in this sample (max ${MAP_SAMPLE_LIMIT})`}
          icon={MapPin}
          color="green"
          loading={loading && !resource.data}
        />
        <StatCard
          title="Database Design"
          value={isAdvanced ? "Advanced" : "Traditional"}
          description="Currently selected SQL Server copy"
          icon={Flame}
          color={isAdvanced ? "purple" : "orange"}
          loading={loading && !resource.data}
        />
      </div>

      <section className="panel map-panel">
        <div className="map-header" style={{ marginBottom: 12 }}>
          <div>
            <h3 className="section-title">Satellite Fire Density Map</h3>
            <p className="subtle" style={{ margin: "4px 0 0" }}>
              Satellite imagery with country labels and a sampled heat layer.
            </p>
          </div>
          <span className="panel-badge">
            {formatNumber(fires.length)} mapped locations
          </span>
        </div>

        <div className="map-canvas-wrap">
          {resource.data || fires.length > 0 ? (
            <Suspense
              fallback={
                <div className="map-overlay">
                  <div className="map-overlay-card">
                    <RefreshCw size={15} className="spin" aria-hidden="true" />
                    Loading map renderer...
                  </div>
                </div>
              }
            >
              <FireMapCanvas fires={fires} />
            </Suspense>
          ) : (
            <div
              style={{
                height: "100%",
                display: "grid",
                placeItems: "center",
                padding: 18
              }}
            >
              {loading ? (
                <Skeleton width="70%" height={180} radius={10} />
              ) : (
                <div className="empty-state" style={{ border: 0 }}>
                  <strong>No mapped locations</strong>
                  <p>
                    No valid latitude and longitude values were returned for
                    this sample.
                  </p>
                </div>
              )}
            </div>
          )}

          {loading && (resource.data || fires.length > 0) ? (
            <div className="map-overlay" role="status" aria-live="polite">
              <div className="map-overlay-card">
                <RefreshCw size={15} className="spin" aria-hidden="true" />
                Loading sampled fire locations...
              </div>
            </div>
          ) : null}
        </div>

        {!loading && !error && fires.length === 0 ? (
          <p className="note">
            No valid fire coordinates were found in the returned sample.
          </p>
        ) : null}

        {resource.data?.cached ? (
          <p className="note">
            Served from a short-lived read-only cache
            {resource.data.cache_ttl_seconds
              ? ` (up to ${resource.data.cache_ttl_seconds}s)`
              : ""}
            .
          </p>
        ) : null}
      </section>

      <section className="panel">
        <div className="map-legend-grid">
          <div>
            <div className="map-legend-title">Fire Density Intensity</div>
            <div className="map-gradient" aria-hidden="true" />
            <div className="map-gradient-labels">
              <span>Low</span>
              <span>High</span>
            </div>
          </div>

          <div>
            <div className="map-legend-title">Selected Database</div>
            <div className="map-legend-value">{database}</div>
          </div>

          <div>
            <div className="map-legend-title">Sample Used</div>
            <div className="map-legend-value">
              {formatNumber(fires.length)} / {MAP_SAMPLE_LIMIT} requested
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

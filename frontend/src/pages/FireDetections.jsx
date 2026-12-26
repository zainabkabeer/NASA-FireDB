import { useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Database,
  RefreshCw,
  Search
} from "lucide-react";

import DataTable from "../components/DataTable";
import { Skeleton } from "../components/Feedback";
import { useApiResource } from "../hooks/useApiResource";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import { getFireDetections } from "../services/api";
import { formatNumber } from "../services/format";
import { usePreferences } from "../services/preferences";

const DATABASES = ["NASA_FireDB_Traditional", "NASA_FireDB_Advanced"];
const FALLBACK_COLUMNS = [
  "FireID",
  "latitude",
  "longitude",
  "brightness",
  "scan",
  "track",
  "acq_date",
  "acq_time",
  "satellite",
  "instrument",
  "confidence",
  "version",
  "bright_t31",
  "frp",
  "daynight",
  "type",
  "source_dataset"
];

export default function FireDetections() {
  const preferences = usePreferences();
  const limit = preferences.pageSize;

  const [database, setDatabase] = useState(preferences.defaultDatabase);
  const [offset, setOffset] = useState(0);
  const [search, setSearch] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const debouncedSearch = useDebouncedValue(search, 150);

  const resource = useApiResource(
    ({ signal, force }) =>
      getFireDetections({
        database,
        limit,
        offset,
        startDate,
        endDate,
        signal,
        force
      }),
    [database, limit, offset, startDate, endDate]
  );

  const data = resource.data;
  const records = useMemo(() => data?.records || [], [data]);
  const columns = data?.columns?.length ? data.columns : FALLBACK_COLUMNS;
  const total = Number(data?.total_records || 0);
  const databaseTotal = Number(data?.database_records || 0);
  const loading = resource.loading;
  const loadingInitial = loading && !data;
  const activeSearch = search ? debouncedSearch : "";

  const filtered = useMemo(() => {
    const term = activeSearch.trim().toLowerCase();

    if (!term) {
      return records;
    }

    return records.filter((record) =>
      Object.values(record).some((value) =>
        String(value ?? "").toLowerCase().includes(term)
      )
    );
  }, [records, activeSearch]);

  const page = Math.floor(offset / limit) + 1;
  const pages = Math.max(1, Math.ceil(total / limit));
  const showingFrom = total > 0 ? offset + 1 : 0;
  const showingTo = Math.min(offset + records.length, total);

  function changeDatabase(value) {
    setDatabase(value);
    setOffset(0);
    setSearch("");
  }

  function changeStartDate(value) {
    setStartDate(value);
    setOffset(0);
    setSearch("");
  }

  function changeEndDate(value) {
    setEndDate(value);
    setOffset(0);
    setSearch("");
  }

  function previousPage() {
    setOffset((current) => Math.max(0, current - limit));
  }

  function nextPage() {
    setOffset((current) => (current + limit < total ? current + limit : current));
  }

  const statItems = [
    ["Total matching records", total],
    [
      "Current page",
      `${formatNumber(page)} / ${formatNumber(pages)}`
    ],
    ["Records loaded", records.length],
    ["Database records", databaseTotal]
  ];

  return (
    <div className="page-stack">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Fire Detection Records</h2>
            <p>
              Historical observation records paged on the server from SQL
              Server.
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
            {loading ? "Loading..." : "Refresh"}
          </button>
        </div>

        <div className="stats-grid">
          {statItems.map(([label, value]) => (
            <div className="stat-card" key={label}>
              <p className="stat-title">{label}</p>
              {loadingInitial ? (
                <div className="stat-value-skeleton">
                  <Skeleton width="55%" height={24} radius={7} />
                </div>
              ) : (
                <h2>{typeof value === "number" ? formatNumber(value) : value}</h2>
              )}
            </div>
          ))}
        </div>

        <div className="toolbar" style={{ marginBottom: 14 }}>
          <div className="field" style={{ minWidth: 220 }}>
            <span className="sr-only">Database</span>
            <div className="input-icon-wrap">
              <Database size={15} aria-hidden="true" />
              <select
                className="select input"
                value={database}
                onChange={(event) => changeDatabase(event.target.value)}
                aria-label="Database"
                style={{ paddingLeft: 36, minWidth: 220 }}
              >
                {DATABASES.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="input-icon-wrap">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              className="input"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search loaded records..."
              aria-label="Search records on the current page"
            />
          </div>

          <div className="toolbar-group">
            <label className="field" style={{ minWidth: 150 }}>
              <span>From date</span>
              <input
                type="date"
                className="control"
                value={startDate}
                onChange={(event) => changeStartDate(event.target.value)}
                max={endDate || undefined}
                aria-label="From date"
              />
            </label>

            <label className="field" style={{ minWidth: 150 }}>
              <span>To date</span>
              <input
                type="date"
                className="control"
                value={endDate}
                onChange={(event) => changeEndDate(event.target.value)}
                min={startDate || undefined}
                aria-label="To date"
              />
            </label>
          </div>
        </div>

        <DataTable
          columns={columns}
          rows={filtered}
          loading={loading}
          error={resource.error}
          onRetry={resource.reload}
          caption="Fire detection records on the current page"
          emptyMessage={
            activeSearch.trim()
              ? "No records on this page match the search."
              : "No matching fire records."
          }
          rowKey={(row, index) => row.FireID ?? row.fire_id ?? index}
        />

        <div className="pagination">
          <span>
            {loadingInitial ? (
              "Loading matching record range..."
            ) : (
              <>
                Showing{" "}
                <strong>
                  {formatNumber(showingFrom)}–{formatNumber(showingTo)}
                </strong>{" "}
                of <strong>{formatNumber(total)}</strong> matching records
              </>
            )}
          </span>

          <div className="pagination-controls">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={previousPage}
              disabled={offset === 0 || loading}
            >
              <ChevronLeft size={15} aria-hidden="true" />
              Previous
            </button>

            <span className="page-indicator">
              {loadingInitial
                ? "Loading"
                : `${formatNumber(page)} / ${formatNumber(pages)}`}
            </span>

            <button
              type="button"
              className="btn btn-primary"
              onClick={nextPage}
              disabled={offset + limit >= total || loading}
            >
              Next
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          </div>
        </div>

        <p className="note">
          <CalendarDays
            size={13}
            aria-hidden="true"
            style={{ verticalAlign: "-2px", marginRight: 5 }}
          />
          Date filters are applied on the server. Text search filters only the
          records loaded on the current page. Page size ({limit}) is set in
          Settings.
        </p>
      </section>
    </div>
  );
}

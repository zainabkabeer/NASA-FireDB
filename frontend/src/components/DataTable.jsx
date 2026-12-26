import { useEffect, useRef, useState } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";

function getRowKey(row, rowKey, index) {
  if (typeof rowKey === "function") {
    return rowKey(row, index);
  }

  if (typeof rowKey === "string" && row[rowKey] !== undefined) {
    return row[rowKey];
  }

  return row.FireID ?? row.fire_id ?? row.id ?? index;
}

export default function DataTable({
  columns = [],
  rows = [],
  loading = false,
  error = "",
  emptyMessage = "No records found.",
  rowKey,
  skeletonRows = 6,
  onRetry,
  caption
}) {
  const wrapperRef = useRef(null);
  const [overflows, setOverflows] = useState(false);
  const hasError = Boolean(error);

  useEffect(() => {
    const node = wrapperRef.current;

    if (!node || hasError) {
      setOverflows(false);
      return undefined;
    }

    const measure = () => {
      const next = node.scrollWidth > node.clientWidth + 1;
      setOverflows((previous) => (previous === next ? previous : next));
    };

    measure();

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(measure);
      observer.observe(node);
      return () => observer.disconnect();
    }

    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [columns, rows, loading, hasError]);

  if (hasError) {
    return (
      <div className="alert alert-error" role="alert">
        <AlertCircle size={18} className="alert-icon" aria-hidden="true" />
        <div className="alert-body">
          <strong className="alert-title">Unable to load records</strong>
          <span className="alert-message">{error}</span>
        </div>
        {onRetry ? (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onRetry}
          >
            <RefreshCw size={14} aria-hidden="true" />
            Retry
          </button>
        ) : null}
      </div>
    );
  }

  const columnCount = Math.max(columns.length, 1);
  const showSkeleton = loading && rows.length === 0;
  const skeletonCount = Math.max(3, Math.min(skeletonRows, 10));

  return (
    <>
      {overflows ? (
        <p className="table-scroll-hint">
          ↔ Scroll horizontally to view all {columns.length} columns
        </p>
      ) : null}
      <div
        ref={wrapperRef}
        className={`table-wrapper ${loading && rows.length > 0 ? "is-updating" : ""}`.trim()}
        aria-busy={loading || undefined}
      >
        <table className="data-table">
          {caption ? <caption className="sr-only">{caption}</caption> : null}
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column} scope="col">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {showSkeleton ? (
              Array.from({ length: skeletonCount }).map((_, rowIndex) => (
                <tr key={`skeleton-${rowIndex}`}>
                  {Array.from({ length: columnCount }).map((__, columnIndex) => (
                    <td key={`skeleton-${rowIndex}-${columnIndex}`}>
                      <span
                        className="skeleton skeleton-line"
                        aria-hidden="true"
                      />
                    </td>
                  ))}
                </tr>
              ))
            ) : rows.length > 0 ? (
              rows.map((row, index) => (
                <tr key={getRowKey(row, rowKey, index)}>
                  {columns.map((column) => (
                    <td key={column}>
                      {row[column] === null || row[column] === undefined
                        ? "—"
                        : String(row[column])}
                    </td>
                  ))}
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={columnCount} className="table-empty">
                  {loading ? "Loading records..." : emptyMessage}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

import { AlertCircle, CheckCircle2, Info, RefreshCw } from "lucide-react";

export function Skeleton({
  width = "100%",
  height = 14,
  radius = 6,
  className = ""
}) {
  return (
    <span
      className={`skeleton ${className}`.trim()}
      style={{ width, height, borderRadius: radius, display: "block" }}
      aria-hidden="true"
    />
  );
}

export function ChartSkeleton({ height = 270 }) {
  return (
    <div
      className="skeleton chart-skeleton"
      style={{ height }}
      aria-hidden="true"
    />
  );
}

export function ErrorAlert({
  title = "Unable to load data",
  message,
  onRetry,
  retryLabel = "Try again",
  compact = false
}) {
  return (
    <div
      className={`alert alert-error ${compact ? "alert-compact" : ""}`.trim()}
      role="alert"
    >
      <AlertCircle size={18} className="alert-icon" aria-hidden="true" />
      <div className="alert-body">
        <strong className="alert-title">{title}</strong>
        {message ? <span className="alert-message">{message}</span> : null}
      </div>
      {onRetry ? (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onRetry}
        >
          <RefreshCw size={14} aria-hidden="true" />
          {retryLabel}
        </button>
      ) : null}
    </div>
  );
}

export function NoticeBanner({
  tone = "info",
  icon: Icon,
  title,
  children,
  className = ""
}) {
  const FallbackIcon =
    tone === "success" ? CheckCircle2 : tone === "warning" ? AlertCircle : Info;
  const IconComponent = Icon || FallbackIcon;

  return (
    <div className={`alert alert-${tone} ${className}`.trim()}>
      <IconComponent size={18} className="alert-icon" aria-hidden="true" />
      <div className="alert-body">
        {title ? <strong className="alert-title">{title}</strong> : null}
        {children ? <span className="alert-message">{children}</span> : null}
      </div>
    </div>
  );
}

export function LoadingChip({ label = "Updating..." }) {
  return (
    <span className="loading-chip" role="status">
      <RefreshCw size={13} className="spin" aria-hidden="true" />
      {label}
    </span>
  );
}

export function PageSkeleton() {
  return (
    <div className="page-stack" aria-hidden="true">
      <div className="stats-grid">
        {[0, 1, 2, 3].map((item) => (
          <div className="stat-card" key={item}>
            <Skeleton width="45%" height={11} />
            <Skeleton width="60%" height={30} />
            <Skeleton width="80%" height={10} />
          </div>
        ))}
      </div>
      <div className="panel">
        <Skeleton width="30%" height={16} />
        <Skeleton width="55%" height={11} />
        <div className="skeleton chart-skeleton" style={{ height: 260 }} />
      </div>
    </div>
  );
}

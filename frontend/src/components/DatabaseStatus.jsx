import { AlertCircle, CheckCircle2, RefreshCw } from "lucide-react";

export default function DatabaseStatus({
  checking,
  connected,
  error,
  onRetry
}) {
  if (checking) {
    return (
      <div className="db-status is-checking" role="status">
        <RefreshCw size={15} className="spin" aria-hidden="true" />
        Checking database connections...
      </div>
    );
  }

  if (connected) {
    return (
      <div className="db-status is-connected" role="status">
        <CheckCircle2 size={16} aria-hidden="true" />
        Connected: NASA_FireDB_Traditional and NASA_FireDB_Advanced
      </div>
    );
  }

  if (error) {
    return (
      <div className="db-status is-error" role="alert">
        <AlertCircle size={16} aria-hidden="true" />
        <span>Backend connection error: {error}</span>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onRetry}
        >
          <RefreshCw size={14} aria-hidden="true" />
          Retry
        </button>
      </div>
    );
  }

  return null;
}

import { Database } from "lucide-react";

export default function PageHeader({
  title,
  description = "NASA satellite fire observation database"
}) {
  return (
    <div className="page-title-row">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div
        className="live-indicator"
        title="All views are read-only and use records stored in SQL Server"
      >
        <Database size={14} aria-hidden="true" />
        Read-only · stored data
      </div>
    </div>
  );
}

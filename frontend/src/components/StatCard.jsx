import { Skeleton } from "./Feedback";

export default function StatCard({
  title,
  value,
  description,
  icon: Icon,
  color = "blue",
  loading = false
}) {
  return (
    <div className="stat-card">
      <div className="stat-top">
        <p className="stat-title">{title}</p>
        {Icon ? (
          <span className={`stat-icon tone-${color}`} aria-hidden="true">
            <Icon size={19} />
          </span>
        ) : null}
      </div>

      {loading ? (
        <div className="stat-value-skeleton">
          <Skeleton width="62%" height={28} radius={8} />
        </div>
      ) : (
        <h2 className="stat-value">{value}</h2>
      )}

      {description ? (
        <p className="stat-description">{description}</p>
      ) : null}
    </div>
  );
}

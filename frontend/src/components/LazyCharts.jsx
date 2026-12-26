import { lazy, Suspense } from "react";
import { ChartSkeleton } from "./Feedback";

function createLazyChart(exportName) {
  const Component = lazy(() =>
    import("./Charts").then((module) => ({ default: module[exportName] }))
  );

  return function LazyChart(props) {
    const height = props.height || 270;
    return (
      <div className="lazy-chart" style={{ height }}>
        <Suspense fallback={<ChartSkeleton height={height} />}>
          <Component {...props} />
        </Suspense>
      </div>
    );
  };
}

export const AreaTrendChart = createLazyChart("AreaTrendChart");
export const BarSeriesChart = createLazyChart("BarSeriesChart");
export const LineTrendChart = createLazyChart("LineTrendChart");

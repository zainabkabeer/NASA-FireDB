import { useId } from "react";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";

const axisTick = { fill: "var(--muted)", fontSize: 11 };
const gridProps = {
  stroke: "var(--chart-grid)",
  strokeDasharray: "3 3",
  vertical: false
};
const tooltipContentStyle = {
  background: "var(--surface-strong)",
  border: "1px solid var(--border-strong)",
  borderRadius: 10,
  color: "var(--text)",
  boxShadow: "var(--shadow-md)",
  fontSize: 12
};
const tooltipLabelStyle = { color: "var(--muted)", marginBottom: 2 };
const tooltipItemStyle = { color: "var(--text)" };

function defaultNumberFormatter(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return String(value ?? "—");
  }

  return number.toLocaleString();
}

function compactNumber(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return "";
  }

  return Intl.NumberFormat(undefined, {
    notation: "compact",
    maximumFractionDigits: 1
  }).format(number);
}

export function AreaTrendChart({
  data = [],
  xKey,
  series = [],
  valueFormatter = defaultNumberFormatter,
  ariaLabel = "Trend chart"
}) {
  const gradientId = useId().replace(/[^a-zA-Z0-9_-]/g, "");

  return (
    <div className="chart-canvas" role="img" aria-label={ariaLabel}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: 8, right: 16, left: 0, bottom: 0 }}
        >
          <defs>
            {series.map((item, index) => (
              <linearGradient
                key={item.key}
                id={`${gradientId}-${index}`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop
                  offset="0%"
                  stopColor={item.color}
                  stopOpacity={0.32}
                />
                <stop
                  offset="100%"
                  stopColor={item.color}
                  stopOpacity={0.02}
                />
              </linearGradient>
            ))}
          </defs>

          <CartesianGrid {...gridProps} />

          <XAxis
            dataKey={xKey}
            tick={axisTick}
            tickLine={false}
            axisLine={{ stroke: "var(--border)" }}
          />

          <YAxis
            tick={axisTick}
            tickLine={false}
            axisLine={false}
            width={54}
            tickFormatter={compactNumber}
          />

          <Tooltip
            contentStyle={tooltipContentStyle}
            labelStyle={tooltipLabelStyle}
            itemStyle={tooltipItemStyle}
            formatter={(value) => valueFormatter(value)}
          />

          {series.map((item, index) => (
            <Area
              key={item.key}
              type="monotone"
              dataKey={item.key}
              name={item.name}
              stroke={item.color}
              strokeWidth={2.5}
              fill={`url(#${gradientId}-${index})`}
              dot={{ r: 3, fill: item.color, strokeWidth: 0 }}
              activeDot={{ r: 5 }}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function BarSeriesChart({
  data = [],
  categoryKey,
  series = [],
  horizontal = false,
  stacked = false,
  showLegend = false,
  categoryWidth = 66,
  categoryTickFormatter,
  valueFormatter = defaultNumberFormatter,
  ariaLabel = "Bar chart"
}) {
  const margin = horizontal
    ? { top: 6, right: 20, left: 4, bottom: 0 }
    : { top: 10, right: 14, left: 0, bottom: 4 };

  const tooltip = (
    <Tooltip
      contentStyle={tooltipContentStyle}
      labelStyle={tooltipLabelStyle}
      itemStyle={tooltipItemStyle}
      cursor={
        horizontal
          ? { fill: "var(--chart-cursor)" }
          : { fill: "var(--chart-cursor)" }
      }
      formatter={(value) => valueFormatter(value)}
    />
  );

  return (
    <div className="chart-canvas" role="img" aria-label={ariaLabel}>
      <ResponsiveContainer width="100%" height="100%">
        {horizontal ? (
          <BarChart
            data={data}
            layout="vertical"
            margin={margin}
            barCategoryGap="28%"
          >
            <CartesianGrid
              {...gridProps}
              vertical
              horizontal={false}
            />

            <XAxis
              type="number"
              tick={axisTick}
              tickLine={false}
              axisLine={false}
              tickFormatter={compactNumber}
            />

            <YAxis
              type="category"
              dataKey={categoryKey}
              width={categoryWidth}
              tick={axisTick}
              tickLine={false}
              axisLine={false}
            />

            {tooltip}
            {showLegend ? (
              <Legend wrapperStyle={{ fontSize: 12 }} />
            ) : null}

            {series.map((item) => (
              <Bar
                key={item.key}
                dataKey={item.key}
                name={item.name}
                fill={item.color}
                radius={[0, 5, 5, 0]}
                barSize={22}
              />
            ))}
          </BarChart>
        ) : (
          <BarChart data={data} margin={margin}>
            <CartesianGrid {...gridProps} />

            <XAxis
              dataKey={categoryKey}
              tick={axisTick}
              tickLine={false}
              axisLine={{ stroke: "var(--border)" }}
              tickFormatter={categoryTickFormatter}
              interval="preserveStartEnd"
            />

            <YAxis
              tick={axisTick}
              tickLine={false}
              axisLine={false}
              width={54}
              tickFormatter={compactNumber}
            />

            {tooltip}
            {showLegend ? (
              <Legend wrapperStyle={{ fontSize: 12 }} />
            ) : null}

            {series.map((item) => (
              <Bar
                key={item.key}
                dataKey={item.key}
                name={item.name}
                fill={item.color}
                radius={[5, 5, 0, 0]}
                stackId={stacked ? "stack" : undefined}
                barSize={stacked ? 24 : 38}
              />
            ))}
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

export function LineTrendChart({
  data = [],
  xKey,
  series = [],
  valueFormatter = defaultNumberFormatter,
  ariaLabel = "Line chart"
}) {
  return (
    <div className="chart-canvas" role="img" aria-label={ariaLabel}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={data}
          margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
        >
          <CartesianGrid {...gridProps} />

          <XAxis
            dataKey={xKey}
            tick={axisTick}
            tickLine={false}
            axisLine={{ stroke: "var(--border)" }}
          />

          <YAxis
            tick={axisTick}
            tickLine={false}
            axisLine={false}
            width={54}
            tickFormatter={compactNumber}
          />

          <Tooltip
            contentStyle={tooltipContentStyle}
            labelStyle={tooltipLabelStyle}
            itemStyle={tooltipItemStyle}
            cursor={{ stroke: "var(--border-strong)" }}
            formatter={(value) => valueFormatter(value)}
          />

          {series.map((item) => (
            <Line
              key={item.key}
              type="monotone"
              dataKey={item.key}
              name={item.name}
              stroke={item.color}
              strokeWidth={2.5}
              dot={{ r: 3.5, fill: item.color, strokeWidth: 0 }}
              activeDot={{ r: 5 }}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

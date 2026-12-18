"use client";

import { useId, useState } from "react";
import {
  buildDonutSlices,
  buildTimeSeriesFromTimestamps,
  type DonutSliceInput,
} from "./admin-chart-helpers";

interface TimeSeriesAreaChartProps {
  title: string;
  subtitle?: string;
  timestamps: ReadonlyArray<string>;
  referenceIso?: string;
  accentColor: string;
  unitLabel: string;
  testId?: string;
}

export function TimeSeriesAreaChart({
  title,
  subtitle,
  timestamps,
  referenceIso,
  accentColor,
  unitLabel,
  testId,
}: TimeSeriesAreaChartProps) {
  const gradientId = useId();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const series = buildTimeSeriesFromTimestamps(timestamps, referenceIso);

  const width = 640;
  const height = 210;
  const padLeft = 36;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const yMax = Math.max(2, series.maxValue);
  const yTicks = Array.from(
    new Set([0, Math.round(yMax / 2), yMax]),
  ).sort((a, b) => a - b);

  const coords = series.points.map((point, index) => {
    const divisor = Math.max(1, series.points.length - 1);
    const x = padLeft + (index / divisor) * plotW;
    const y = padTop + plotH - (point.count / yMax) * plotH;
    return { ...point, x, y, index };
  });

  const linePath =
    coords.length > 0
      ? coords.map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(" ")
      : "";

  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1]!.x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${coords[0]!.x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : "";

  const xTickStep = coords.length > 16 ? 4 : coords.length > 9 ? 3 : 2;
  const hoveredPoint = hoveredIdx !== null ? coords[hoveredIdx] ?? null : null;

  return (
    <article className="admin-card admin-chart-card" data-testid={testId}>
      <div className="admin-card-header">
        <div>
          <h2 className="admin-card-title">{title}</h2>
          <p className="admin-card-subtitle">
            {subtitle ? `${subtitle} · ` : ""}
            {series.total > 0 ? series.rangeLabel : "Historical trend"}
          </p>
        </div>
        <span className="admin-count-pill">
          {series.total} {unitLabel}
        </span>
      </div>

      {series.points.length === 0 ? (
        <div className="admin-empty-chart" role="status">
          <svg
            aria-hidden="true"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#9CA3AF"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3 3v18h18" />
            <path d="M7 14l4-4 4 3 5-6" />
          </svg>
          <p className="admin-empty-chart-title">No activity yet</p>
          <p className="admin-empty-chart-sub">
            Recorded {unitLabel} will appear here once activity is logged.
          </p>
        </div>
      ) : (
        <div className="admin-chart-frame">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="admin-chart-svg"
            role="img"
            aria-label={`${title} chart showing ${series.total} total ${unitLabel}`}
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={accentColor} stopOpacity="0.18" />
                <stop offset="100%" stopColor={accentColor} stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Horizontal grid lines & Y axis labels */}
            {yTicks.map((tick) => {
              const y = padTop + plotH - (tick / yMax) * plotH;
              return (
                <g key={tick}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={width - padRight}
                    y2={y}
                    stroke="#ECE8DF"
                    strokeDasharray={tick === 0 ? undefined : "3 3"}
                    strokeWidth="1"
                  />
                  <text
                    x={padLeft - 8}
                    y={y + 4}
                    textAnchor="end"
                    fontSize="11"
                    fill="#657082"
                    fontFamily="var(--gc-font-mono, monospace)"
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            {/* Area & trend line */}
            <path d={areaPath} fill={`url(#${gradientId})`} />
            <path
              d={linePath}
              fill="none"
              stroke={accentColor}
              strokeWidth="2.2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />

            {/* Hover crosshair */}
            {hoveredPoint && (
              <line
                x1={hoveredPoint.x}
                y1={padTop}
                x2={hoveredPoint.x}
                y2={padTop + plotH}
                stroke="#D5D1C5"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
            )}

            {/* Data dots & interactive hover hit targets */}
            {coords.map((pt) => {
              const isHovered = hoveredIdx === pt.index;
              const hitWidth = plotW / Math.max(1, coords.length);
              return (
                <g key={pt.key}>
                  {(pt.count > 0 || isHovered) && (
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isHovered ? 5 : 3.2}
                      fill={isHovered ? accentColor : "#FFFFFF"}
                      stroke={accentColor}
                      strokeWidth="2"
                    />
                  )}
                  <rect
                    x={pt.x - hitWidth / 2}
                    y={padTop}
                    width={hitWidth}
                    height={plotH}
                    fill="transparent"
                    style={{ cursor: "pointer" }}
                    tabIndex={0}
                    aria-label={`${pt.fullDate}: ${pt.count} ${unitLabel}`}
                    onMouseEnter={() => setHoveredIdx(pt.index)}
                    onFocus={() => setHoveredIdx(pt.index)}
                    onBlur={() => setHoveredIdx(null)}
                  />
                </g>
              );
            })}

            {/* X axis date ticks */}
            {coords.map((pt) => {
              const showLabel =
                pt.index === 0 ||
                pt.index === coords.length - 1 ||
                (pt.index % xTickStep === 0 && coords.length - 1 - pt.index >= 2);
              if (!showLabel) return null;
              return (
                <text
                  key={`lbl-${pt.key}`}
                  x={pt.x}
                  y={height - 10}
                  textAnchor={
                    pt.index === 0
                      ? "start"
                      : pt.index === coords.length - 1
                        ? "end"
                        : "middle"
                  }
                  fontSize="11"
                  fill="#657082"
                >
                  {pt.label}
                </text>
              );
            })}
          </svg>

          {hoveredPoint && (
            <div
              className="admin-chart-tooltip"
              style={{
                left: `${Math.min(82, Math.max(18, (hoveredPoint.x / width) * 100))}%`,
              }}
            >
              <span className="admin-chart-tooltip-date">{hoveredPoint.fullDate}</span>
              <strong className="admin-chart-tooltip-val">
                {hoveredPoint.count} {unitLabel}
              </strong>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

interface InputTypeDonutChartProps {
  total: number;
  segments: ReadonlyArray<DonutSliceInput>;
}

export function InputTypeDonutChart({ total, segments }: InputTypeDonutChartProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const size = 168;
  const center = size / 2;
  const radius = 58;
  const strokeWidth = 20;
  const slices = buildDonutSlices(segments, radius);
  const activeSlice = slices.find((s) => s.key === hoveredKey) ?? null;

  return (
    <article className="admin-card admin-chart-card" aria-labelledby="input-type-split-heading">
      <div className="admin-card-header">
        <div>
          <h2 id="input-type-split-heading" className="admin-card-title">
            Input Type Split
          </h2>
          <p className="admin-card-subtitle">Audited input breakdown</p>
        </div>
        <span className="admin-count-pill">{total} total inputs</span>
      </div>

      {total === 0 ? (
        <div className="admin-empty-chart" role="status">
          <svg
            aria-hidden="true"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#9CA3AF"
            strokeWidth="1.6"
          >
            <circle cx="12" cy="12" r="9" />
            <path d="M12 3v9l6.5 3.5" />
          </svg>
          <p className="admin-empty-chart-title">No activity yet</p>
          <p className="admin-empty-chart-sub">No input activity recorded across real audits.</p>
        </div>
      ) : (
        <div className="admin-donut-layout">
          <div className="admin-donut-wrap">
            <svg
              width={size}
              height={size}
              viewBox={`0 0 ${size} ${size}`}
              role="img"
              aria-label={`Input type split donut chart: ${segments
                .map((s) => `${s.label} ${s.percentage}%`)
                .join(", ")}`}
              onMouseLeave={() => setHoveredKey(null)}
            >
              <circle
                cx={center}
                cy={center}
                r={radius}
                fill="none"
                stroke="#F2EFE7"
                strokeWidth={strokeWidth}
              />
              <g transform={`rotate(-90 ${center} ${center})`}>
                {slices.map((slice) => {
                  const isActive = hoveredKey === slice.key;
                  return (
                    <circle
                      key={slice.key}
                      cx={center}
                      cy={center}
                      r={radius}
                      fill="none"
                      stroke={slice.color}
                      strokeWidth={isActive ? strokeWidth + 3 : strokeWidth}
                      strokeDasharray={slice.dashArray}
                      strokeDashoffset={slice.dashOffset}
                      style={{
                        cursor: "pointer",
                        transition: "stroke-width 150ms ease, opacity 150ms ease",
                        opacity: hoveredKey && !isActive ? 0.55 : 1,
                      }}
                      tabIndex={0}
                      aria-label={`${slice.label}: ${slice.percentage}% (${slice.count})`}
                      onMouseEnter={() => setHoveredKey(slice.key)}
                      onFocus={() => setHoveredKey(slice.key)}
                      onBlur={() => setHoveredKey(null)}
                    />
                  );
                })}
              </g>
            </svg>
            <div className="admin-donut-center" aria-hidden="true">
              <strong className="admin-donut-center-value">
                {activeSlice ? `${activeSlice.percentage}%` : total}
              </strong>
              <span className="admin-donut-center-label">
                {activeSlice ? activeSlice.label : "Total inputs"}
              </span>
            </div>
          </div>

          <ul className="admin-donut-legend">
            {segments.map((seg) => {
              const isHighlighted = hoveredKey === seg.key;
              return (
                <li
                  key={seg.key}
                  className={`admin-donut-legend-item ${isHighlighted ? "is-active" : ""}`}
                  onMouseEnter={() => setHoveredKey(seg.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                >
                  <span className="admin-donut-legend-left">
                    <span
                      aria-hidden="true"
                      className="admin-donut-swatch"
                      style={{ background: seg.color }}
                    />
                    <span className="admin-donut-label">{seg.label}</span>
                  </span>
                  <span className="admin-donut-values">
                    <strong>{seg.percentage}%</strong>
                    <span>({seg.count})</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </article>
  );
}

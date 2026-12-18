export interface TimeSeriesPoint {
  key: string;
  label: string;
  fullDate: string;
  count: number;
}

export interface TimeSeriesSummary {
  points: TimeSeriesPoint[];
  total: number;
  rangeLabel: string;
  maxValue: number;
}

export interface DonutSliceInput {
  key: string;
  label: string;
  count: number;
  percentage: number;
  color: string;
}

export interface DonutSliceGeometry extends DonutSliceInput {
  fraction: number;
  dashArray: string;
  dashOffset: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const UTC_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

function toUtcDayStartMs(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function formatUtcDayKey(dayStartMs: number): string {
  return new Date(dayStartMs).toISOString().slice(0, 10);
}

function formatUtcShortDate(dayStartMs: number): string {
  const d = new Date(dayStartMs);
  return `${UTC_MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/**
 * Group persisted ISO timestamps into deterministic UTC daily (or weekly for >30d) buckets.
 * Never fabricates activity when no timestamps exist.
 */
export function buildTimeSeriesFromTimestamps(
  timestamps: ReadonlyArray<string>,
  referenceIso?: string,
): TimeSeriesSummary {
  const validDays: number[] = [];
  for (const raw of timestamps) {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) {
      validDays.push(toUtcDayStartMs(parsed));
    }
  }

  if (validDays.length === 0) {
    return {
      points: [],
      total: 0,
      rangeLabel: "No activity yet",
      maxValue: 0,
    };
  }

  const parsedRef = referenceIso ? Date.parse(referenceIso) : NaN;
  const maxTimestampDay = Math.max(...validDays);
  const endDayMs = Number.isFinite(parsedRef)
    ? Math.max(toUtcDayStartMs(parsedRef), maxTimestampDay)
    : maxTimestampDay;
  const earliestDayMs = Math.min(...validDays);

  const daySpan = Math.round((endDayMs - earliestDayMs) / DAY_MS) + 1;

  if (daySpan <= 30) {
    const windowDays = Math.max(14, Math.min(30, daySpan));
    const startDayMs = endDayMs - (windowDays - 1) * DAY_MS;
    const countsByKey = new Map<string, number>();
    for (const dayMs of validDays) {
      if (dayMs >= startDayMs && dayMs <= endDayMs) {
        const key = formatUtcDayKey(dayMs);
        countsByKey.set(key, (countsByKey.get(key) ?? 0) + 1);
      }
    }

    const points: TimeSeriesPoint[] = [];
    for (let i = 0; i < windowDays; i += 1) {
      const currentDayMs = startDayMs + i * DAY_MS;
      const key = formatUtcDayKey(currentDayMs);
      points.push({
        key,
        label: formatUtcShortDate(currentDayMs),
        fullDate: key,
        count: countsByKey.get(key) ?? 0,
      });
    }

    const maxValue = Math.max(1, ...points.map((p) => p.count));
    return {
      points,
      total: validDays.length,
      rangeLabel: `Daily · Last ${windowDays} days`,
      maxValue,
    };
  }

  // Collapse older spans cleanly into weekly buckets (up to 16 weeks) so labels never crowd
  const WEEK_MS = 7 * DAY_MS;
  const weekSpan = Math.min(16, Math.max(8, Math.ceil(daySpan / 7)));
  const startMs = endDayMs - (weekSpan * 7 - 1) * DAY_MS;
  const countsByBucket = new Array<number>(weekSpan).fill(0);

  for (const dayMs of validDays) {
    if (dayMs < startMs) {
      countsByBucket[0] += 1;
      continue;
    }
    const idx = Math.min(weekSpan - 1, Math.floor((dayMs - startMs) / WEEK_MS));
    countsByBucket[idx] += 1;
  }

  const points: TimeSeriesPoint[] = countsByBucket.map((count, idx) => {
    const bucketStart = startMs + idx * WEEK_MS;
    return {
      key: formatUtcDayKey(bucketStart),
      label: formatUtcShortDate(bucketStart),
      fullDate: `Week of ${formatUtcDayKey(bucketStart)}`,
      count,
    };
  });

  return {
    points,
    total: validDays.length,
    rangeLabel: `Weekly · Last ${weekSpan} weeks`,
    maxValue: Math.max(1, ...points.map((p) => p.count)),
  };
}

/**
 * Compute SVG stroke-dasharray / stroke-dashoffset segments for a ring/donut chart.
 */
export function buildDonutSlices(
  segments: ReadonlyArray<DonutSliceInput>,
  radius: number,
): DonutSliceGeometry[] {
  const total = segments.reduce((sum, seg) => sum + Math.max(0, seg.count), 0);
  if (total <= 0) return [];

  const circumference = 2 * Math.PI * radius;
  let accumulated = 0;

  return segments
    .filter((seg) => seg.count > 0)
    .map((seg) => {
      const fraction = seg.count / total;
      const arcLength = fraction * circumference;
      const gap = segments.filter((s) => s.count > 0).length > 1 ? Math.min(2, arcLength * 0.15) : 0;
      const visibleArc = Math.max(0, arcLength - gap);
      const dashOffset = -accumulated;
      accumulated += arcLength;

      return {
        ...seg,
        fraction,
        dashArray: `${visibleArc.toFixed(2)} ${(circumference - visibleArc).toFixed(2)}`,
        dashOffset: Number(dashOffset.toFixed(2)),
      };
    });
}

export function getUserInitials(name?: string | null, email?: string | null): string {
  const trimmedName = (name ?? "").trim();
  if (trimmedName) {
    const words = trimmedName.split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      return `${words[0]![0] ?? ""}${words[words.length - 1]![0] ?? ""}`.toUpperCase();
    }
    return trimmedName.slice(0, 2).toUpperCase();
  }
  const trimmedEmail = (email ?? "").trim();
  if (trimmedEmail) {
    return trimmedEmail.slice(0, 2).toUpperCase();
  }
  return "U";
}

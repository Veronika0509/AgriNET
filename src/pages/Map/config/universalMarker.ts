/**
 * Universal marker (Jeff's "Universal Marker App Developer Spec v3", 2026-12-02).
 *
 * A unit gets this marker when its layer (TSGmarkers.locall) has a row in the
 * server's uni_marker table. Everything the app needs (colors, size, divider,
 * freshness, units) comes back in the API responses below — nothing marker-specific
 * is hardcoded here.
 *
 * Universal markers are NOT in api/map/sites: they come from api/map/universal-sites
 * and are merged into the site list (see getSiteList). Every marker/chart/battery call
 * sends the marker's own TSGmarkers row id as markerId, because one unit number can be
 * several markers (one per site/layer).
 */
export const UNIVERSAL_MARKER_TYPE = "universal" as const;

const API = "https://app.agrinet.us/api";
export const UNIVERSAL_SITES_ENDPOINT = `${API}/map/universal-sites`;
export const UNIVERSAL_MARKER_ENDPOINT = `${API}/map/universal`;
export const UNIVERSAL_CHART_ENDPOINT = `${API}/chart/universal`;
export const UNIVERSAL_BATTERY_ENDPOINT = `${API}/chart/universal-battery`;

/** Time is in the unit's own time zone, "yyyy-MM-dd HH:mm". value is null for a missing reading. */
export interface UniversalPoint {
  time: string;
  value: number | null;
}

export type UniversalFreshness = "green" | "yellow" | "old" | "skull" | "nodata";

/** GET api/map/universal?sensorId=&markerId= */
export interface UniversalMarkerResponse {
  sensorId: string;
  markerId: number;
  site: string;
  /** The unit's field name, used for the bottom title. */
  name: string;
  layer: string;
  value: number | null;
  unit: string;
  time: string | null;
  ageHours: number | null;
  freshness: UniversalFreshness;
  /** Volts; null hides the battery line. */
  battery: number | null;
  alarmEnabled: boolean;
  showLatestValue: boolean;
  height: number;
  width: number;
  upperBgColor: string;
  lowerBgColor: string;
  /** D1 value of the 1px black divider; null = no divider (whole area lowerBgColor). */
  dividerValue: number | null;
  lineColor: string;
  chartHours: number;
  greenHours: number;
  yellowHours: number;
  skullHours: number;
  autoUpdatePeriodSec: number;
  /** D1 over the last chartHours hours, oldest first. */
  chart: UniversalPoint[];
}

export interface UniversalChartLine {
  /** "d1".."d4" */
  key: string;
  column: string;
  unit: string;
  /** null → use the chart's normal series colors. */
  color: string | null;
  data: UniversalPoint[];
}

/** GET api/chart/universal?sensorId=&markerId=&days=&endDate= */
export interface UniversalChartResponse {
  sensorId: string;
  markerId: number;
  site: string;
  name: string;
  layer: string;
  chartBgColor: string;
  upperBgColor: string;
  lowerBgColor: string;
  dividerValue: number | null;
  dividerLabel: string;
  hasBattery: boolean;
  /** D1 always, D2–D4 only when configured. All lines share the same timestamps. */
  lines: UniversalChartLine[];
}

/** Marker border colors, matching the other markers (green / yellow / grey "data old"). */
export const UNIVERSAL_FRESHNESS_COLORS: Record<"green" | "yellow" | "old", string> = {
  green: "#8BF972",
  yellow: "yellow",
  old: "gray",
};

/** Used when the server omits a size, so the marker matches Temp RH. */
export const UNIVERSAL_DEFAULT_SIZE = { width: 55, height: 55 };

/** Used when autoUpdatePeriodSec is missing or nonsense. */
export const UNIVERSAL_DEFAULT_REFRESH_SEC = 180;

export const isUniversalSensor = (sensorItem: { markerType?: unknown }): boolean =>
  sensorItem.markerType === UNIVERSAL_MARKER_TYPE;

/**
 * Color from the settings table as amCharts/CSS can use it: trimmed (the table has had values
 * with a leading newline), "#" added when missing. Falls back when empty or not a hex color.
 */
export const cleanUniversalColor = (color: string | null | undefined, fallback: string): string => {
  const trimmed = (color ?? "").trim();
  if (!trimmed) return fallback;
  const hex = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex) ? hex : fallback;
};

/** True for a background dark enough that text on it should be white (relative luminance). */
export const isDarkUniversalColor = (hex: string): boolean => {
  const full = hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex;
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(full.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.25;
};

/**
 * Parses the server's "yyyy-MM-dd HH:mm" (unit's local time) as a local Date.
 * The plain space form isn't valid ISO and Safari/iOS returns Invalid Date for it.
 */
export const parseUniversalTime = (time: string): number => new Date(time.replace(" ", "T")).getTime();

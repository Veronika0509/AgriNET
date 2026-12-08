import { getUniversalMarkerData } from "../../../data/types/universal/getUniversalMarkerData";
import {
  UNIVERSAL_DEFAULT_SIZE,
  type UniversalFreshness,
  type UniversalMarkerResponse,
} from "../../../config/universalMarker";

interface SensorItem {
  /** TSGmarkers row number = markerId. */
  id: string | number;
  sensorId: string;
  lat: number;
  lng: number;
  name: string;
  [key: string]: unknown;
}

export interface UniversalChartDataItem {
  /** DOM id of the sparkline container (amCharts root). */
  id: string;
  /** TSGmarkers row number; sent as markerId on every universal call. */
  mainId: string | number;
  sensorId: string;
  /** Field name for the bottom title (from the site list, falls back to the server's). */
  name: string;
  layerName: string;
  userId: string | number;
  marker: UniversalMarkerResponse;
}

export type UniversalChartDataTuple = [UniversalChartDataItem, google.maps.LatLngBounds];

/** What the marker shows: the sparkline, the dead-unit skull, or the NO DATA box. */
export type UniversalMarkerView = "chart" | "skull" | "nodata";

export const getUniversalMarkerView = (marker: UniversalMarkerResponse): UniversalMarkerView => {
  if (marker.freshness === "skull") return "skull";
  const hasPoints = (marker.chart ?? []).some((p) => p.value !== null && p.value !== undefined);
  if (marker.freshness === "nodata" || !hasPoints) return "nodata";
  return "chart";
};

/** "27.4 %" — the latest value with its unit, like the Temp RH marker. */
export const formatUniversalValue = (marker: UniversalMarkerResponse): string | null => {
  if (marker.value === null || marker.value === undefined) return null;
  const rounded = Math.round(marker.value * 10) / 10;
  return marker.unit ? `${rounded} ${marker.unit}` : String(rounded);
};

export const normalizeUniversalMarker = (marker: UniversalMarkerResponse): UniversalMarkerResponse => ({
  ...marker,
  width: marker.width || UNIVERSAL_DEFAULT_SIZE.width,
  height: marker.height || UNIVERSAL_DEFAULT_SIZE.height,
  chart: Array.isArray(marker.chart) ? marker.chart : [],
  freshness: (marker.freshness ?? "nodata") as UniversalFreshness,
});

export const buildUniversalItem = (
  sensorItem: Pick<SensorItem, "id" | "sensorId" | "name">,
  layer: string,
  userId: string | number,
  marker: UniversalMarkerResponse,
): UniversalChartDataItem => ({
  id: `universal_${sensorItem.id}`,
  mainId: sensorItem.id,
  sensorId: sensorItem.sensorId,
  name: sensorItem.name || marker.name || sensorItem.sensorId,
  layerName: layer || marker.layer,
  userId,
  marker: normalizeUniversalMarker(marker),
});

/**
 * Shared by all universal markers of one site click. The containers are set once,
 * after every marker has settled (failed fetches count too, so one broken sensor
 * doesn't keep the rest off the map).
 */
export interface UniversalMarkerBatch {
  total: number;
  settled: number;
  valid: UniversalChartDataTuple[];
  invalid: UniversalChartDataTuple[];
}

const settle = (
  batch: UniversalMarkerBatch,
  setUniversalChartDataContainer: (data: UniversalChartDataTuple[]) => void,
  setInvalidUniversalChartDataContainer: (data: UniversalChartDataTuple[]) => void,
) => {
  batch.settled++;
  if (batch.settled === batch.total) {
    setInvalidUniversalChartDataContainer([...batch.invalid]);
    setUniversalChartDataContainer([...batch.valid]);
  }
};

/** Placeholder used when the first fetch fails: drawn as NO DATA and retried on the next refresh. */
const emptyMarker = (sensorItem: SensorItem, layer: string): UniversalMarkerResponse => ({
  sensorId: sensorItem.sensorId,
  markerId: Number(sensorItem.id),
  site: "",
  name: sensorItem.name,
  layer,
  value: null,
  unit: "",
  time: null,
  ageHours: null,
  freshness: "nodata",
  battery: null,
  alarmEnabled: false,
  showLatestValue: false,
  height: Number(sensorItem.height) || UNIVERSAL_DEFAULT_SIZE.height,
  width: Number(sensorItem.width) || UNIVERSAL_DEFAULT_SIZE.width,
  upperBgColor: "#F8D7DA",
  lowerBgColor: "#D4EDDA",
  dividerValue: null,
  lineColor: "#000000",
  chartHours: 24,
  greenHours: 1,
  yellowHours: 3,
  skullHours: 24,
  autoUpdatePeriodSec: Number(sensorItem.autoUpdatePeriodSec) || 0,
  chart: [],
});

const sizeText = (width: unknown, height: unknown) =>
  width === undefined && height === undefined ? "—" : `${width ?? "?"} × ${height ?? "?"}`;

/** Logs the marker size the server sent (universal-sites and map/universal) and the size drawn. */
const logUniversalSize = (
  sensorItem: SensorItem,
  item: UniversalChartDataItem,
  marker: UniversalMarkerResponse | null,
) => {
  console.log(
    `[Universal size] ${item.sensorId} (markerId ${item.mainId}, layer ${item.layerName}): ` +
      `universal-sites ${sizeText(sensorItem.width, sensorItem.height)}, ` +
      `map/universal ${marker ? sizeText(marker.width, marker.height) : "not loaded"} → ` +
      `drawn ${item.marker.width} × ${item.marker.height}`,
  );
};

export const createUniversalMarker = async (
  sensorItem: SensorItem,
  page: number,
  userId: string | number,
  layer: string,
  batch: UniversalMarkerBatch,
  setUniversalChartDataContainer: (data: UniversalChartDataTuple[]) => void,
  setInvalidUniversalChartDataContainer: (data: UniversalChartDataTuple[]) => void,
): Promise<void> => {
  if (page !== 1) return;

  let marker: UniversalMarkerResponse;
  let markerLoaded = true;
  try {
    marker = await getUniversalMarkerData(sensorItem.sensorId, sensorItem.id, userId);
  } catch (error) {
    console.error("Failed to fetch universal marker data:", sensorItem.sensorId, sensorItem.id, error);
    marker = emptyMarker(sensorItem, layer);
    markerLoaded = false;
  }

  const item = buildUniversalItem(sensorItem, layer, userId, marker);
  logUniversalSize(sensorItem, item, markerLoaded ? marker : null);
  const bounds = new google.maps.LatLngBounds(
    new google.maps.LatLng(sensorItem.lat, sensorItem.lng),
    new google.maps.LatLng(sensorItem.lat + 0.0001, sensorItem.lng + 0.0001)
  );

  // "valid" overlays get a sparkline drawn by useChartOverlays; skull / NO DATA ones don't.
  const target = getUniversalMarkerView(item.marker) === "chart" ? batch.valid : batch.invalid;
  if (!target.some(([existing]) => existing.mainId === item.mainId)) {
    target.push([item, bounds]);
  }
  settle(batch, setUniversalChartDataContainer, setInvalidUniversalChartDataContainer);
};

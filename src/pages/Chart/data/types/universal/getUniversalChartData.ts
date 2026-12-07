import axios from "axios";
import {
  UNIVERSAL_BATTERY_ENDPOINT,
  UNIVERSAL_CHART_ENDPOINT,
  type UniversalChartResponse,
  type UniversalPoint,
} from "../../../../Map/config/universalMarker";

export interface UniversalChartQuery {
  sensorId: string | number;
  markerId: string | number | undefined;
  userId: string | number;
  days: number;
  /** "yyyy-MM-dd", the unit's local date. Omit for "up to now". */
  endDate?: string;
}

const params = (q: UniversalChartQuery) => ({
  sensorId: q.sensorId,
  ...(q.markerId !== undefined && q.markerId !== "" ? { markerId: q.markerId } : {}),
  userId: q.userId,
  days: Math.max(1, Math.round(q.days)),
  ...(q.endDate ? { endDate: q.endDate } : {}),
  "do-not-catch-error": "",
});

/** GET api/chart/universal. Rejects on the server's empty-body error answer. */
export const getUniversalChartData = async (q: UniversalChartQuery): Promise<UniversalChartResponse> => {
  const response = await axios.get<UniversalChartResponse | "">(UNIVERSAL_CHART_ENDPOINT, { params: params(q) });
  if (!response.data || typeof response.data !== "object" || !Array.isArray(response.data.lines)) {
    throw new Error(`No universal chart data for ${q.sensorId}`);
  }
  return response.data;
};

/** GET api/chart/universal-battery. Empty list when the layer has no battery column. */
export const getUniversalBatteryData = async (q: UniversalChartQuery): Promise<UniversalPoint[]> => {
  const response = await axios.get<UniversalPoint[] | "">(UNIVERSAL_BATTERY_ENDPOINT, { params: params(q) });
  return Array.isArray(response.data) ? response.data : [];
};

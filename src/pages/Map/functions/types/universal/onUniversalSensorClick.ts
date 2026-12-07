import type { UniversalChartDataItem } from "./createUniversalMarker";

/** Extra chart-page state for the universal chart (kept in the app's additionalChartData). */
export interface UniversalChartContext {
  markerId: string | number;
  layer: string;
}

export interface UniversalChartOpeners {
  setChartData: (data: never[]) => void;
  setAdditionalChartData: (data: UniversalChartContext) => void;
  setSiteId: (id: string) => void;
  setSiteName: (name: string) => void;
  setChartPageType: (type: "universal") => void;
  setPage: (page: number) => void;
}

/** Opens the universal chart page for one marker. The page loads its own data (by markerId). */
export const onUniversalSensorClick = (
  item: Pick<UniversalChartDataItem, "sensorId" | "mainId" | "name" | "layerName">,
  openers: UniversalChartOpeners,
) => {
  openers.setChartData([]);
  openers.setAdditionalChartData({ markerId: item.mainId, layer: item.layerName });
  openers.setSiteId(item.sensorId);
  openers.setSiteName(item.name);
  openers.setChartPageType("universal");
  openers.setPage(2);
};

import * as am5 from "@amcharts/amcharts5";
import * as am5xy from "@amcharts/amcharts5/xy";
import {checkOverlay} from "../../checkOverlay";
import { cleanUniversalColor, parseUniversalTime } from "../../../config/universalMarker";
import { formatUniversalValue, type UniversalChartDataItem } from "./createUniversalMarker";
import type { UniversalCustomOverlayInstance } from "../../../components/types/universal/UniversalCustomOverlay";

const toColor = (color: string | null | undefined, fallback: string) => am5.color(cleanUniversalColor(color, fallback));

const findRoot = (elementId: string) => am5.registry.rootElements.find((root) => root.dom?.id === elementId);

/** Disposes the sparkline drawn into elementId, if any. */
export const disposeUniversalSparkline = (elementId: string) => {
  findRoot(elementId)?.dispose();
};

/**
 * Draws (or redraws) the marker sparkline into the element with id item.id:
 * - D1 over the last chartHours hours in lineColor, Y axis scaled to the line only;
 * - background upperBgColor above / lowerBgColor below a 1px black divider at dividerValue.
 *   No divider → lowerBgColor everywhere. A divider outside the line's range is off the
 *   chart, and the whole area takes the color of the side the line is on;
 * - the latest value with unit on top when showLatestValue.
 * Returns the new root, or null when the element isn't in the page.
 */
export const drawUniversalSparkline = (item: UniversalChartDataItem): am5.Root | null => {
  const element = document.getElementById(item.id);
  if (!element) return null;
  disposeUniversalSparkline(item.id);

  const { marker } = item;
  const root = am5.Root.new(item.id);
  // No animation: the sparkline is redrawn on every refresh.
  root.setThemes([]);

  const chart = root.container.children.push(am5xy.XYChart.new(root, {
    panX: false,
    panY: false,
    paddingTop: 0,
    paddingLeft: 0,
    paddingRight: 0,
    paddingBottom: 0,
  }));
  chart.zoomOutButton.set("forceHidden", true);

  const xAxis = chart.xAxes.push(am5xy.DateAxis.new(root, {
    baseInterval: { timeUnit: "minute", count: 1 },
    renderer: am5xy.AxisRendererX.new(root, {}),
  }));
  xAxis.get("renderer").labels.template.set("forceHidden", true);
  xAxis.get("renderer").grid.template.set("forceHidden", true);

  // The Y scale is the line's own min/max (plus 5% so the stroke never sits on the plot edge),
  // set explicitly so the background ranges below have finite, known ends.
  const values = marker.chart
    .map((point) => point.value)
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  let lineMin = values.length ? Math.min(...values) : 0;
  let lineMax = values.length ? Math.max(...values) : 1;
  if (lineMin === lineMax) {
    lineMin -= 1;
    lineMax += 1;
  }
  const pad = (lineMax - lineMin) * 0.05;
  const axisMin = lineMin - pad;
  const axisMax = lineMax + pad;

  const yRenderer = am5xy.AxisRendererY.new(root, {});
  yRenderer.labels.template.set("forceHidden", true);
  yRenderer.grid.template.set("forceHidden", true);
  const yAxis = chart.yAxes.push(am5xy.ValueAxis.new(root, {
    min: axisMin,
    max: axisMax,
    strictMinMax: true,
    renderer: yRenderer,
  }));

  // Base fill = lowerBgColor; with a divider, an axis range paints the part above it upperBgColor.
  // A divider above the scale leaves everything lowerBgColor, one below it makes everything
  // upperBgColor; the black line is drawn only when the divider is inside the line's range.
  chart.plotContainer.get("background")?.setAll({
    stroke: am5.color(0x000000),
    strokeOpacity: 1,
    fill: toColor(marker.lowerBgColor, "#D4EDDA"),
    fillOpacity: 1,
  });

  const divider = marker.dividerValue
  if (divider !== null && divider !== undefined && Number.isFinite(divider)) {
    if (divider < axisMax) {
      const upperRange = yAxis.createAxisRange(yAxis.makeDataItem({
        value: Math.max(divider, axisMin),
        endValue: axisMax,
      }));
      upperRange.get("axisFill")?.setAll({
        fill: toColor(marker.upperBgColor, "#F8D7DA"),
        fillOpacity: 1,
        visible: true,
      });
    }

    if (divider >= lineMin && divider <= lineMax) {
      const dividerRange = yAxis.createAxisRange(yAxis.makeDataItem({ value: divider }));
      dividerRange.get("grid")?.setAll({
        forceHidden: false,
        visible: true,
        stroke: am5.color(0x000000),
        strokeOpacity: 1,
        strokeWidth: 1,
      });
    }
  }

  const series = chart.series.push(am5xy.LineSeries.new(root, {
    xAxis,
    yAxis,
    valueYField: "value",
    valueXField: "date",
    stroke: toColor(marker.lineColor, "#000000"),
  }));
  series.strokes.template.set("strokeWidth", 1.5);
  // Missing readings (value null) stay in the data so the line shows a gap there.
  series.data.setAll(marker.chart.map((point) => ({ date: parseUniversalTime(point.time), value: point.value })));

  const latest = marker.showLatestValue ? formatUniversalValue(marker) : null;
  if (latest) {
    const labelContainer = am5.Container.new(root, {
      layout: root.horizontalLayout,
      width: am5.percent(100),
      background: am5.Rectangle.new(root, {
        fill: am5.color(0xffffff),
        stroke: am5.color(0x000000),
        strokeWidth: 1,
      }),
    });
    labelContainer.children.push(am5.Label.new(root, {
      text: latest,
      fontSize: 14,
      fontWeight: "400",
      paddingTop: 0,
      paddingRight: 0,
      paddingBottom: 0,
      paddingLeft: 0,
    }));
    chart.topAxesContainer.children.push(labelContainer);
  }

  return root;
};

/** First draw, from useChartOverlays once the overlay's element is on the map. */
export const createUniversalChartForOverlay = async (
  chartData: UniversalChartDataItem,
  roots: Array<{ dispose: () => void }>,
  overlays: UniversalCustomOverlayInstance[]
): Promise<void> => {
  try {
    await checkOverlay(chartData.id, overlays as unknown as Parameters<typeof checkOverlay>[1])
    if (!document.getElementById(chartData.id)) return

    // Chart already drawn into a live element (overlays state changed for another marker).
    const existingRoot = findRoot(chartData.id)
    if (existingRoot && document.body.contains(existingRoot.dom)) {
      overlays.filter((o) => o.chartData.mainId === chartData.mainId).forEach((o) => o.markDrawn())
      return
    }

    const root = drawUniversalSparkline(chartData)
    if (root) roots.push(root)
    overlays.filter((o) => o.chartData.mainId === chartData.mainId).forEach((o) => o.markDrawn())
  } catch (error) {
    console.error(`Error creating universal chart for ${chartData.id}:`, error)
  }
}

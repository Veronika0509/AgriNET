import * as am5 from "@amcharts/amcharts5"
import am5themes_Animated from "@amcharts/amcharts5/themes/Animated"
import * as am5xy from "@amcharts/amcharts5/xy"
import { getZoomMode } from "../../zoomModeStore"
import { applyLegendFont } from "../../legendFont"
import { drawChartComments, onChartClickForComment, type ChartComment } from "../../drawChartComments"
import { cleanUniversalColor, isDarkUniversalColor, parseUniversalTime, type UniversalChartResponse } from "../../../../Map/config/universalMarker"

export const UNIVERSAL_CHART_DIV_ID = "universalChartDiv"

/** The chart's normal series colors, used when a line's color is null. */
const PALETTE = ["#000000", "#1f77b4", "#ff7f0e", "#2ca02c"]

interface RootRef {
  current: am5.Root | null
}

/** Comments on the chart, as on the other data charts. */
export interface UniversalChartComments {
  comments: ChartComment[]
  show: boolean
  /** "Add Comment" is on: a click on the chart picks the comment's time. */
  adding: boolean
  onPickDate: (date: Date) => void
  onChanged: () => Promise<void> | void
  userId: string | number
}

/** Legend/axis label for a line, e.g. "D2 (%)". */
export const universalLineLabel = (line: { key: string; unit: string }) =>
  line.unit ? `${line.key.toUpperCase()} (${line.unit})` : line.key.toUpperCase()

const round = (value: number) => Math.round(value * 100) / 100

/**
 * Universal chart page chart (spec "Chart page rules"):
 * - one line per entry in `lines`, each on its own value axis (own min/max), labeled with its unit;
 * - a black divider line at dividerValue on D1's scale, labeled "<value> <dividerLabel>";
 * - a legend that turns lines off/on; a hidden line's axis is hidden too, so the chart
 *   rescales to the lines still shown;
 * - a cursor ruler with the time and every visible line's value;
 * - background chartBgColor; null values leave gaps.
 * `hiddenKeys` keeps lines the user turned off hidden across redraws (date range changes).
 */
export const createUniversalChart = (
  data: UniversalChartResponse,
  root: RootRef,
  isMobile: boolean,
  hiddenKeys: Set<string>,
  onVisibilityChange: (key: string, visible: boolean) => void,
  comments?: UniversalChartComments,
) => {
  if (root.current) {
    root.current.dispose()
    root.current = null
  }
  if (!document.getElementById(UNIVERSAL_CHART_DIV_ID)) return

  const r = am5.Root.new(UNIVERSAL_CHART_DIV_ID)
  root.current = r

  const background = cleanUniversalColor(data.chartBgColor, "#FFFFFF")
  // On a dark chartBgColor the plain labels (dates, legend, grid) switch to white.
  const textColor = am5.color(isDarkUniversalColor(background) ? 0xffffff : 0x000000)

  const theme = am5.Theme.new(r)
  theme.rule("Label").setAll({ fill: textColor })
  theme.rule("Grid").setAll({ stroke: textColor })
  theme.rule("AxisLabel", ["minor"]).setAll({ dy: 1 })
  theme.rule("Grid", ["x"]).setAll({ strokeOpacity: 0.05 })
  theme.rule("Grid", ["x", "minor"]).setAll({ strokeOpacity: 0.05 })
  r.setThemes([am5themes_Animated.new(r), theme])

  const chart = r.container.children.push(
    am5xy.XYChart.new(r, {
      wheelY: getZoomMode() ? "zoomX" : "none",
      // Same as the other data charts: every line's tooltip shows on the ruler.
      maxTooltipDistance: undefined,
      layout: r.verticalLayout,
      paddingLeft: 0,
      paddingTop: 20,
      paddingRight: 0,
      paddingBottom: 0,
    }),
  )

  const xAxis = chart.xAxes.push(
    am5xy.DateAxis.new(r, {
      maxDeviation: 0.2,
      baseInterval: { timeUnit: "minute", count: 1 },
      renderer: am5xy.AxisRendererX.new(r, { opposite: true, minorGridEnabled: true }),
    }),
  )

  const lines = data.lines ?? []
  const allSeries: { key: string; series: am5xy.LineSeries; axis: am5xy.ValueAxis<am5xy.AxisRenderer> }[] = []
  let dividerSeries: am5xy.LineSeries | null = null

  lines.forEach((line, index) => {
    const color = am5.color(cleanUniversalColor(line.color, PALETTE[index % PALETTE.length]))
    const label = universalLineLabel(line)

    // Own scale per line: D1/D3 on the left, D2/D4 on the right.
    // On a phone the axes are compact (smaller labels, fewer of them, no rotated title: the
    // colored labels and the legend say which line an axis belongs to), so the plot keeps its width.
    const renderer = am5xy.AxisRendererY.new(r, {
      opposite: index % 2 === 1,
      ...(isMobile ? { minGridDistance: 40 } : {}),
    })
    renderer.labels.template.setAll({
      fill: color,
      ...(isMobile ? { fontSize: 11, paddingLeft: 2, paddingRight: 2 } : {}),
    })
    renderer.grid.template.set("forceHidden", index !== 0)
    const yAxis = chart.yAxes.push(
      am5xy.ValueAxis.new(r, { renderer, extraMin: 0.05, extraMax: 0.05 }),
    )
    if (!isMobile) {
      const title = am5.Label.new(r, {
        text: label,
        rotation: -90,
        y: am5.p50,
        centerX: am5.p50,
        fill: color,
        fontWeight: "500",
      })
      if (index % 2 === 1) yAxis.children.push(title)
      else yAxis.children.unshift(title)
    }

    const tooltip = am5.Tooltip.new(r, {
      pointerOrientation: "horizontal",
      getFillFromSprite: false,
      labelText: `{valueX.formatDate('yyyy-MM-dd HH:mm')}\n[bold]${label} - {valueY}`,
    })
    tooltip.get("background")?.setAll({ fill: color, fillOpacity: 0.9 })
    tooltip.label.setAll({
      fill: am5.color(0xffffff),
      // Phone: smaller tooltips, so the ruler's three or four boxes don't cover the chart.
      ...(isMobile ? { fontSize: 11, paddingTop: 3, paddingBottom: 3, paddingLeft: 5, paddingRight: 5 } : {}),
    })

    const series = chart.series.push(
      am5xy.LineSeries.new(r, {
        name: label,
        xAxis,
        yAxis,
        valueYField: "value",
        valueXField: "date",
        legendValueText: "{valueY}",
        stroke: color,
        fill: color,
        tooltip,
        snapTooltip: true,
        // A missing reading (null) leaves a gap in the line. Only nulls: readings come every
        // ~20 min, so the time-based auto gap (autoGapCount × 1 min base interval) must not split it.
        connect: false,
        autoGapCount: Number.MAX_SAFE_INTEGER,
      }),
    )
    series.strokes.template.setAll({ strokeWidth: 2 })
    series.data.setAll(
      line.data.map((point) => ({
        date: parseUniversalTime(point.time),
        value: point.value === null || point.value === undefined ? null : round(point.value),
      })),
    )
    allSeries.push({ key: line.key, series, axis: yAxis })

    // Divider: a black line at dividerValue on D1's scale. Drawn as its own series so D1's
    // axis always stretches to include it (an axis range alone could fall off the chart).
    if (index === 0 && data.dividerValue !== null && data.dividerValue !== undefined && line.data.length > 0) {
      const first = parseUniversalTime(line.data[0].time)
      const last = parseUniversalTime(line.data[line.data.length - 1].time)
      // Divider in the text color so it shows on a dark background too.
    dividerSeries = chart.series.push(
        am5xy.LineSeries.new(r, {
          name: "divider",
          xAxis,
          yAxis,
          valueYField: "value",
          valueXField: "date",
          stroke: textColor,
        }),
      )
      dividerSeries.strokes.template.setAll({ strokeWidth: 1 })
      const dividerText = `${data.dividerValue} ${data.dividerLabel ?? ""}`.trim()
      dividerSeries.bullets.push((bulletRoot, _series, dataItem) => {
        if ((dataItem.dataContext as { labelled?: boolean }).labelled !== true) return undefined
        return am5.Bullet.new(bulletRoot, {
          locationX: 0,
          sprite: am5.Label.new(bulletRoot, {
            text: dividerText,
            fontSize: 12,
            fontWeight: "600",
            centerX: am5.p100,
            centerY: am5.p100,
            dx: -4,
            fill: am5.color(0x000000),
            background: am5.RoundedRectangle.new(bulletRoot, { fill: am5.color(0xffffff), fillOpacity: 0.8 }),
          }),
        })
      })
      dividerSeries.data.setAll([
        { date: first, value: data.dividerValue },
        { date: last, value: data.dividerValue, labelled: true },
      ])
    }
  })

  // Lines the user turned off before this redraw start hidden, axis included.
  allSeries.forEach(({ key, series, axis }) => {
    if (!hiddenKeys.has(key)) return
    series.hide(0)
    axis.hide(0)
    if (key === "d1") dividerSeries?.hide(0)
  })

  // Rescale: a line that is turned off takes its axis (and, for D1, the divider) with it.
  // Attached after the initial state so it only reacts to the user's legend taps.
  allSeries.forEach(({ key, series, axis }) => {
    series.on("visible", (visible) => {
      if (visible) {
        axis.show()
        if (key === "d1") dividerSeries?.show()
      } else {
        axis.hide()
        if (key === "d1") dividerSeries?.hide()
      }
      onVisibilityChange(key, Boolean(visible))
    })
  })

  // Cursor ruler: time + value of every visible line.
  const cursor = chart.set("cursor", am5xy.XYCursor.new(r, { behavior: getZoomMode() ? "zoomX" : "none", xAxis }))
  cursor.selection.setAll({ fill: am5.color(0xff0000), fillOpacity: 0.2 })
  cursor.lineX.setAll({ stroke: am5.color(0xff0000), strokeWidth: 1, strokeDasharray: [] })
  cursor.lineY.set("visible", false)

  const firstSeries = allSeries[0]?.series
  if (comments && firstSeries) {
    if (comments.adding) onChartClickForComment(chart, xAxis, comments.onPickDate)
    if (comments.show && comments.comments.length > 0) {
      drawChartComments({
        root: r,
        chart,
        xAxis,
        cursor,
        series: firstSeries,
        comments: comments.comments,
        userId: comments.userId,
        onChanged: comments.onChanged,
      })
    }
  }

  // Background: one color for the whole chart (the page around it uses the same color).
  r.container.set("background", am5.Rectangle.new(r, { fill: am5.color(background), fillOpacity: 1 }))

  const legend = chart.children.push(
    am5.Legend.new(r, {
      centerX: am5.percent(50),
      x: am5.percent(50),
      // Phone: up to three lines fit on one row; four go 2 × 2.
      layout: isMobile && allSeries.length > 3
        ? am5.GridLayout.new(r, { maxColumns: 2, fixedWidthGrid: true })
        : r.horizontalLayout,
      marginTop: 15,
      // Room under the legend for the amCharts logo (bottom-left corner), so they don't overlap.
      marginBottom: isMobile ? 22 : 0,
    }),
  )
  applyLegendFont(legend)
  // Phone: no value column next to each entry (it reserves width and pushes the legend off
  // screen); the ruler's tooltips already show every line's value.
  if (isMobile) legend.valueLabels.template.set("forceHidden", true)
  // Tapping an entry toggles its line (amCharts' default), which triggers the axis handling above.
  legend.data.setAll(allSeries.map((s) => s.series))

  chart.appear(600, 100)
}

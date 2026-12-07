import * as am5 from "@amcharts/amcharts5"
import * as am5xy from "@amcharts/amcharts5/xy"
import { updateCommentDate } from "../components/AddComment/data/updateCommentDate"
import { removeComment } from "../components/AddComment/data/removeComment"
import { getZoomMode } from "./zoomModeStore"

/** One comment from GET api/chart/comments. */
export interface ChartComment {
  id: number | string
  key: string
  text: string
  color_id?: number | null
  [key: string]: unknown
}

/** Comment categories, in the order of color_id (1-based); same list as the other data charts. */
export const COMMENT_COLORS: Record<string, string> = {
  Advisory: "F08080",
  "Plant Health": "90EE90",
  Weather: "ADD8E6",
  Irrigation: "F0F8FF",
  "Growth Stage": "A9A9A9",
  "Chemical App": "8FBC8F",
  Pest: "DB7093",
  Foliage: "9370DB",
  "Soil Type": "778899",
  Other: "20B2AA",
  Percolation: "F0F8FF",
  "Root Uptake": "9F7D4C",
  "Hands-on": "C05339",
  "Pressure Bomb": "F0A6B4",
  AutoWATER: "04F3FC",
  Installation: "FFFFFF",
}

const ICON_DRAG = "https://img.icons8.com/?size=100&id=98070&format=png&color=000000"
const ICON_CLOSE = "https://img.icons8.com/?size=100&id=8112&format=png&color=000000"
const ICON_LOADING = "https://img.icons8.com/ios/50/000000/loading.png"

interface DrawChartCommentsOptions {
  root: am5.Root
  chart: am5xy.XYChart
  xAxis: am5xy.DateAxis<am5xy.AxisRenderer>
  cursor: am5xy.XYCursor
  /** Comments are placed once this series has its data. */
  series: am5xy.XYSeries
  comments: ChartComment[]
  userId: string | number
  /** Reload the comments after one was moved or deleted. */
  onChanged: () => Promise<void> | void
}

/**
 * Comment flags on a data chart, as on the Temp RH chart: a colored line at the comment's time with
 * a label on top that can be dragged to a new time or deleted. Labels are stacked so they don't overlap.
 */
export const drawChartComments = ({ root, chart, xAxis, cursor, series, comments, userId, onChanged }: DrawChartCommentsOptions) => {
  const colorNames = Object.keys(COMMENT_COLORS)
  const categoryOf = (comment: ChartComment) => (comment.color_id ? colorNames[comment.color_id - 1] : undefined)
  const labelText = (time: string, comment: ChartComment) =>
    `${time}\n${categoryOf(comment) ? `${categoryOf(comment)}\n` : ""}${comment.text}`

  const labels: am5.Label[] = []

  const positionLabels = () => {
    const items = labels
      .map((label) => {
        const parent = label.parent as am5.Container | undefined
        return parent ? { parent, x: parent.x(), width: parent.width(), height: parent.height(), dy: 4 } : null
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => a.x - b.x)

    items.forEach((item) => item.parent.set("dy", 4))
    items.forEach((current, i) => {
      let overlap = true
      while (overlap) {
        overlap = false
        for (let j = 0; j < i; j++) {
          const other = items[j]
          const separate =
            current.x + current.width < other.x ||
            other.x + other.width < current.x ||
            current.dy - 4 + current.height < other.dy - 4 ||
            other.dy - 4 + other.height < current.dy - 4
          if (!separate) {
            overlap = true
            current.dy = Math.max(current.dy, other.dy + other.height + 5)
          }
        }
        if (overlap) current.parent.set("dy", current.dy)
      }
    })
  }

  const spin = (picture: am5.Picture | undefined, dx: number) => {
    picture?.set("src", ICON_LOADING)
    const x = picture?.get("x") || 0
    const y = picture?.get("y") || 0
    const animation = picture?.animate({ key: "rotation", from: 0, to: 360, duration: 1000, loops: Number.POSITIVE_INFINITY, easing: am5.ease.linear })
    picture?.on("rotation", () => {
      picture.set("x", x)
      picture.set("y", y)
      picture.set("dx", dx)
      picture.set("dy", 7)
    })
    return (src: string) => {
      animation?.stop()
      picture?.set("src", src)
      picture?.set("rotation", 0)
    }
  }

  const iconButton = (parent: am5.Container, src: string, cursorStyle: string, marginLeft = 0) => {
    const button = parent.children.push(
      am5.Button.new(root, {
        width: 20,
        height: 20,
        cursorOverStyle: cursorStyle,
        background: am5.Rectangle.new(root, { fill: am5.color(0xffffff), fillOpacity: 0 }),
      }),
    )
    button.children.push(am5.Picture.new(root, { src, width: 12, height: 12, centerX: am5.p50, centerY: am5.p50, marginLeft }))
    return button
  }

  comments.forEach((comment) => {
    const color = am5.color(`#${(comment.color_id && COMMENT_COLORS[categoryOf(comment) ?? ""]) || "FBFFA6"}`)
    const rangeDataItem = xAxis.makeDataItem({})
    xAxis.createAxisRange(rangeDataItem)

    let dragging = false
    const container = am5.Container.new(root, { centerX: am5.p50, draggable: true, layout: root.verticalLayout, dy: 4 })
    container.adapters.add("y", () => 0)
    container.adapters.add("x", (x) => Math.max(0, Math.min(chart.plotContainer.width(), Number(x) || 0)))
    container.set("background", am5.RoundedRectangle.new(root, { fill: color }))
    xAxis.topGridContainer.children.push(container)
    rangeDataItem.set("bullet", am5xy.AxisBullet.new(root, { sprite: container }))
    rangeDataItem.get("grid")?.setAll({ strokeOpacity: 1, visible: true, stroke: color, strokeWidth: 6, location: 0 })

    const label = container.children.push(
      am5.Label.new(root, {
        text: labelText(comment.key, comment),
        fill: am5.color(0x000000),
        maxWidth: 130,
        oversizedBehavior: "wrap",
        fontSize: 12,
        paddingTop: 4,
        paddingLeft: 5,
        paddingRight: 5,
        centerX: am5.p50,
      }),
    )
    labels.push(label)

    const buttons = label.children.push(
      am5.Container.new(root, { layout: root.horizontalLayout, x: am5.p100, y: 0, centerX: am5.p100, paddingTop: 3, paddingRight: 3 }),
    )
    const dragButton = iconButton(buttons, ICON_DRAG, "ew-resize", 3)
    const closeButton = iconButton(buttons, ICON_CLOSE, "pointer")

    const updateLabel = (value?: number) => {
      const position = xAxis.toAxisPosition(container.x() / chart.plotContainer.width())
      const time = value ?? xAxis.positionToValue(position)
      label.set("text", labelText(root.dateFormatter.format(new Date(time), "yyyy-MM-dd HH:mm"), comment))
      rangeDataItem.set("value", time)
    }

    container.events.on("pointerdown", () => container.set("draggable", dragging))
    container.events.on("dragged", () => {
      updateLabel()
      cursor.set("behavior", "none")
    })
    container.events.on("dragstop", () => {
      const done = spin(dragButton.children.getIndex(0) as am5.Picture | undefined, 20)
      dragging = false
      cursor.set("behavior", getZoomMode() ? "zoomX" : "none")
      const position = xAxis.toAxisPosition(container.x() / chart.plotContainer.width())
      const newDate = root.dateFormatter.format(new Date(xAxis.positionToValue(position)), "yyyy-MM-dd HH:mm")
      new Promise((resolve) => updateCommentDate(comment.id as never, newDate, userId as never, resolve as never))
        .then(async () => {
          await onChanged()
          done(ICON_DRAG)
        })
    })
    dragButton.events.on("pointerdown", () => {
      dragging = true
    })

    closeButton.events.on("click", () => {
      if (!window.confirm("Are you sure want to delete this message?")) return
      const done = spin(closeButton.children.getIndex(0) as am5.Picture | undefined, 17)
      new Promise((resolve) => removeComment(comment.id as never, userId as never, resolve as never))
        .then(async () => {
          await onChanged()
          done(ICON_CLOSE)
          const index = labels.indexOf(label)
          if (index > -1) labels.splice(index, 1)
          label.dispose()
          rangeDataItem.dispose()
          if (labels.length > 0) setTimeout(positionLabels, 100)
        })
    })

    series.events.on("datavalidated", () => {
      // Comment times are in the unit's local time, like the chart data ("yyyy-MM-dd HH:mm").
      const time = new Date(comment.key.replace(" ", "T")).getTime()
      rangeDataItem.set("value", time)
      updateLabel(time)
    })
  })

  xAxis.onPrivate("selectionMax", () => {
    if (labels.length > 0) setTimeout(positionLabels, 100)
  })
  root.events.on("frameended", positionLabels)
}

/** Click on the plot while "Add Comment" is on: report the clicked time. */
export const onChartClickForComment = (
  chart: am5xy.XYChart,
  xAxis: am5xy.DateAxis<am5xy.AxisRenderer>,
  onPick: (date: Date) => void,
) => {
  chart.events.on("click", (ev) => {
    const position = xAxis.toAxisPosition(ev.point.x / chart.plotContainer.width())
    onPick(xAxis.positionToDate(position))
  })
}

import { getUniversalChartData, type UniversalChartQuery } from "../../../data/types/universal/getUniversalChartData"
import { formatDate } from "../../formatDate"
import { parseUniversalTime, type UniversalChartResponse } from "../../../../Map/config/universalMarker"
import { universalLineLabel } from "./createUniversalChart"

const DAY_MS = 24 * 60 * 60 * 1000

type ExportQuery = Pick<UniversalChartQuery, "sensorId" | "markerId" | "userId">

/** Rows between from and to (both inclusive), oldest first, as text with the given separator. */
export const buildUniversalExport = (data: UniversalChartResponse, from: Date, to: Date, separator: string): string => {
  const lines = data.lines ?? []
  const quote = (value: string) => (separator === "," && /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value)
  const header = ["Unit", "Time", ...lines.map(universalLineLabel)].map(quote).join(separator)
  const rows = (lines[0]?.data ?? [])
    .map((point, index) => ({ time: point.time, ms: parseUniversalTime(point.time), index }))
    .filter(({ ms }) => ms >= from.getTime() && ms <= to.getTime())
    .map(({ time, index }) =>
      [String(data.sensorId), time, ...lines.map((line) => {
        const value = line.data[index]?.value
        return value === null || value === undefined ? "" : String(value)
      })].map(quote).join(separator),
    )
  return [header, ...rows].join("\r\n") + "\r\n"
}

/** Saves the text as a file: the share sheet where the browser offers it with files (phones), else a download. */
const saveFile = async (text: string, fileName: string, mime: string) => {
  const file = new File([text], fileName, { type: mime })
  const nav = navigator as Navigator & { canShare?: (data: { files: File[] }) => boolean }
  const isTouch = window.matchMedia?.("(pointer: coarse)").matches
  if (isTouch && nav.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: fileName })
      return
    } catch (error) {
      if ((error as Error)?.name === "AbortError") return
    }
  }
  const url = URL.createObjectURL(file)
  const link = document.createElement("a")
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/**
 * Export for a universal chart. The server's api/chart/export has no universal chartCode, so the
 * readings are loaded from api/chart/universal for the chosen range and written by the app.
 */
export const exportUniversalData = async (query: ExportQuery, fromIso: string, toIso: string, format: "csv" | "tab") => {
  const from = new Date(fromIso)
  const to = new Date(toIso)
  const fromDay = new Date(from).setHours(0, 0, 0, 0)
  const toDay = new Date(to).setHours(0, 0, 0, 0)
  const days = Math.max(1, Math.round((toDay - fromDay) / DAY_MS) + 1)
  // endDate is exclusive on the server, so ask for the day after the last one.
  const data = await getUniversalChartData({ ...query, days, endDate: formatDate(new Date(toDay + DAY_MS)) })

  const separator = format === "csv" ? "," : "\t"
  const text = buildUniversalExport(data, from, to, separator)
  const safe = (value: string) => value.replace(/[^\w.-]+/g, "_")
  const fileName = `${safe(String(data.sensorId))}_${safe(data.layer || "universal")}_${formatDate(from)}_${formatDate(to)}.${format === "csv" ? "csv" : "txt"}`
  await saveFile(text, fileName, format === "csv" ? "text/csv" : "text/tab-separated-values")
}

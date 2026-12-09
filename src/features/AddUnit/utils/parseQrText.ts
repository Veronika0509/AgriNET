/**
 * Reads the text of an AgriNET station label QR code ("Add Unit and QR Scan" guide, Dec 2026).
 *
 * Format: `field=value` pairs separated by commas, e.g.
 *   sensorid=ANM09998, state=DT, locall=SoilTemp, Dealer=AgriNET, SensorCount=06, ...
 *   SID=ANM00000, LY=Moist5, SiN=QR Test, SC=2, SG=Lemon, MaV=40, MiV=10; ignored
 *
 * Rules (same as the old app, so labels already in the field keep working):
 * - a leading word "AgriNET" is removed;
 * - the text is cut at the first ";";
 * - split on ","; a part without exactly one "=" is skipped;
 * - spaces and commas are trimmed from both sides of names and values;
 * - field names are case-sensitive: long name, other accepted spellings, or short name;
 * - any other name is kept as a custom field (the server writes it to the TSGmarkers column
 *   of that name).
 */

export interface QrBudgetLines {
  min?: number
  max?: number
  line1Value?: number
  line2Value?: number
  line3Value?: number
  line4Value?: number
  line1Label?: string
  line2Label?: string
  line3Label?: string
  line4Label?: string
}

export interface ParsedQr {
  sensorId?: string
  layer?: string
  siteGroup?: string
  sensorCount?: number
  siteName?: string
  sensorName?: string
  rawMetric?: number
  displayMetric?: number
  installDate?: string
  timezone?: string
  datasource?: number
  budgetLines: QrBudgetLines
  customFields: Record<string, string>
}

type Field =
  | "sensorId"
  | "layer"
  | "siteGroup"
  | "sensorCount"
  | "siteName"
  | "sensorName"
  | "rawMetric"
  | "displayMetric"
  | "installDate"
  | "timezone"
  | "datasource"
  | "Dealer"
  | keyof QrBudgetLines

/** Every accepted spelling (case-sensitive) → the field it fills. */
const FIELD_NAMES: Record<string, Field> = {
  sensor_id: "sensorId", sensorid: "sensorId", SID: "sensorId",
  layer: "layer", locall: "layer", LY: "layer",
  // "siteGroup" (small s) is on real labels; the guide (note 1) says to treat it exactly like SG.
  site_group: "siteGroup", SiteGroup: "siteGroup", siteGroup: "siteGroup", SG: "siteGroup",
  sensor_count: "sensorCount", SensorCount: "sensorCount", SC: "sensorCount",
  site_name: "siteName", address: "siteName", SiN: "siteName",
  sensor_name: "sensorName", fieldname: "sensorName", SeN: "sensorName",
  raw_metric: "rawMetric", RM: "rawMetric",
  display_metric: "displayMetric", DM: "displayMetric",
  install_date: "installDate",
  timezone: "timezone",
  datasource: "datasource", data_source_id: "datasource",
  max_value: "max", MaV: "max",
  min_value: "min", MiV: "min",
  line1_value: "line1Value", L1V: "line1Value",
  line2_value: "line2Value", L2V: "line2Value",
  line3_value: "line3Value", L3V: "line3Value",
  line4_value: "line4Value", L4V: "line4Value",
  line1_label: "line1Label", L1L: "line1Label",
  line2_label: "line2Label", L2L: "line2Label",
  line3_label: "line3Label", L3L: "line3Label",
  line4_label: "line4Label", L4L: "line4Label",
  Dealer: "Dealer", DL: "Dealer",
}

const trimField = (text: string) => text.replace(/^[\s,]+|[\s,]+$/g, "")

const toNumber = (value: string): number | undefined => {
  const n = Number(value)
  return value !== "" && Number.isFinite(n) ? n : undefined
}

export const parseQrText = (text: string): ParsedQr => {
  const result: ParsedQr = { budgetLines: {}, customFields: {} }

  // Only a leading "AgriNET" is the label's prefix: "Dealer=AgriNET" is a real value.
  let body = text.replace(/^\s*AgriNET\b/, "")
  const semicolon = body.indexOf(";")
  if (semicolon >= 0) body = body.slice(0, semicolon)

  for (const part of body.split(",")) {
    const pieces = part.split("=")
    if (pieces.length !== 2) continue
    const name = trimField(pieces[0])
    const value = trimField(pieces[1])
    if (!name) continue

    const field = FIELD_NAMES[name]
    if (!field) {
      result.customFields[name] = value
      continue
    }
    if (value === "") continue

    switch (field) {
      case "Dealer":
        result.customFields.Dealer = value
        break
      case "sensorCount": {
        const count = Number.parseInt(value, 10) // "06" reads as 6
        if (Number.isFinite(count)) result.sensorCount = count
        break
      }
      case "rawMetric":
      case "displayMetric":
        result[field] = value === "1" ? 1 : 0
        break
      case "installDate":
        if (/^\d{4}-\d{2}-\d{2}$/.test(value)) result.installDate = value
        break
      case "datasource": {
        const id = Number.parseInt(value, 10)
        if (Number.isFinite(id)) result.datasource = id
        break
      }
      case "min":
      case "max":
      case "line1Value":
      case "line2Value":
      case "line3Value":
      case "line4Value": {
        const n = toNumber(value)
        if (n !== undefined) result.budgetLines[field] = n
        break
      }
      case "line1Label":
      case "line2Label":
      case "line3Label":
      case "line4Label":
        result.budgetLines[field] = value
        break
      default:
        result[field] = value
    }
  }

  return result
}

/**
 * The layer a scanned label means, as named in the Layer list: any "Moist…" is Moist, the rest is
 * matched to the loaded layers ignoring case ("SoilTemp" is listed as "TempRH"). Unknown layers
 * come back as typed (the caller adds them to the list).
 */
export const resolveQrLayer = (qrLayer: string, layerNames: string[]): string => {
  if (qrLayer.startsWith("Moist")) return "Moist"
  const wanted = qrLayer.toLowerCase() === "soiltemp" ? "tempRH" : qrLayer
  return layerNames.find((name) => name.toLowerCase() === wanted.toLowerCase()) ?? qrLayer
}

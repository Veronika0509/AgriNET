import type { Site, UserId } from "../../../types"
import type { FormErrors, NewLayerConfigData } from "../types"
import axios from "axios"
import { getSiteList } from "../../../pages/Map/data/getSiteList"

/** Body of POST api/add-unit (guide "Add Unit and QR Scan", Dec 2026). */
export interface UnitData {
  name: string
  lat: number
  lng: number
  site: string
  sensorId: string
  layer: string
  sensorCount: number
  userId: UserId
  siteGroup: string
  datasource: number | null
  customFields: { [key: string]: any }
  budgetLines: { [key: string]: any }
  rawMetric: number
  displayMetric: number
  installDate: string
  timezone: string
  warnIfSensorIdExist: boolean
  askOverrideInstallDate: boolean
  newLayerConfig: NewLayerConfigData | null
  pictureBase64: string | null
  requestHardware: boolean
}

interface AddUnitResponse {
  success: boolean
  error?: string | null
  askOverrideInstallDate?: boolean
  userNotInSiteGroup?: boolean
  sensorIdExistWarn?: boolean
  sensorIdExistOnLayer?: string | string[] | null
  installDate?: string | null
}

export interface CreateUnitOptions {
  // Form state
  unitName: string
  unitLatitude: string
  unitLongitude: string
  selectedSite: string
  selectedSiteGroup: string
  selectedLayer: string
  fullSensorId: string
  moistLevel?: number
  requestHardware: boolean

  // QR state
  isQRScanned: boolean
  scannedSensorId: string
  qrTimezone: string
  qrCustomFields: { [key: string]: any }
  qrBudgetLines: { [key: string]: any }
  qrRawMetric: number
  qrDisplayMetric: number
  qrSensorCount?: number
  qrInstallDate?: string
  qrDatasource?: number
  newLayerConfigData?: NewLayerConfigData

  // Station photo (data:image/jpeg;base64,...) or null
  pictureBase64: string | null
  // The user's site groups (for the "no access to the Site Group" answer)
  siteGroupNames: string[]
  setIsSaving: (saving: boolean) => void
  // Clears what lives outside the form hook: QR extras, GPS lock, photo
  onFormReset: () => void

  // Props
  userId: UserId
  siteList: Site[]
  setSiteList: React.Dispatch<React.SetStateAction<Site[]>>

  // State setters for form clearing
  setUnitName: (name: string) => void
  setSensorId: (id: string) => void
  setSensorPrefix: (prefix: string) => void
  setSelectedLayer: (layer: string) => void
  setSelectedSiteGroup: (group: string) => void
  setMoistLevel: (level: number | undefined) => void
  setRequestHardware: (request: boolean) => void
  setFormErrors: React.Dispatch<React.SetStateAction<FormErrors>>
  setIsQRScanned: (scanned: boolean) => void
  setScannedSensorId: (id: string) => void
  setQrTimezone: (timezone: string) => void
  setQrCustomFields: (fields: { [key: string]: any }) => void
  setQrBudgetLines: (lines: { [key: string]: any }) => void
  setQrRawMetric: (metric: number) => void
  setQrDisplayMetric: (metric: number) => void
  setNewLayerConfigData: (data: NewLayerConfigData | undefined) => void
  setSiteGroupError: (error: { invalidGroup: string; correctGroups: string[] } | null) => void
  setTempLayerName: (name: string | undefined) => void

  // Map markers state
  markers: any[]
  setMarkers: React.Dispatch<React.SetStateAction<any[]>>
  setShowQRScanner: (show: boolean) => void
  setActiveTab: (tab: string) => void
  setNavigationHistory: React.Dispatch<React.SetStateAction<string[]>>

  // Alert functions
  presentAlert: (options: any) => void

  // Validation function
  validateSensorId: (sensorId: string) => { isValid: boolean; message?: string }
}

/**
 * Clears all form fields after successful unit creation
 */
export const clearFormFields = (options: Omit<CreateUnitOptions, "markers" | "validateSensorId">) => {
  const {
    setUnitName,
    setSensorId,
    setSensorPrefix,
    setSelectedLayer,
    setMoistLevel,
    setRequestHardware,
    setFormErrors,
    setIsQRScanned,
    setScannedSensorId,
    setQrTimezone,
    setQrCustomFields,
    setQrBudgetLines,
    setQrRawMetric,
    setQrDisplayMetric,
    setNewLayerConfigData,
    setTempLayerName,
    onFormReset,
  } = options

  // Clear text inputs
  setUnitName("")
  setSensorId("")
  setSensorPrefix("")

  // DON'T clear coordinate inputs - they show the map center position

  // Clear selectors (the Site Group stays: the next unit usually goes to the same group)
  setSelectedLayer("")

  // Clear other form fields
  setMoistLevel(undefined)
  setRequestHardware(false)

  // Clear form errors
  setFormErrors({
    site: false,
    siteGroup: false,
    unitName: false,
    latitude: false,
    longitude: false,
    sensor: false,
    layer: false,
  })

  // Reset QR-related states
  setIsQRScanned(false)
  setScannedSensorId("")
  setQrTimezone("")
  setQrCustomFields({})
  setQrBudgetLines({})
  setQrRawMetric(0)
  setQrDisplayMetric(0)

  // Clear new layer config and temp layer name
  setNewLayerConfigData(undefined)
  setTempLayerName(undefined)

  onFormReset()
}

/**
 * Reloads site list and clears map markers
 */
export const reloadAndLogChanges = async (options: {
  userId: UserId
  markers: any[]
  setMarkers: React.Dispatch<React.SetStateAction<any[]>>
  setSiteList: React.Dispatch<React.SetStateAction<Site[]>>
  siteList: Site[]
  fullSensorId: string
  oldSiteList: any[]
}) => {
  const { userId, markers, setMarkers, setSiteList, fullSensorId, oldSiteList } = options

  // Fetch fresh site list data
  const sites = await getSiteList(userId)

  // Check if API call was successful
  if ("success" in sites && sites.success === false) {
    console.error("Failed to reload site list:", sites.error)
    return
  }

  // Compare against the freshly fetched list, not the stale `siteList` argument (the list
  // from BEFORE the new unit was added).
  const freshSiteList = sites.data as any[]

  // Clear existing markers
  markers.forEach((marker: any) => {
    if (marker && marker.setMap) {
      marker.setMap(null)
    }
    if (marker && marker.infoWindow) {
      marker.infoWindow.close()
    }
  })
  setMarkers([])

  // Update site list with fresh data
  setSiteList(sites.data)

  // Compare old and new site lists
  const newSites = freshSiteList.filter((newSite: any) => !oldSiteList.some((oldSite: any) => oldSite.id === newSite.id))
  if (newSites.length > 0) {
  }

  const removedSites = oldSiteList.filter((oldSite: any) => !freshSiteList.some((newSite: any) => newSite.id === oldSite.id))
  if (removedSites.length > 0) {
  }

  // Check for modified sites
  freshSiteList.forEach((newSite: any) => {
    const oldSite = oldSiteList.find((old: any) => old.id === newSite.id)
    if (oldSite) {
      const oldLayers = oldSite.layers || []
      const newLayers = newSite.layers || []

      if (oldLayers.length !== newLayers.length) {
      }

      // Check each layer for new markers
      newLayers.forEach((newLayer: any) => {
        const oldLayer = oldLayers.find((old: any) => old.name === newLayer.name)

        if (oldLayer) {
          const oldMarkers = oldLayer.markers || []
          const newMarkers = newLayer.markers || []

          if (oldMarkers.length !== newMarkers.length) {
            // Markers have changed
          }
        }
      })
    }
  })

  // Search for the new unit
  freshSiteList.forEach((site: any) => {
    if (site.layers) {
      site.layers.forEach((layer: any) => {
        if (layer.markers) {
          const foundMarker = layer.markers.find(
            (marker: any) => marker.chartData && marker.chartData.sensorId === fullSensorId,
          )
          if (foundMarker) {
          }
        }
      })
    }
  })
}

/** The phone's UTC offset in hours as text, as the old app sent it: "-8", "+2", "" for UTC. */
const phoneUtcOffset = () => {
  const hours = -new Date().getTimezoneOffset() / 60
  if (hours === 0) return ""
  return hours > 0 ? `+${hours}` : String(hours)
}

/** Today's date on the phone (not in UTC), yyyy-MM-dd. */
const phoneToday = () => {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** The Layer list shows the server's "SoilTemp" layer as "TempRH"; the API wants the real name. */
const toServerLayer = (layer: string) => (layer === "TempRH" ? "SoilTemp" : layer)

const cleanServerError = (message: string) => message.replace(/^java\.lang\.RuntimeException:\s*/, "")

const isMoistLayer = (layer: string) => layer.toLowerCase() === "moist"

/**
 * Saves the unit: POST api/add-unit, then the server's questions in the guide's order
 * (sensor ID exists → install date → site group), each answered by sending again.
 */
export const createUnit = async (
  options: CreateUnitOptions,
  overrideFlags?: {
    warnIfSensorIdExist?: boolean
    askOverrideInstallDate?: boolean
    siteGroup?: string
  },
) => {
  const {
    unitName,
    unitLatitude,
    unitLongitude,
    selectedSite,
    selectedSiteGroup,
    selectedLayer,
    fullSensorId,
    moistLevel,
    requestHardware,
    isQRScanned,
    scannedSensorId,
    qrTimezone,
    qrCustomFields,
    qrBudgetLines,
    qrRawMetric,
    qrDisplayMetric,
    qrSensorCount,
    qrInstallDate,
    qrDatasource,
    pictureBase64,
    newLayerConfigData,
    userId,
    siteList,
    setSiteList,
    markers,
    setMarkers,
    setShowQRScanner,
    setActiveTab,
    setNavigationHistory,
    presentAlert,
    siteGroupNames,
    setSelectedSiteGroup,
    setFormErrors,
    setIsSaving,
  } = options

  const siteGroup = overrideFlags?.siteGroup ?? selectedSiteGroup
  // The sensor ID came from the label (and wasn't changed): no "already exists" question.
  const sensorIdFromQr = isQRScanned && !!scannedSensorId && scannedSensorId === fullSensorId
  const warnIfSensorIdExist = overrideFlags?.warnIfSensorIdExist ?? !sensorIdFromQr
  const askOverrideInstallDate = overrideFlags?.askOverrideInstallDate ?? true
  // Sent again from an alert button: wait for that alert to close, or the next question (shown
  // while it is still closing) is lost.
  const retry = (flags: { warnIfSensorIdExist?: boolean; askOverrideInstallDate?: boolean; siteGroup?: string }) => {
    setTimeout(() => void createUnit(options, { warnIfSensorIdExist, askOverrideInstallDate, siteGroup, ...flags }), 350)
  }

  const unitData: UnitData = {
    name: unitName.trim() || fullSensorId || "New Sensor",
    lat: Number.parseFloat(unitLatitude),
    lng: Number.parseFloat(unitLongitude),
    site: selectedSite,
    sensorId: fullSensorId,
    layer: toServerLayer(selectedLayer),
    // Moist: the Sensor Count box. Other layers: the label's count, else 0 (not used).
    sensorCount: isMoistLayer(selectedLayer) ? moistLevel ?? 0 : qrSensorCount ?? 0,
    userId,
    siteGroup,
    // null → the server uses data source 15 (Hyperion).
    datasource: qrDatasource ?? null,
    customFields: qrCustomFields ?? {},
    budgetLines: qrBudgetLines ?? {},
    rawMetric: qrRawMetric ?? 0,
    displayMetric: qrDisplayMetric ?? 0,
    installDate: qrInstallDate || phoneToday(),
    timezone: qrTimezone || phoneUtcOffset(),
    warnIfSensorIdExist,
    askOverrideInstallDate,
    newLayerConfig: newLayerConfigData ?? null,
    pictureBase64: pictureBase64 ?? null,
    requestHardware,
  }

  let result: AddUnitResponse
  setIsSaving(true)
  try {
    // axios, like every other call: it carries the app's Version header, which the server needs
    // to run the site-group check.
    const response = await axios.post<AddUnitResponse>("https://app.agrinet.us/api/add-unit", unitData, {
      headers: { User: String(userId) },
    })
    result = response.data
  } catch (error) {
    const data = axios.isAxiosError(error) ? error.response?.data : undefined
    const serverMessage =
      typeof data === "string" ? data : data && typeof data === "object" ? (data.error || data.message) : undefined
    presentAlert({
      header: "Error",
      message: cleanServerError(
        serverMessage || (error instanceof Error ? error.message : "Failed to add unit. Please try again."),
      ),
      buttons: ["OK"],
    })
    return
  } finally {
    setIsSaving(false)
  }

  if (result.sensorIdExistWarn) {
    const layers = result.sensorIdExistOnLayer
    const layerText = Array.isArray(layers) ? layers.join(", ") : layers || "another"
    presentAlert({
      header: "Warning",
      message: `This sensor ID already exist in the ${layerText} layer(s)`,
      buttons: [
        { text: "Cancel", role: "cancel" },
        { text: "Continue", handler: () => retry({ warnIfSensorIdExist: false }) },
      ],
    })
    return
  }

  if (result.askOverrideInstallDate) {
    presentAlert({
      header: "Warning",
      message: `This sensor already exist and has install data: ${result.installDate ?? "unknown"}, override this by current date?`,
      buttons: [
        { text: "Cancel", role: "cancel" },
        {
          text: "Override install date",
          handler: () => retry({ warnIfSensorIdExist: false, askOverrideInstallDate: false }),
        },
      ],
    })
    return
  }

  if (result.userNotInSiteGroup) {
    const message = `Current User has no access to the Site Group ${siteGroup}.`
    // The refused group may be one a scanned label added to the list: it doesn't count.
    const usableGroups = siteGroupNames.filter((name) => name !== siteGroup)
    if (usableGroups.length === 1) {
      const onlyGroup = usableGroups[0]
      presentAlert({
        header: "Site Group",
        message: `${message} Use ${onlyGroup} instead?`,
        buttons: [
          { text: "Cancel", role: "cancel" },
          {
            text: `Use ${onlyGroup}`,
            handler: () => {
              setSelectedSiteGroup(onlyGroup)
              retry({ siteGroup: onlyGroup })
            },
          },
        ],
      })
    } else {
      // Back to the Site Group list: clear the choice and mark the field.
      setSelectedSiteGroup("")
      setFormErrors((prev) => ({ ...prev, siteGroup: true }))
      presentAlert({ header: "Site Group", message: `${message} Please choose another Site Group.`, buttons: ["OK"] })
    }
    return
  }

  if (!result.success) {
    presentAlert({
      header: "Error",
      message: cleanServerError(result.error || "Failed to add unit. Please try again."),
      buttons: ["OK"],
    })
    return
  }

  const oldSiteList = JSON.parse(JSON.stringify(siteList))
  // The new unit (and a new site) shows on the next api/map/sites call: reload either way.
  const reload = () =>
    reloadAndLogChanges({ userId, markers, setMarkers, setSiteList, siteList, fullSensorId, oldSiteList })

  presentAlert({
    header: "Added",
    message: "Unit successfully added. Do you want create another one?",
    backdropDismiss: false,
    buttons: [
      {
        text: "To map",
        handler: async () => {
          setShowQRScanner(false)
          clearFormFields(options)
          await reload()
          setActiveTab("map")
          setNavigationHistory((prev) => prev.slice(0, -1))
        },
      },
      {
        text: "Add next",
        handler: () => {
          clearFormFields(options)
          void reload()
        },
      },
    ],
  })
}

/**
 * Validates sensor ID and creates unit
 */
export const validateAndCreateUnit = (options: CreateUnitOptions) => {
  const { fullSensorId, validateSensorId, presentAlert, requestHardware } = options

  // No sensor ID with Request Hardware: the server makes the next ANM number.
  if (!fullSensorId && requestHardware) {
    createUnit(options)
    return
  }

  const validation = validateSensorId(fullSensorId)

  if (!validation.isValid) {
    presentAlert({
      header: "Sensor ID Validation Warning",
      message: validation.message,
      cssClass: "sensor-id-validation-alert",
      buttons: [
        {
          text: "ACCEPT ANYWAY",
          cssClass: "alert-button-confirm",
          handler: () => {
            createUnit(options)
          },
        },
        {
          text: "CANCEL SAVING",
          role: "cancel",
          cssClass: "alert-button-cancel",
        },
      ],
    })
  } else {
    createUnit(options)
  }
}
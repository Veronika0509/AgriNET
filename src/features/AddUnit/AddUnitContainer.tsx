import React, { useState, useEffect, useRef, useCallback } from "react"
import {
  useIonAlert,
  IonModal,
  IonHeader,
  IonToolbar,
  IonTitle,
  IonButtons,
  IonButton,
  IonContent,
  IonTextarea,
} from "@ionic/react"
import { Capacitor } from "@capacitor/core"
import { CapacitorBarcodeScanner, CapacitorBarcodeScannerTypeHint } from "@capacitor/barcode-scanner"
import type { Site, UserId } from "../../types"
import { createSiteId } from "../../types"

// Import our modularized components
import AddUnitTab from "./components/AddUnitTab"
import { useAddUnitForm } from "./hooks/useAddUnitForm"
import QRCodeScanner from "../../components/QRCodeScanner"
import { parseQrText, resolveQrLayer } from "./utils/parseQrText"
import type { QrBudgetLines } from "./utils/parseQrText"
import { getBestGpsFix, GpsError } from "./utils/gpsFix"
import type { GpsState } from "./types"

/** Map zoom on the GPS position after a scan until the imagery's max zoom is known (old app: 20). */
const GPS_ZOOM = 20
/** Latitude/Longitude taken from the map cross-hair are rounded to 7 decimals. */
const fromMap = (value: number) => value.toFixed(7)

interface AddUnitContainerProps {
  userId: UserId
  siteList: Site[]
  setSiteList: React.Dispatch<React.SetStateAction<Site[]>>
  selectedSiteForAddUnit: string
  setSelectedSiteForAddUnit: React.Dispatch<React.SetStateAction<string>>
  setSelectedMoistureSensor?: React.Dispatch<React.SetStateAction<any>>
  setPage: React.Dispatch<React.SetStateAction<number>>
  isGoogleApiLoaded: boolean
  activeTab: string
  setActiveTab: (tab: string) => void
  setNavigationHistory: React.Dispatch<React.SetStateAction<string[]>>
  markers: google.maps.Marker[]
  setMarkers: React.Dispatch<React.SetStateAction<google.maps.Marker[]>>
  layers: Array<{ id: string; name: string; value: string }>
  setLayers: React.Dispatch<React.SetStateAction<Array<{ id: string; name: string; value: string }>>>
  layerMapping: { [key: string]: string }
  setLayerMapping: React.Dispatch<React.SetStateAction<{ [key: string]: string }>>
  isLoadingLayers: boolean
}

/**
 * AddUnitContainer - Complete self-contained Add Unit feature
 *
 * This component manages ALL Add Unit logic that was previously in Map/index.tsx:
 * - Form state management
 * - Map initialization and controls
 * - Site group fetching
 * - QR scanner integration
 * - Unit creation handlers
 * - Site/layer creation
 */
const AddUnitContainer: React.FC<AddUnitContainerProps> = (props) => {
  const {
    userId,
    siteList,
    setSiteList,
    selectedSiteForAddUnit,
    setSelectedSiteForAddUnit,
    setSelectedMoistureSensor,
    setPage,
    isGoogleApiLoaded,
    activeTab,
    setActiveTab,
    setNavigationHistory,
    markers,
    setMarkers,
    layers,
    setLayers,
    layerMapping,
    setLayerMapping,
    isLoadingLayers,
  } = props

  const [presentAlert] = useIonAlert()
  const [presentEmptyNameAlert] = useIonAlert()

  // Map refs and state
  const addUnitMapRef = useRef<HTMLDivElement>(null)
  const [addUnitMap, setAddUnitMap] = useState<google.maps.Map | null>(null)

  // Form state - use our custom hook
  const formState = useAddUnitForm({
    selectedSiteForAddUnit,
    siteList,
    activeTab,
    userId
  })

  const {
    unitName,
    setUnitName,
    unitLatitude,
    setUnitLatitude,
    unitLongitude,
    setUnitLongitude,
    selectedSite,
    setSelectedSite,
    selectedSiteGroup,
    setSelectedSiteGroup,
    siteGroups,
    setSiteGroups,
    siteGroupError,
    setSiteGroupError,
    sensorPrefix,
    setSensorPrefix,
    sensorId,
    setSensorId,
    selectedLayer,
    setSelectedLayer,
    requestHardware,
    setRequestHardware,
    moistLevel,
    setMoistLevel,
    moistLevelError,
    setMoistLevelError,
    formErrors,
    setFormErrors,
    validateSensorId,
    getAllSensorIds,
  } = formState

  // QR Scanner state
  const [showQRScanner, setShowQRScanner] = useState(false)
  const [isQRScanned, setIsQRScanned] = useState(false)
  const [scannedSensorId, setScannedSensorId] = useState("")
  const [qrTimezone, setQrTimezone] = useState("")
  const [qrCustomFields, setQrCustomFields] = useState<{ [key: string]: any }>({})
  const [qrBudgetLines, setQrBudgetLines] = useState<QrBudgetLines>({})
  const [qrRawMetric, setQrRawMetric] = useState(0)
  const [qrDisplayMetric, setQrDisplayMetric] = useState(0)
  const [qrSensorCount, setQrSensorCount] = useState<number | undefined>(undefined)
  const [qrInstallDate, setQrInstallDate] = useState<string | undefined>(undefined)
  const [qrDatasource, setQrDatasource] = useState<number | undefined>(undefined)
  // Browser only: QR text pasted by hand (the old app's "Manual QR scanning" box)
  const [manualQrText, setManualQrText] = useState("")

  // Position of the unit: the map cross-hair, or (after a scan) the phone's GPS fix, which then
  // stays put while the map moves. The ref is read by the map listener.
  const [gps, setGps] = useState<GpsState>({ status: "off" })
  const positionLockedRef = useRef(false)
  const gpsRequestRef = useRef(0)

  // Station photo, data:image/jpeg;base64,...
  const [pictureBase64, setPictureBase64] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  // New layer config state
  const [newLayerConfigData, setNewLayerConfigData] = useState<
    | {
        table: string
        column: string
        markerType: string
      }
    | undefined
  >(undefined)

  // Track the name of the newly created layer to remove it after unit creation
  const [tempLayerName, setTempLayerName] = useState<string | undefined>(undefined)

  // New layer modal state
  const [isNewLayerModalOpen, setIsNewLayerModalOpen] = useState<boolean>(false)
  const [newLayerName, setNewLayerName] = useState<string>("")
  const [newLayerMarkerType, setNewLayerMarkerType] = useState<string>("fuel")
  const [newLayerTable, setNewLayerTable] = useState<string>("")
  const [newLayerColumn, setNewLayerColumn] = useState<string>("")

  // Sensor modal state
  const [isSensorModalOpen, setIsSensorModalOpen] = useState(false)
  const [availableSensors, setAvailableSensors] = useState<any[]>([])

  // Track if we just created a new site to prevent coordinate updates
  const justCreatedSiteRef = useRef(false)

  // Initialize form with site when sites are loaded - only runs once on mount
  useEffect(() => {
    if (siteList && siteList.length > 0 && !selectedSite) {
      const site = siteList.find((s) => s.name === selectedSiteForAddUnit)
      if (site) {
        setSelectedSite(site.name)
        if (site.lat && site.lng) {
          setUnitLatitude(site.lat.toString())
          setUnitLongitude(site.lng.toString())
        }
      } else {
        // No matching site, select first one
        const firstSite = siteList[0]
        setSelectedSite(firstSite.name)
        setSelectedSiteForAddUnit(firstSite.name)
        if (firstSite.lat && firstSite.lng) {
          setUnitLatitude(firstSite.lat.toString())
          setUnitLongitude(firstSite.lng.toString())
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteList])

  // Update coordinates ONLY when user explicitly selects a different site from dropdown
  // Don't update when creating a new site (coordinates should stay at map center)
  useEffect(() => {
    if (justCreatedSiteRef.current) {
      // Skip coordinate update if we just created a site
      justCreatedSiteRef.current = false
      return
    }

    // After a scan the unit stays at the GPS position, whatever site is chosen.
    if (positionLockedRef.current) return

    if (selectedSite && siteList && siteList.length > 0) {
      const site = siteList.find((s) => s.name === selectedSite)
      if (site && site.lat !== 0 && site.lng !== 0) {
        setUnitLatitude(site.lat.toString())
        setUnitLongitude(site.lng.toString())

        // Also update map center when selecting a site
        if (addUnitMap) {
          addUnitMap.setCenter({ lat: site.lat, lng: site.lng })
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSite])

  // Initialize Add Unit map when tab is active and API is loaded
  useEffect(() => {
    if (
      activeTab === "add" &&
      isGoogleApiLoaded &&
      window.google &&
      window.google.maps &&
      addUnitMapRef.current &&
      !addUnitMap // Only create map if it doesn't exist
    ) {
      try {
        // Determine center coordinates based on sites availability
        let centerCoords = { lat: 41.9106638, lng: -87.6828648 } // Chicago default
        let zoomLevel = 5

        if (siteList && siteList.length > 0) {
          const firstSite = siteList[0]
          if (firstSite.lat && firstSite.lng) {
            centerCoords = { lat: firstSite.lat, lng: firstSite.lng }
            zoomLevel = 16
          }
        }

        // Check if there's a selected site
        if (siteList && siteList.length > 0) {
          const site = siteList.find((s) => s.name === selectedSite || s.name === selectedSiteForAddUnit)
          if (site && site.lat && site.lng) {
            centerCoords = { lat: site.lat, lng: site.lng }
            setUnitLatitude(site.lat.toString())
            setUnitLongitude(site.lng.toString())
          }
        }


        // Create the map
        const map = new window.google.maps.Map(addUnitMapRef.current, {
          center: centerCoords,
          zoom: zoomLevel,
          mapTypeId: window.google.maps.MapTypeId.SATELLITE,
        })


        // Add listener for map movement to update coordinates
        // Not after a scan: then Latitude/Longitude hold the GPS position (see "Use map position").
        map.addListener("center_changed", () => {
          if (positionLockedRef.current) return
          const center = map.getCenter()
          if (center) {
            setUnitLatitude(fromMap(center.lat()))
            setUnitLongitude(fromMap(center.lng()))
          }
        })

        // Store map reference for coordinate grabbing
        setAddUnitMap(map)

        // Small delay to ensure map is properly rendered before centering
        setTimeout(() => {
          map.setCenter(centerCoords)
        }, 100)
      } catch (error) {
        console.error("Error initializing Add Unit map:", error)
      }
    } else if (activeTab !== "add" && addUnitMap) {
      // Clean up map when leaving the tab
      setAddUnitMap(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, isGoogleApiLoaded])

  // Handle map resize when returning to Add Unit tab
  useEffect(() => {
    if (activeTab === "add" && addUnitMap && addUnitMapRef.current) {
      setTimeout(() => {
        window.google.maps.event.trigger(addUnitMap, "resize")
        // Don't re-center the map - keep current coordinates
        // This allows users to manually position the map and create sites at that location
      }, 100)
    }
  }, [activeTab, addUnitMap])

  // Update map zoom when sites are loaded and a site is selected
  useEffect(() => {
    if (positionLockedRef.current) return
    if (activeTab === "add" && addUnitMap && siteList.length > 0) {
      const site = siteList.find((s) => s.name === selectedSite || s.name === selectedSiteForAddUnit)
      if (site && site.lat && site.lng) {
        // Set zoom to 16 for better visibility when a site is selected
        addUnitMap.setZoom(16)
        // Center on the selected site
        addUnitMap.setCenter({ lat: site.lat, lng: site.lng })
      }
    }
  }, [activeTab, addUnitMap, siteList, selectedSite, selectedSiteForAddUnit])

  // Clear temporary layer when navigating away from Add Unit tab
  useEffect(() => {
    if (activeTab !== "add") {
      // Clear temp layer name and config when leaving the Add Unit tab
      if (tempLayerName) {
        setTempLayerName(undefined)
      }
      if (newLayerConfigData) {
        setNewLayerConfigData(undefined)
      }
    }
  }, [activeTab, tempLayerName, newLayerConfigData])

  // Handler for creating new site
  const showCreateNewSiteAlert = useCallback(() => {
    presentAlert({
      header: "Create New Site",
      message: "Enter the name for the new site:",
      inputs: [
        {
          name: "siteName",
          type: "text",
          placeholder: "Site name",
        },
      ],
      buttons: [
        {
          text: "Cancel",
          role: "cancel",
        },
        {
          text: "Create",
          handler: (data) => {
            const siteName = data.siteName?.trim()
            if (!siteName) {
              presentEmptyNameAlert({
                header: "Error",
                message: "Site name cannot be empty",
                buttons: ["OK"],
              })
              return false
            }

            // Check if site name already exists
            if (siteList.some(site => site.name === siteName)) {
              presentEmptyNameAlert({
                header: "Error",
                message: "A site with this name already exists",
                buttons: ["OK"],
              })
              return false
            }

            // Get coordinates from map center if available, otherwise use current form values
            let lat = parseFloat(unitLatitude) || 0
            let lng = parseFloat(unitLongitude) || 0

            // If map is available, use its center coordinates
            if (addUnitMap) {
              const center = addUnitMap.getCenter()
              if (center) {
                lat = center.lat()
                lng = center.lng()
              }
            }

            // Add new site to local site list (will be created on server when user clicks Add Unit)
            const newSite: Site = {
              id: createSiteId(`temp-${Date.now()}`), // Temporary ID
              name: siteName,
              lat: lat,
              lng: lng,
            }

            // Set flag to prevent coordinate update when selecting the new site
            justCreatedSiteRef.current = true

            setSiteList([...siteList, newSite])
            setSelectedSite(siteName)
            setSelectedSiteForAddUnit(siteName)
            return true
          },
        },
      ],
    })
  }, [presentAlert, presentEmptyNameAlert, addUnitMap, unitLatitude, unitLongitude, siteList, setSiteList, setSelectedSite, setSelectedSiteForAddUnit])

  // Handler for opening new layer modal
  const showCreateNewLayerAlert = useCallback(() => {
    // Reset form fields
    setNewLayerName("")
    setNewLayerMarkerType("fuel")
    setNewLayerTable("")
    setNewLayerColumn("")
    // Open modal
    setIsNewLayerModalOpen(true)
  }, [])

  // Function to create a new layer config (to be sent with unit creation)
  const handleCreateNewLayer = async (
    layerName: string,
    markerType?: string,
    table?: string,
    column?: string,
  ): Promise<{ id: string; name: string; value: string } | null> => {
    if (!layerName || !layerName.trim()) {
      return null
    }

    const trimmedName = layerName.trim()

    // Create new layer object
    const newLayer = {
      id: trimmedName.toLowerCase(),
      name: trimmedName,
      value: trimmedName.toLowerCase(),
    }

    // Store layer configuration to be sent when ADD UNIT button is clicked
    setNewLayerConfigData({
      table: table || "",
      column: column || "",
      markerType: markerType || "fuel",
    })

    // Store the layer name to track it as the new layer being created
    setTempLayerName(trimmedName)

    // Add the new layer to the layers list
    setLayers((prevLayers) => {
      // Check if layer already exists
      const layerExists = prevLayers.some(
        (layer) => layer.value === newLayer.value || layer.name === newLayer.name
      )

      if (!layerExists) {
        return [...prevLayers, newLayer]
      }
      return prevLayers
    })

    // Add the marker type mapping so the layer appears in the selector
    // Use both the trimmedName (original case) and lowercase value to ensure compatibility
    setLayerMapping((prevMapping) => ({
      ...prevMapping,
      [trimmedName]: markerType || "fuel",
      [trimmedName.toLowerCase()]: markerType || "fuel",
    }))

    return newLayer
  }

  // Handle new layer creation from modal
  const handleFinishNewLayer = async () => {
    const layerName = newLayerName.trim()
    const markerType = newLayerMarkerType.trim()
    const table = newLayerTable.trim()
    const column = newLayerColumn.trim()

    // Validate Layer Name
    if (!layerName) {
      presentEmptyNameAlert({
        header: "Validation Error",
        message: "Layer name should not be empty",
        buttons: ["OK"],
      })
      return
    }

    // Validate Marker Type
    if (!markerType) {
      presentEmptyNameAlert({
        header: "Validation Error",
        message: "Marker Type should be selected",
        buttons: ["OK"],
      })
      return
    }

    // Validate Table
    if (!table) {
      presentEmptyNameAlert({
        header: "Validation Error",
        message: "Table should not be empty",
        buttons: ["OK"],
      })
      return
    }

    // Validate Column
    if (!column) {
      presentEmptyNameAlert({
        header: "Validation Error",
        message: "Column should not be empty",
        buttons: ["OK"],
      })
      return
    }

    // Proceed with layer creation
    const result = await handleCreateNewLayer(layerName, markerType, table, column)

    if (result !== null) {
      // Set the newly created layer as selected
      setSelectedLayer(result.name)

      // Clear modal form fields
      setNewLayerName("")
      setNewLayerMarkerType("fuel")
      setNewLayerTable("")
      setNewLayerColumn("")

      // Close modal on success
      setIsNewLayerModalOpen(false)
    }
  }

  // Handler for purchase request info
  const showPurchaseRequestAlert = useCallback(() => {
    presentAlert({
      header: "Request Hardware",
      message: "This selection will place an order for equipment. Your dealer will contact you shortly. Thanks.",
      buttons: ["OK"],
    })
  }, [presentAlert])

  /**
   * After a scan: the phone's most accurate GPS fix becomes the unit's position (guide,
   * requirement 2). Until it arrives, and after it, moving the map doesn't change Latitude and
   * Longitude. No fix → back to the map cross-hair.
   */
  const lockToGps = async () => {
    const request = ++gpsRequestRef.current
    positionLockedRef.current = true
    setGps({ status: "locating" })
    try {
      const fix = await getBestGpsFix((bestAccuracy) => {
        if (request === gpsRequestRef.current) setGps({ status: "locating", bestAccuracy })
      })
      if (request !== gpsRequestRef.current) return
      setUnitLatitude(String(fix.lat))
      setUnitLongitude(String(fix.lng))
      setFormErrors((prev) => ({ ...prev, latitude: false, longitude: false }))
      if (addUnitMap) {
        const map = addUnitMap
        map.setCenter({ lat: fix.lat, lng: fix.lng })
        map.setZoom(GPS_ZOOM)
        // The closest zoom the satellite imagery has here (often 21–22; less in remote fields).
        try {
          new google.maps.MaxZoomService().getMaxZoomAtLatLng({ lat: fix.lat, lng: fix.lng }, (result) => {
            if (request !== gpsRequestRef.current) return
            if (result.status === google.maps.MaxZoomStatus.OK && result.zoom > 0) map.setZoom(result.zoom)
          })
        } catch (error) {
          console.warn("Add Unit: no max zoom", error)
        }
      }
      setGps({ status: "locked", accuracy: fix.accuracy, cachedAgeSec: fix.cachedAgeSec })
    } catch (error) {
      if (request !== gpsRequestRef.current) return
      console.warn("Add Unit: no GPS position", error)
      useMapPosition()
      setGps({ status: "failed", reason: error instanceof GpsError ? error.reason : "timeout" })
    }
  }

  /** Latitude/Longitude follow the map cross-hair again. */
  const useMapPosition = () => {
    gpsRequestRef.current++
    positionLockedRef.current = false
    setGps({ status: "off" })
    const center = addUnitMap?.getCenter()
    if (center) {
      setUnitLatitude(fromMap(center.lat()))
      setUnitLongitude(fromMap(center.lng()))
    }
  }

  /** Clears what the form hook doesn't: the last scan's extras, the GPS lock and the photo. */
  const resetScanState = () => {
    setQrSensorCount(undefined)
    setQrInstallDate(undefined)
    setQrDatasource(undefined)
    setPictureBase64(null)
    useMapPosition()
  }

  /** Fills the form from a label's QR text (guide, "Scanning a QR code"). */
  const applyQrText = (text: string) => {
    // The guide's only scan error: no text. Any other text is used as the old app did: whatever
    // fields it has fill the form, the rest stays as it is (e.g. no sensor ID → type it in).
    if (!text || !text.trim()) {
      presentAlert({ header: "Scanning error", message: "Scanning error", buttons: ["OK"] })
      return
    }
    const qr = parseQrText(text)

    // 1. Sensor ID (when the label has one), remembered as scanned (no "already exists" question).
    if (qr.sensorId) {
      setIsQRScanned(true)
      setScannedSensorId(qr.sensorId)
      setSensorPrefix("")
      setSensorId(qr.sensorId)
      setFormErrors((prev) => ({ ...prev, sensor: false }))
    }

    // 2. Name, Site Group, Sensor Count (if above 0).
    if (qr.sensorName) {
      setUnitName(qr.sensorName)
      setFormErrors((prev) => ({ ...prev, unitName: false }))
    }
    if (qr.siteGroup) {
      const group = qr.siteGroup
      setSelectedSiteGroup(group)
      setFormErrors((prev) => ({ ...prev, siteGroup: false }))
      setSiteGroups((prev) => (prev.some((g) => g.name === group) ? prev : [...prev, { id: prev.length + 1, name: group }]))
    }
    if (qr.sensorCount !== undefined && qr.sensorCount > 0) {
      setMoistLevel(qr.sensorCount)
      // Moist takes 1 to 12: a bigger count on the label shows red now and stops the save.
      setMoistLevelError(qr.sensorCount > 12 && !!qr.layer?.startsWith("Moist"))
    }

    // 3. Site: the user's site of that name, or a new one (created by saving the unit).
    if (qr.siteName) {
      const wanted = qr.siteName
      const existing = siteList.find((site) => site.name.toLowerCase() === wanted.toLowerCase())
      if (existing) {
        setSelectedSite(existing.name)
        setSelectedSiteForAddUnit(existing.name)
      } else {
        const center = addUnitMap?.getCenter()
        justCreatedSiteRef.current = true
        setSiteList([
          ...siteList,
          { id: createSiteId(`temp-${Date.now()}`), name: wanted, lat: center?.lat() ?? 0, lng: center?.lng() ?? 0 },
        ])
        setSelectedSite(wanted)
        setSelectedSiteForAddUnit(wanted)
      }
    }

    // 4. Layer: Moist… → Moist, else the loaded layer of that name, else added as typed.
    if (qr.layer) {
      const layer = resolveQrLayer(qr.layer, layers.map((l) => l.name))
      if (!layers.some((l) => l.name === layer)) {
        setLayers((prev) => [...prev, { id: `qr-${layer}`, name: layer, value: layer }])
      }
      setSelectedLayer(layer)
      setFormErrors((prev) => ({ ...prev, layer: false }))
    }

    // 5. The rest goes with the save.
    setQrCustomFields(qr.customFields)
    setQrBudgetLines(qr.budgetLines)
    setQrRawMetric(qr.rawMetric ?? 0)
    setQrDisplayMetric(qr.displayMetric ?? 0)
    setQrTimezone(qr.timezone ?? "")
    setQrSensorCount(qr.sensorCount)
    setQrInstallDate(qr.installDate)
    setQrDatasource(qr.datasource)

    // 6. The unit is where the user is standing.
    void lockToGps()
  }

  /** "Scan QR Code": the native scanner on a phone, the camera / paste box in a browser. */
  const startQrScan = async () => {
    if (!Capacitor.isNativePlatform()) {
      setManualQrText("")
      setShowQRScanner(true)
      return
    }
    try {
      const result = await CapacitorBarcodeScanner.scanBarcode({
        hint: CapacitorBarcodeScannerTypeHint.QR_CODE,
        scanInstructions: "Point the camera at the QR code on the station label",
      })
      applyQrText(result?.ScanResult ?? "")
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (/cancel/i.test(message)) return
      presentAlert({ header: "Scanning error", message, buttons: ["OK"] })
    }
  }

  const handleQRScanSuccess = (decodedText: string) => {
    setShowQRScanner(false)
    applyQrText(decodedText)
  }

  return (
    <>
      <AddUnitTab
        // Map refs and state
        addUnitMapRef={addUnitMapRef}
        addUnitMap={addUnitMap}

      // User and site data
      userId={userId}
      siteList={siteList}
      setSiteList={setSiteList}
      selectedSiteForAddUnit={selectedSiteForAddUnit}
      setSelectedSiteForAddUnit={setSelectedSiteForAddUnit}
      setSelectedMoistureSensor={setSelectedMoistureSensor}
      setPage={setPage}

      // Form state
      unitName={unitName}
      setUnitName={setUnitName}
      unitLatitude={unitLatitude}
      setUnitLatitude={setUnitLatitude}
      unitLongitude={unitLongitude}
      setUnitLongitude={setUnitLongitude}
      selectedSite={selectedSite}
      setSelectedSite={setSelectedSite}
      selectedSiteGroup={selectedSiteGroup}
      setSelectedSiteGroup={setSelectedSiteGroup}
      siteGroups={siteGroups}
      setSiteGroups={setSiteGroups}
      siteGroupError={siteGroupError}
      setSiteGroupError={setSiteGroupError}
      sensorPrefix={sensorPrefix}
      setSensorPrefix={setSensorPrefix}
      sensorId={sensorId}
      setSensorId={setSensorId}
      selectedLayer={selectedLayer}
      setSelectedLayer={setSelectedLayer}
      requestHardware={requestHardware}
      setRequestHardware={setRequestHardware}
      moistLevel={moistLevel}
      setMoistLevel={setMoistLevel}
      moistLevelError={moistLevelError}
      setMoistLevelError={setMoistLevelError}
      formErrors={formErrors}
      setFormErrors={setFormErrors}
      validateSensorId={validateSensorId}
      getAllSensorIds={getAllSensorIds}

      // Layer state
      layers={layers}
      setLayers={setLayers}
      layerMapping={layerMapping}
      setLayerMapping={setLayerMapping}
      isLoadingLayers={isLoadingLayers}

      // QR Scanner state
      showQRScanner={showQRScanner}
      setShowQRScanner={setShowQRScanner}
      isQRScanned={isQRScanned}
      setIsQRScanned={setIsQRScanned}
      scannedSensorId={scannedSensorId}
      setScannedSensorId={setScannedSensorId}
      qrTimezone={qrTimezone}
      setQrTimezone={setQrTimezone}
      qrCustomFields={qrCustomFields}
      setQrCustomFields={setQrCustomFields}
      qrBudgetLines={qrBudgetLines}
      setQrBudgetLines={setQrBudgetLines}
      qrRawMetric={qrRawMetric}
      setQrRawMetric={setQrRawMetric}
      qrDisplayMetric={qrDisplayMetric}
      setQrDisplayMetric={setQrDisplayMetric}

      // New layer config
      newLayerConfigData={newLayerConfigData}
      setNewLayerConfigData={setNewLayerConfigData}
      tempLayerName={tempLayerName}
      setTempLayerName={setTempLayerName}

      // New layer modal state
      isNewLayerModalOpen={isNewLayerModalOpen}
      setIsNewLayerModalOpen={setIsNewLayerModalOpen}
      newLayerName={newLayerName}
      setNewLayerName={setNewLayerName}
      newLayerMarkerType={newLayerMarkerType}
      setNewLayerMarkerType={setNewLayerMarkerType}
      newLayerTable={newLayerTable}
      setNewLayerTable={setNewLayerTable}
      newLayerColumn={newLayerColumn}
      setNewLayerColumn={setNewLayerColumn}
      handleFinishNewLayer={handleFinishNewLayer}

      // Markers
      markers={markers}
      setMarkers={setMarkers}

      // Sensor modal
      availableSensors={availableSensors}
      setAvailableSensors={setAvailableSensors}
      isSensorModalOpen={isSensorModalOpen}
      setIsSensorModalOpen={setIsSensorModalOpen}

      // Navigation
      setActiveTab={setActiveTab}
      setNavigationHistory={setNavigationHistory}

      // Scan, GPS, photo, saving
      startQrScan={startQrScan}
      gps={gps}
      onUseMapPosition={useMapPosition}
      onRetryGps={() => void lockToGps()}
      qrSensorCount={qrSensorCount}
      qrInstallDate={qrInstallDate}
      qrDatasource={qrDatasource}
      pictureBase64={pictureBase64}
      setPictureBase64={setPictureBase64}
      isSaving={isSaving}
      setIsSaving={setIsSaving}
      onFormReset={resetScanState}

      // Handlers
      showCreateNewSiteAlert={showCreateNewSiteAlert}
      showCreateNewLayerAlert={showCreateNewLayerAlert}
      showPurchaseRequestAlert={showPurchaseRequestAlert}
      />

      {/* QR Code Scanner Modal */}
      <IonModal isOpen={showQRScanner} onDidDismiss={() => setShowQRScanner(false)}>
        <IonHeader>
          <IonToolbar>
            <IonTitle>Scan QR Code</IonTitle>
            <IonButtons slot="end">
              <IonButton onClick={() => setShowQRScanner(false)}>
                Close
              </IonButton>
            </IonButtons>
          </IonToolbar>
        </IonHeader>
        <IonContent className="ion-padding">
          {/* Browser only (a phone uses the native scanner): the camera, or paste the QR text. */}
          <QRCodeScanner
            onScanSuccess={handleQRScanSuccess}
            onScanCancel={() => setShowQRScanner(false)}
            autoStart={true}
          />
          <div style={{ marginTop: 24 }}>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>Manual QR scanning</div>
            <div style={{ fontSize: 13, color: "#666", marginBottom: 8 }}>
              Paste the text of a QR code, e.g. sensor_id=ANM00000, layer=Moist, sensor_count=3
            </div>
            <IonTextarea
              value={manualQrText}
              autoGrow
              rows={3}
              placeholder="sensor_id=..., layer=..., site_group=..."
              style={{ border: "1px solid #ccc", borderRadius: 6, "--padding-start": "8px", "--padding-end": "8px" }}
              onIonInput={(e) => setManualQrText(e.detail.value ?? "")}
            />
            <IonButton
              expand="block"
              style={{ marginTop: 12 }}
              disabled={!manualQrText.trim()}
              onClick={() => handleQRScanSuccess(manualQrText)}
            >
              Use this QR text
            </IonButton>
          </div>
        </IonContent>
      </IonModal>
    </>
  )
}

export default AddUnitContainer
import { Capacitor } from "@capacitor/core"
import { Geolocation, type Position } from "@capacitor/geolocation"

export interface GpsFix {
  lat: number
  lng: number
  /** Radius of 68% confidence, in metres. */
  accuracy: number
  /**
   * Set only when no fresh reading came within the wait: the phone's / browser's last known
   * position (e.g. Safari on a Mac), this many seconds old. The screen says so.
   */
  cachedAgeSec?: number
}

/** Why no position came: shown to the user, who usually has to fix it in Settings. */
export type GpsFailure = "denied" | "off" | "timeout" | "unsupported"

export class GpsError extends Error {
  constructor(public reason: GpsFailure, detail?: unknown) {
    super(`GPS ${reason}${detail ? `: ${String((detail as { message?: string })?.message ?? detail)}` : ""}`)
  }
}

/** Stop as soon as a reading is this accurate (metres). */
const TARGET_ACCURACY_M = 5
/** Otherwise take the best reading received within this time. */
export const GPS_MAX_WAIT_MS = 15000
const MAX_WAIT_MS = GPS_MAX_WAIT_MS
/** A reading older than the scan by more than this is a cached one (used only as a last resort). */
const STALE_SLACK_MS = 1000

/**
 * The phone's best GPS position right now, for a unit whose QR code was just scanned:
 * fresh readings (maximumAge 0) at the highest accuracy the phone offers, watched until one is
 * within 5 m or 15 s have passed; the most accurate fresh reading wins. Only when no fresh reading
 * came at all is the last known position used, marked with its age (cachedAgeSec).
 * Rejects when location is off / not allowed, or no reading arrives in time.
 */
export const getBestGpsFix = async (onProgress?: (bestAccuracy: number) => void): Promise<GpsFix> => {
  if (Capacitor.isNativePlatform()) {
    let permission
    try {
      // Both throw when Location Services are switched off on the phone.
      permission = await Geolocation.checkPermissions()
      if (permission.location !== "granted") {
        // Asks only the first time: once refused, iOS/Android answer "denied" without asking.
        permission = await Geolocation.requestPermissions({ permissions: ["location"] })
      }
    } catch (error) {
      throw new GpsError("off", error)
    }
    if (permission.location !== "granted") throw new GpsError("denied")
  } else if (typeof navigator === "undefined" || !navigator.geolocation || !window.isSecureContext) {
    throw new GpsError("unsupported")
  }

  // iOS often hands over its last known position first, with that old reading's accuracy, even
  // with maximumAge 0: a reading taken before this moment may be from somewhere else (the guide: no
  // cached position). It never ends the wait early and loses to any fresh reading. A second of
  // slack for the phone's clock.
  const startedAt = Date.now() - STALE_SLACK_MS

  return new Promise<GpsFix>((resolve, reject) => {
    let best: GpsFix | null = null
    // Best reading from before the scan: used only if no fresh one comes.
    let bestCached: (GpsFix & { timestamp: number }) | null = null
    let watchId: string | null = null
    let finished = false

    const finish = (error?: unknown) => {
      if (finished) return
      finished = true
      clearTimeout(timer)
      if (watchId !== null) void Geolocation.clearWatch({ id: watchId })
      if (best) resolve(best)
      else if (bestCached) {
        const { timestamp, ...fix } = bestCached
        resolve({ ...fix, cachedAgeSec: Math.max(0, Math.round((Date.now() - timestamp) / 1000)) })
      } else reject(error instanceof GpsError ? error : error ? new GpsError(classify(error), error) : new GpsError("timeout"))
    }

    const timer = setTimeout(() => finish(), MAX_WAIT_MS)

    Geolocation.watchPosition(
      // Android: a reading every second (interval otherwise defaults to the timeout, 15 s).
      { enableHighAccuracy: true, maximumAge: 0, timeout: MAX_WAIT_MS, interval: 1000, minimumUpdateInterval: 500 },
      (position: Position | null, error?: unknown) => {
        if (finished) return
        if (error || !position) {
          // Keep waiting for the next reading while one may still come; give up at the deadline.
          if (!best && !bestCached && error && classify(error) !== "timeout") finish(error)
          return
        }
        const { latitude, longitude, accuracy } = position.coords
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return
        const timestamp = readingTime(position.timestamp)
        if (timestamp !== null && timestamp < startedAt) {
          console.debug("Add Unit GPS: last known position", { accuracy, ageSec: (Date.now() - timestamp) / 1000 })
          if (!bestCached || accuracy < bestCached.accuracy) {
            bestCached = { lat: latitude, lng: longitude, accuracy, timestamp }
          }
          return
        }
        console.debug("Add Unit GPS: fresh reading", { accuracy })
        if (!best || accuracy < best.accuracy) {
          best = { lat: latitude, lng: longitude, accuracy }
          onProgress?.(accuracy)
        }
        if (accuracy <= TARGET_ACCURACY_M) finish()
      },
    )
      .then((id) => {
        watchId = id
        if (finished) void Geolocation.clearWatch({ id })
      })
      .catch((error) => finish(error))
  })
}

/** Seconds from 1970-01-01 to 2001-01-01, in ms: Apple's reference date. */
const APPLE_EPOCH_OFFSET_MS = 978307200000
const DAY_MS = 24 * 60 * 60 * 1000

/**
 * When a reading was taken, in ms since 1970, or null when the device's time can't be trusted.
 * Safari gives the time since 2001-01-01 (Apple's reference date) instead of 1970, so a fresh
 * reading looks 31 years old: that is corrected. Any other time more than a day in the future or a
 * year in the past is ignored (the reading then counts as fresh).
 */
const readingTime = (timestamp: number): number | null => {
  if (!Number.isFinite(timestamp)) return null
  const now = Date.now()
  const plausible = (t: number) => t <= now + DAY_MS && t >= now - 365 * DAY_MS
  if (plausible(timestamp)) return timestamp
  const fromAppleEpoch = timestamp + APPLE_EPOCH_OFFSET_MS
  if (plausible(fromAppleEpoch)) return fromAppleEpoch
  return null
}

/** Refused / switched off: no point waiting for the deadline. Anything else may still recover. */
const classify = (error: unknown): GpsFailure => {
  const code = (error as { code?: number | string })?.code
  const message = String((error as { message?: string })?.message ?? error)
  if (code === 1 || /denied|not authorized|permission/i.test(message)) return "denied"
  // Browser code 2: the OS gives the browser no position (e.g. Location Services off for it).
  if ((code === 2 && !Capacitor.isNativePlatform()) || /disabled|services.*off|turned off/i.test(message)) return "off"
  return "timeout"
}

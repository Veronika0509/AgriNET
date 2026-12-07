import { useEffect } from "react";
import { getSiteList } from "../pages/Map/data/getSiteList";

interface SiteWithMarkers {
  name: string;
  layers?: { markers?: { sensorId?: string }[] }[];
}

/** Unit whose owner we are looking for (Jeff's alarm cooldown test unit). */
const WATCHED_SENSOR_ID = "ANM02657";

/**
 * Dev only: after each login, logs to the console whether the user's site list has WATCHED_SENSOR_ID.
 * Does nothing in production builds.
 */
export const useDevUnitOwnerCheck = (userId: number | string) => {
  useEffect(() => {
    if (!import.meta.env.DEV || !userId || Number(userId) === 0) return;
    let cancelled = false;
    getSiteList(userId).then((response) => {
      if (cancelled) return;
      const sites = (Array.isArray(response.data) ? response.data : []) as unknown as SiteWithMarkers[];
      const site = sites.find((s) =>
        (s.layers ?? []).some((layer) => (layer.markers ?? []).some((m) => m.sensorId === WATCHED_SENSOR_ID)),
      );
      if (site) {
        console.log(`%c[unit check] user ${userId}: ${WATCHED_SENSOR_ID} FOUND on site "${site.name}"`, "color: #04a65b; font-weight: bold");
      } else {
        console.log(`[unit check] user ${userId}: ${WATCHED_SENSOR_ID} not in site list (${sites.length} sites)`);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);
};

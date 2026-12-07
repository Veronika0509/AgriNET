import axios from "axios";
import type { Site } from "../../../types";
import { UNIVERSAL_SITES_ENDPOINT } from "../config/universalMarker";

interface SiteLike {
  name: string;
  layers?: { name: string; markers?: unknown[] }[];
  [key: string]: unknown;
}

/**
 * GET api/map/universal-sites: the user's universal markers, same shape as api/map/sites.
 * Never throws: on any failure the map just shows no universal markers.
 */
export const getUniversalSites = async (userId: string | number): Promise<Site[]> => {
  try {
    const response = await axios.get(UNIVERSAL_SITES_ENDPOINT, {
      params: { userId, "do-not-catch-error": "", _t: Date.now() },
      timeout: 10000,
    });
    return Array.isArray(response.data) ? (response.data as Site[]) : [];
  } catch (error) {
    console.warn("Universal sites not loaded:", error);
    return [];
  }
};

/**
 * Adds universal layers/markers to the regular site list, matching sites by name.
 * A site that has only universal units is added as a whole. Returns a new array;
 * the inputs are not modified.
 */
export const mergeUniversalSites = (sites: Site[], universalSites: Site[]): Site[] => {
  if (universalSites.length === 0) return sites;
  const merged = (sites as unknown as SiteLike[]).map((site) => ({
    ...site,
    layers: (site.layers ?? []).map((layer) => ({ ...layer, markers: [...(layer.markers ?? [])] })),
  }));
  for (const universalSite of universalSites as unknown as SiteLike[]) {
    const site = merged.find((s) => s.name === universalSite.name);
    if (!site) {
      merged.push({ ...universalSite, layers: [...(universalSite.layers ?? [])].map((l) => ({ ...l, markers: [...(l.markers ?? [])] })) });
      continue;
    }
    for (const universalLayer of universalSite.layers ?? []) {
      const layer = site.layers.find((l) => l.name === universalLayer.name);
      if (layer) layer.markers.push(...(universalLayer.markers ?? []));
      else site.layers.push({ ...universalLayer, markers: [...(universalLayer.markers ?? [])] });
    }
  }
  return merged as unknown as Site[];
};

import axios from "axios";
import { UNIVERSAL_MARKER_ENDPOINT, type UniversalMarkerResponse } from "../../../config/universalMarker";

/** GET api/map/universal for one marker. Rejects when the server answers with an empty body (its error signal). */
export const getUniversalMarkerData = async (
  sensorId: string,
  markerId: string | number,
  userId: string | number,
): Promise<UniversalMarkerResponse> => {
  const response = await axios.get<UniversalMarkerResponse | "">(UNIVERSAL_MARKER_ENDPOINT, {
    params: {
      sensorId,
      markerId,
      userId,
      "do-not-catch-error": "",
      nocache: Date.now(),
    },
  });
  if (!response.data || typeof response.data !== "object") {
    throw new Error(`No universal marker data for ${sensorId} (markerId ${markerId})`);
  }
  return response.data;
};

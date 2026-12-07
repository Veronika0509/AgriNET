import axios from "axios";
import { installCooldownDebug } from "./cooldownDebug";

installCooldownDebug();

/**
 * Same /api/alarm endpoints the Chart page's Alarm tab uses
 * (src/pages/Chart/components/Alarm/data), as promises that reject on failure,
 * so the Alarms page can report per-unit results for bulk edits.
 */
const ALARM_API = "https://app.agrinet.us/api/alarm";

export interface UnitAlarm {
  highSetpoint: number | null;
  lowSetpoint: number | null;
  highEnabled: boolean | null;
  lowEnabled: boolean | null;
  emailsAndPhoneNumbers: (string | null)[];
  lowField: string | null;
  lowFieldLabel: string | null;
  highField: string | null;
  highFieldLabel: string | null;
  /** Minutes between repeat alarm texts while an alarm stays active. null → the alarm monitor uses 60. */
  cooldownMins?: number | null;
}

export type SetpointSide = "low" | "high";

export const hasContact = (alarm: UnitAlarm): boolean =>
  (alarm.emailsAndPhoneNumbers ?? []).some((contact) => contact !== null && contact !== "");

export const getUnitAlarm = async (sensorId: string): Promise<UnitAlarm> => {
  const response = await axios.get<UnitAlarm>(`${ALARM_API}?v=43`, {
    params: { sensorId, "do-not-catch-error": "" },
  });
  return response.data;
};

/** Field key → label for the "which value to watch" picker, e.g. { FTemp: "Temp" }. */
export const getUnitFieldLabels = async (sensorId: string): Promise<Record<string, string>> => {
  const response = await axios.get<Record<string, string>>(`${ALARM_API}/field-labels?v=43`, {
    params: { sensorId, "do-not-catch-error": "" },
  });
  return response.data;
};

// The POST endpoints answer with the unit's updated alarm settings.
const post = async (path: string): Promise<Partial<UnitAlarm>> => {
  const response = await axios.post<Partial<UnitAlarm>>(`${ALARM_API}/${path}?do-not-catch-error`);
  return response.data ?? {};
};

export const setSetpoint = (sensorId: string, side: SetpointSide, value: number) =>
  post(`${encodeURIComponent(sensorId)}/${side}-setpoint/${value}`);

export const setSetpointEnabled = (sensorId: string, side: SetpointSide, enabled: boolean) =>
  post(`${encodeURIComponent(sensorId)}/${side}-enabled/${enabled}`);

export const setSetpointField = (sensorId: string, side: SetpointSide, field: string) =>
  post(`${encodeURIComponent(sensorId)}/${side}-field/${encodeURIComponent(field)}`);

export const COOLDOWN_MIN = 1;
export const COOLDOWN_MAX = 1440;
/** Used by the alarm monitor when a unit has no cooldown set. */
export const COOLDOWN_DEFAULT = 60;
export const COOLDOWN_PRESETS = [5, 10, 20, 30, 60, 120, 240];

/** Error text for an invalid cooldown, or null when it can be sent. */
export const cooldownError = (raw: string): string | null => {
  const text = raw.trim();
  if (!/^\d+$/.test(text)) return "Enter a whole number of minutes";
  const minutes = Number(text);
  if (minutes < COOLDOWN_MIN || minutes > COOLDOWN_MAX) return `Cooldown must be ${COOLDOWN_MIN} to ${COOLDOWN_MAX} minutes`;
  return null;
};

export const setCooldown = (sensorId: string, minutes: number) =>
  post(`${encodeURIComponent(sensorId)}/cooldown/${minutes}`);

/** The server's plain-text message for a 400, e.g. "Cooldown must be 1 to 1440 minutes"; otherwise null. */
export const badRequestMessage = (error: unknown): string | null => {
  if (!axios.isAxiosError(error) || error.response?.status !== 400) return null;
  const data = error.response.data;
  return typeof data === "string" && data.trim() !== "" ? data.trim() : null;
};

/** Runs tasks with at most `limit` in flight, so a long unit list doesn't flood the server. */
export const runLimited = async <T, R>(
  items: T[],
  limit: number,
  task: (item: T) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> => {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      try {
        results[index] = { status: "fulfilled", value: await task(items[index]) };
      } catch (reason) {
        results[index] = { status: "rejected", reason };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
};

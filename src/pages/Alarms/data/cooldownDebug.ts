import axios, { type AxiosResponse } from "axios";

/**
 * Dev-only console logging for testing the alarm cooldown (Jeff's checklist, unit ANM02657).
 * Nothing here runs in a release build.
 *
 * Turn off the app's own cooldown check (checklist step "send 0 to the server"):
 *   localStorage.setItem("cooldownSkipCheck", "1")   → then reload
 *   localStorage.removeItem("cooldownSkipCheck")     → back to normal
 */
const ENABLED = import.meta.env.DEV;
/** Console logging of every alarm call. Off to keep the console clean; set to true when testing the cooldown. */
const LOG_ENABLED = false;
const PREFIX = "%c[Cooldown]";
const STYLE = "color:#fff;background:#2e7d32;padding:1px 4px;border-radius:3px";

export const cooldownLog = (...args: unknown[]) => {
  if (ENABLED && LOG_ENABLED) console.log(PREFIX, STYLE, ...args);
};

export const skipAppCheck = (): boolean =>
  ENABLED && typeof localStorage !== "undefined" && localStorage.getItem("cooldownSkipCheck") === "1";

const summary = (data: unknown) => {
  if (!data || typeof data !== "object") return data;
  const d = data as Record<string, unknown>;
  return {
    cooldownMins: d.cooldownMins,
    highSetpoint: d.highSetpoint,
    lowSetpoint: d.lowSetpoint,
    highEnabled: d.highEnabled,
    lowEnabled: d.lowEnabled,
  };
};

const isAlarmCall = (url?: string) => !!url && url.includes("/api/alarm") && !url.includes("/field-labels");

let installed = false;

/** Logs every /api/alarm request and answer (Chart Alarm window and Alarms page both go through axios). */
export const installCooldownDebug = () => {
  if (!ENABLED || installed) return;
  installed = true;
  if (skipAppCheck()) {
    console.warn(PREFIX, STYLE, "App check is OFF (localStorage.cooldownSkipCheck = 1): invalid values go to the server");
  }
  if (!LOG_ENABLED) return;

  axios.interceptors.request.use((config) => {
    if (isAlarmCall(config.url)) {
      (config as { __started?: number }).__started = performance.now();
      const sensorId = (config.params as Record<string, unknown> | undefined)?.sensorId;
      cooldownLog(
        `→ ${config.method?.toUpperCase()} ${config.url}${sensorId ? `  sensorId=${sensorId}` : ""}`,
        { Version: config.headers?.["Version"] ?? axios.defaults.headers.common["Version"] },
      );
    }
    return config;
  });

  const ms = (r: { config?: unknown }) => {
    const started = (r.config as { __started?: number } | undefined)?.__started;
    return started ? `${Math.round(performance.now() - started)} ms` : "";
  };

  axios.interceptors.response.use(
    (response: AxiosResponse) => {
      if (isAlarmCall(response.config.url)) {
        cooldownLog(
          `← ${response.status} ${response.config.method?.toUpperCase()} ${response.config.url} ${ms(response)}`,
          summary(response.data),
        );
      }
      return response;
    },
    (error) => {
      if (axios.isAxiosError(error) && isAlarmCall(error.config?.url)) {
        console.warn(
          PREFIX,
          STYLE,
          `✗ ${error.response?.status ?? "network error"} ${error.config?.method?.toUpperCase()} ${error.config?.url} ${ms(error)}`,
          error.response?.data ?? error.message,
        );
      }
      return Promise.reject(error);
    },
  );
};

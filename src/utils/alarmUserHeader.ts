import axios from "axios";

/**
 * Every alarm call (/api/alarm/...) carries the signed-in user, like the app's other calls.
 *
 * Jeff's Alarm Cooldown guide (Dec 2026, "Known security issue"): the server will start requiring
 * the user on all /api/alarm addresses and checking the unit belongs to that user's site groups.
 * The app has to send it before that check is switched on ("Ship the app change first"), or the
 * Alarms page and the chart's Alarm window stop working. The server reads the User header or the
 * userId parameter, so both are sent.
 *
 * One interceptor covers every alarm call site (Alarms page and the Chart page's Alarm window).
 */
const ALARM_API = "https://app.agrinet.us/api/alarm";

export const installAlarmUserHeader = () => {
  axios.interceptors.request.use((config) => {
    if (!config.url?.startsWith(ALARM_API)) return config;
    // Set at login, removed at logout.
    const userId = localStorage.getItem("userId");
    if (!userId) return config;
    config.headers.set("User", userId);
    config.params = { ...(config.params ?? {}), userId };
    return config;
  });
};

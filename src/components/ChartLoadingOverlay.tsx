import { IonSpinner } from "@ionic/react";
import { useSyncExternalStore } from "react";

/*
 * Preloader shown while a chart's data comes from the server, before the chart page opens.
 * Wrap the request in withChartLoading(); <ChartLoadingOverlay/> (mounted once in App) shows the spinner.
 */

let pending = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

/** Shows the chart preloader until the task finishes (success or error). */
export async function withChartLoading<T>(task: () => Promise<T>): Promise<T> {
  pending += 1;
  notify();
  try {
    return await task();
  } finally {
    pending -= 1;
    notify();
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const isLoading = () => pending > 0;

export const ChartLoadingOverlay = () => {
  const loading = useSyncExternalStore(subscribe, isLoading);
  if (!loading) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 30000,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "12px",
        background: "rgba(0, 0, 0, 0.35)",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "10px",
          padding: "20px 28px",
          borderRadius: "12px",
          background: "var(--ion-background-color, #fff)",
          color: "var(--ion-text-color, #000)",
          boxShadow: "0 4px 16px rgba(0, 0, 0, 0.25)",
        }}
      >
        <IonSpinner name="crescent" color="primary" />
        <span style={{ fontSize: "14px" }}>Loading chart…</span>
      </div>
    </div>
  );
};

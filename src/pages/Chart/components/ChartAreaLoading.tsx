import { IonSpinner } from "@ionic/react";
import { useCallback, useRef, useState } from "react";

/**
 * Per-chart loading flags for the chart page.
 * withLoading(key, fetcher) returns the fetcher wrapped so that `loading[key]` is true while it runs.
 * Overlapping requests for the same key are counted, so the flag clears only after the last one.
 */
export function useChartLoading<K extends string>() {
  const counts = useRef<Record<string, number>>({});
  const [loading, setLoading] = useState<Partial<Record<K, boolean>>>({});

  const withLoading = useCallback(
    <A extends unknown[], R>(key: K, fetcher: (...args: A) => Promise<R>) =>
      async (...args: A): Promise<R> => {
        counts.current[key] = (counts.current[key] ?? 0) + 1;
        setLoading((prev) => ({ ...prev, [key]: true }));
        try {
          return await fetcher(...args);
        } finally {
          counts.current[key] -= 1;
          if (counts.current[key] <= 0) {
            counts.current[key] = 0;
            setLoading((prev) => ({ ...prev, [key]: false }));
          }
        }
      },
    [],
  );

  return { loading, withLoading };
}

/**
 * Spinner over a chart while its data loads. Put it inside a `position: relative` box
 * that wraps the chart's div; it hides together with its chart section.
 */
export const ChartAreaSpinner = ({ show }: { show: boolean | undefined }) => {
  if (!show) return null;
  return (
    <div
      role="status"
      aria-label="Loading chart"
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 5,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        pointerEvents: "none",
      }}
    >
      <IonSpinner name="crescent" color="primary" />
    </div>
  );
};

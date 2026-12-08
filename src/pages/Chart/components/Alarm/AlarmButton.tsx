import { createContext, useContext } from "react";
import { IonButton, IonIcon } from "@ionic/react";
import { alarmOutline } from "ionicons/icons";
import s from "./AlarmButton.module.css";

/** The unit's current alarm setpoints, as the Chart page holds them (kept in step with the Alarm window). */
export interface AlarmSummary {
  /** false until the alarm read has come back */
  loaded: boolean;
  low: number;
  high: number;
  lowEnabled: boolean;
  highEnabled: boolean;
  lowLabel: string;
  highLabel: string;
}

export const AlarmSummaryContext = createContext<AlarmSummary | null>(null);

const format = (value: number) =>
  Number.isFinite(value) ? String(Math.round(value * 100) / 100) : "–";

interface AlarmButtonProps {
  className?: string;
  onClick: () => void;
}

/**
 * The chart pages' alarm button. Shows the active setpoints on the button itself
 * ("Low 32 · High 85"), or "Add Alarm" when no alarm is on.
 */
export const AlarmButton = ({ className, onClick }: AlarmButtonProps) => {
  const summary = useContext(AlarmSummaryContext);
  const parts: { key: string; text: string; title: string }[] = [];
  if (summary?.loaded) {
    if (summary.lowEnabled) {
      parts.push({
        key: "low",
        text: `Low ${format(summary.low)}`,
        title: `Low alarm: ${summary.lowLabel || "value"} below ${format(summary.low)}`,
      });
    }
    if (summary.highEnabled) {
      parts.push({
        key: "high",
        text: `High ${format(summary.high)}`,
        title: `High alarm: ${summary.highLabel || "value"} above ${format(summary.high)}`,
      });
    }
  }
  const active = parts.length > 0;

  return (
    <IonButton
      fill="outline"
      className={`${className ?? ""} ${active ? s.active : ""}`}
      onClick={onClick}
      title={active ? parts.map((p) => p.title).join("\n") : "Add an alarm for this unit"}
      aria-label={active ? `Alarm settings. ${parts.map((p) => p.title).join(". ")}` : "Add Alarm"}
    >
      <IonIcon slot="start" icon={alarmOutline}></IonIcon>
      {active ? (
        <span className={s.setpoints}>
          {parts.map((p, i) => (
            <span key={p.key} className={s.setpoint}>
              {i > 0 && <span className={s.dot} aria-hidden="true">·</span>}
              {p.text}
            </span>
          ))}
        </span>
      ) : (
        "Add Alarm"
      )}
    </IonButton>
  );
};

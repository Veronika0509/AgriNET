import { useEffect, useState } from "react";
import { cooldownLog, skipAppCheck } from "../data/cooldownDebug";
import { IonSelect, IonSelectOption, IonSpinner, useIonAlert, useIonToast } from "@ionic/react";
import s from "./CooldownControl.module.css";
import {
  badRequestMessage,
  COOLDOWN_DEFAULT,
  COOLDOWN_MAX,
  COOLDOWN_MIN,
  COOLDOWN_PRESETS,
  cooldownError,
  setCooldown,
  type UnitAlarm,
} from "../data/alarmsApi";

export const COOLDOWN_LABEL = "Repeat alarm text every";
export const COOLDOWN_HELP = "While an alarm stays active, it is texted again after this many minutes.";

const DEFAULT_OPTION = "default";
const CUSTOM_OPTION = "custom";
/** The saved custom value, listed so the select can show it; picking "Custom…" again edits it. */
const SAVED_CUSTOM_OPTION = "saved-custom";

interface CooldownControlProps {
  sensorId: string;
  /** Saved value from the alarm read: undefined while loading, null when the unit has none. */
  value: number | null | undefined;
  /** Called with the unit's full alarm settings the server sends back after a save. */
  onSaved: (alarm: Partial<UnitAlarm>) => void;
  /** "form" fits the Alarms page sheet, "chart" the Chart page's Alarm window. */
  variant?: "form" | "chart";
}

const optionFor = (value: number | null | undefined) => {
  if (value === null || value === undefined) return DEFAULT_OPTION;
  return COOLDOWN_PRESETS.includes(value) ? String(value) : SAVED_CUSTOM_OPTION;
};

/**
 * Per-unit alarm cooldown: minutes between repeat alarm texts while an alarm stays active.
 * Saves on change through POST /api/alarm/{sensorId}/cooldown/{minutes}.
 */
export const CooldownControl = ({ sensorId, value, onSaved, variant = "form" }: CooldownControlProps) => {
  const [presentAlert] = useIonAlert();
  const [presentToast] = useIonToast();
  const [saving, setSaving] = useState(false);
  // Bumped to remount the select, which puts it back on the saved value after a cancel or failed save.
  const [resetKey, setResetKey] = useState(0);
  const revert = () => setResetKey((k) => k + 1);

  useEffect(() => {
    if (value === undefined) {
      cooldownLog(`${sensorId} (${variant}): loading…`);
      return;
    }
    const option = optionFor(value);
    const shown =
      option === DEFAULT_OPTION ? `${COOLDOWN_DEFAULT} (default)` : option === SAVED_CUSTOM_OPTION ? `Custom ${value} min` : `${value} min`;
    cooldownLog(`${sensorId} (${variant}): cooldownMins = ${value} → shown as "${shown}"`);
  }, [sensorId, value, variant]);

  const toast = (message: string, color: "success" | "danger" | "warning") =>
    presentToast({ message, color, duration: 3000, position: "bottom" });

  const save = async (minutes: number) => {
    if (minutes === value) {
      cooldownLog(`${sensorId}: ${minutes} is already saved, nothing sent`);
      revert();
      return;
    }
    cooldownLog(`${sensorId}: saving ${minutes} (was ${value ?? "null"})`);
    setSaving(true);
    try {
      const alarm = await setCooldown(sensorId, minutes);
      cooldownLog(`${sensorId}: saved ✓ server returned cooldownMins = ${alarm.cooldownMins}`, alarm);
      onSaved(alarm);
      toast(`Repeat alarm text every ${alarm.cooldownMins ?? minutes} min`, "success");
    } catch (error) {
      const message = badRequestMessage(error);
      cooldownLog(
        `${sensorId}: save FAILED → ${message ? `400 "${message}"` : "other error, usual save-failed message"}; control back to ${value ?? "null"}`,
        error,
      );
      toast(message ?? "Could not save. Please try again.", "danger");
    } finally {
      setSaving(false);
      revert();
    }
  };

  const askCustom = () =>
    presentAlert({
      header: "Custom cooldown",
      message: `Whole number of minutes, ${COOLDOWN_MIN} to ${COOLDOWN_MAX}.`,
      inputs: [
        {
          name: "minutes",
          type: "number",
          min: COOLDOWN_MIN,
          max: COOLDOWN_MAX,
          value: value ?? "",
          placeholder: "Minutes",
          attributes: { inputmode: "numeric", step: 1 },
        },
      ],
      buttons: [
        { text: "Cancel", role: "cancel", handler: revert },
        {
          text: "Save",
          handler: (data: { minutes?: string | number }) => {
            const raw = String(data?.minutes ?? "");
            const error = cooldownError(raw);
            if (error && skipAppCheck()) {
              cooldownLog(`${sensorId}: Custom "${raw}" would be blocked ("${error}"), but app check is OFF → sending to server`);
            } else if (error) {
              cooldownLog(`${sensorId}: Custom "${raw}" BLOCKED in app, not sent: "${error}"`);
              toast(error, "warning");
              return false; // keep the alert open so the user can fix the number
            } else {
              cooldownLog(`${sensorId}: Custom "${raw}" passed app check`);
            }
            void save(Number(raw));
            return true;
          },
        },
      ],
      onDidDismiss: (event: CustomEvent) => {
        if (event.detail.role === "backdrop") revert();
      },
    });

  const onChange = (choice: string) => {
    cooldownLog(`${sensorId}: picked "${choice}"`);
    if (choice === CUSTOM_OPTION) {
      askCustom();
    } else if (choice !== DEFAULT_OPTION && choice !== SAVED_CUSTOM_OPTION && choice !== optionFor(value)) {
      void save(Number(choice));
    }
  };

  const isCustom = optionFor(value) === SAVED_CUSTOM_OPTION;

  return (
    <div className={variant === "chart" ? s.chart : s.form}>
      <div className={s.row}>
        <span className={s.label}>{COOLDOWN_LABEL}</span>
        {value === undefined || saving ? (
          <IonSpinner name="crescent" className={s.spinner} />
        ) : (
          <IonSelect
            key={resetKey}
            className={s.select}
            interface="popover"
            value={optionFor(value)}
            aria-label={COOLDOWN_LABEL}
            onIonChange={(e) => onChange(String(e.detail.value))}
          >
            {value === null && <IonSelectOption value={DEFAULT_OPTION}>{COOLDOWN_DEFAULT} (default)</IonSelectOption>}
            {COOLDOWN_PRESETS.map((minutes) => (
              <IonSelectOption key={minutes} value={String(minutes)}>
                {minutes} min
              </IonSelectOption>
            ))}
            {isCustom && <IonSelectOption value={SAVED_CUSTOM_OPTION}>Custom {value} min</IonSelectOption>}
            <IonSelectOption value={CUSTOM_OPTION}>Custom…</IonSelectOption>
          </IonSelect>
        )}
      </div>
      <p className={s.help}>{COOLDOWN_HELP}</p>
    </div>
  );
};

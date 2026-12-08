import { useEffect, useState } from "react";
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonModal,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonTitle,
  IonToggle,
  IonToolbar,
} from "@ionic/react";
import { addOutline, closeOutline } from "ionicons/icons";
import s from "../style.module.css";
import { COOLDOWN_HELP, COOLDOWN_LABEL, CooldownControl } from "./CooldownControl";
import {
  COOLDOWN_PRESETS,
  cooldownError,
  getUnitAlarm,
  getUnitFieldLabels,
  hasContact,
  runLimited,
  setCooldown,
  setSetpoint,
  setSetpointEnabled,
  setSetpointField,
  type SetpointSide,
  type UnitAlarm,
} from "../data/alarmsApi";
import { cooldownLog } from "../data/cooldownDebug";

type Notify = (message: string, color?: "success" | "danger" | "warning") => void;
type EnabledChoice = "keep" | "on" | "off";

export interface AlarmEditTarget {
  sensorId: string;
  name: string;
  siteName: string;
  /** Marker id from the site list (the moisture chart needs it). */
  mainId?: string | number;
}

interface AlarmEditModalProps {
  /** One unit → full editor; several → the same values applied to all of them. Empty → closed. */
  targets: AlarmEditTarget[];
  alarms: Record<string, UnitAlarm | undefined>;
  onClose: () => void;
  onUpdated: (updates: Record<string, UnitAlarm>) => void;
  notify: Notify;
  /**
   * Opens the unit's chart page with its Alarm window, where emails/phones are managed.
   * `reopen` = units whose edit window comes back afterwards (the whole bulk selection).
   */
  onAddContact: (target: AlarmEditTarget, reopen: AlarmEditTarget[]) => void;
}

interface SideDraft {
  value: string;
  field: string;
  enabled: EnabledChoice;
}

const SIDES: { side: SetpointSide; label: string }[] = [
  { side: "low", label: "Low alarm" },
  { side: "high", label: "High alarm" },
];

/** Bulk cooldown choice: "keep", a preset in minutes, or "custom" (typed in cooldownCustom). */
const COOLDOWN_KEEP = "keep";
const COOLDOWN_CUSTOM = "custom";

/** How many selected units are listed before "+N more". */
const PREVIEW_COUNT = 6;

/** One change to send for a unit; each maps to one POST /api/alarm call. */
type Change =
  | { kind: "cooldown"; minutes: number }
  | { kind: "field"; side: SetpointSide; field: string }
  | { kind: "setpoint"; side: SetpointSide; value: number }
  | { kind: "enabled"; side: SetpointSide; on: boolean };

interface UnitResult {
  /** What the server has for the unit after saving (always read back, also after an error). */
  alarm: UnitAlarm;
  /** A "turn on" was left out: no email/phone or no setpoint. */
  skippedTurnOn: boolean;
  /** Changes the read-back doesn't show, e.g. "High value". Empty = all saved. */
  notSaved: string[];
  /** A call failed (the read-back decides whether anything is actually missing). */
  error: boolean;
}

/** How many times changes that didn't stick are sent again. */
const RETRY_ROUNDS = 1;

const sideName = (side: SetpointSide) => (side === "low" ? "Low" : "High");

const changeLabel = (change: Change): string => {
  switch (change.kind) {
    case "cooldown":
      return "Repeat";
    case "field":
      return `${sideName(change.side)} field`;
    case "setpoint":
      return `${sideName(change.side)} value`;
    case "enabled":
      return `${sideName(change.side)} ${change.on ? "on" : "off"}`;
  }
};

const sendChange = (sensorId: string, change: Change) => {
  switch (change.kind) {
    case "cooldown":
      return setCooldown(sensorId, change.minutes);
    case "field":
      return setSetpointField(sensorId, change.side, change.field);
    case "setpoint":
      return setSetpoint(sensorId, change.side, change.value);
    case "enabled":
      return setSetpointEnabled(sensorId, change.side, change.on);
  }
};

/** Does the unit's saved alarm show this change? */
const changeHolds = (alarm: UnitAlarm, change: Change): boolean => {
  switch (change.kind) {
    case "cooldown":
      return alarm.cooldownMins === change.minutes;
    case "field":
      return alarm[`${change.side}Field`] === change.field;
    case "setpoint": {
      const saved = alarm[`${change.side}Setpoint`];
      return saved !== null && Math.abs(Number(saved) - change.value) < 1e-6;
    }
    case "enabled":
      return Boolean(alarm[`${change.side}Enabled`]) === change.on;
  }
};

const emptyDraft: SideDraft = { value: "", field: "", enabled: "keep" };

const draftFrom = (alarm: UnitAlarm | undefined, side: SetpointSide): SideDraft =>
  alarm
    ? {
        value: alarm[`${side}Setpoint`] === null ? "" : String(alarm[`${side}Setpoint`]),
        field: alarm[`${side}Field`] ?? "",
        enabled: alarm[`${side}Enabled`] ? "on" : "off",
      }
    : emptyDraft;

export const AlarmEditModal = ({ targets, alarms, onClose, onUpdated, notify, onAddContact }: AlarmEditModalProps) => {
  const isOpen = targets.length > 0;
  const single = targets.length === 1 ? targets[0] : null;
  const singleAlarm = single ? alarms[single.sensorId] : undefined;

  const [drafts, setDrafts] = useState<Record<SetpointSide, SideDraft>>({ low: emptyDraft, high: emptyDraft });
  const [fieldLabels, setFieldLabels] = useState<Record<string, string> | null>(null);
  const [saving, setSaving] = useState(false);
  const [skipped, setSkipped] = useState<string[]>([]);
  /** Units whose changes didn't all save, with what is missing, e.g. "Block 4 (High value)". */
  const [notSaved, setNotSaved] = useState<string[]>([]);
  const [showAllTargets, setShowAllTargets] = useState(false);
  const [cooldownChoice, setCooldownChoice] = useState<string>(COOLDOWN_KEEP);
  const [cooldownCustom, setCooldownCustom] = useState("");

  // Reset the form whenever the modal opens for a new set of units.
  const targetKey = targets.map((t) => t.sensorId).join(",");
  useEffect(() => {
    if (!isOpen) return;
    setSkipped([]);
    setNotSaved([]);
    setShowAllTargets(false);
    setCooldownChoice(COOLDOWN_KEEP);
    setCooldownCustom("");
    setDrafts({ low: draftFrom(singleAlarm, "low"), high: draftFrom(singleAlarm, "high") });
    setFieldLabels(null);
    if (!single) return;
    let cancelled = false;
    getUnitFieldLabels(single.sensorId)
      .then((labels) => !cancelled && setFieldLabels(labels))
      .catch(() => !cancelled && setFieldLabels({}));
    return () => {
      cancelled = true;
    };
    // singleAlarm is read once per opening on purpose: the form must not reset while editing.
  }, [targetKey, isOpen]); // eslint-disable-line

  const update = (side: SetpointSide, patch: Partial<SideDraft>) =>
    setDrafts((prev) => ({ ...prev, [side]: { ...prev[side], ...patch } }));

  const canEnableSingle = singleAlarm ? hasContact(singleAlarm) : true;
  // Bulk: units whose alarms can't be turned on because they have nowhere to send them.
  const withoutContact = single ? [] : targets.filter((t) => alarms[t.sensorId] && !hasContact(alarms[t.sensorId] as UnitAlarm));

  /** Bulk cooldown to apply: null = no change. */
  const bulkCooldown = (): string | null => {
    if (single || cooldownChoice === COOLDOWN_KEEP) return null;
    return cooldownChoice === COOLDOWN_CUSTOM ? cooldownCustom.trim() : cooldownChoice;
  };

  const nothingToApply =
    !single &&
    cooldownChoice === COOLDOWN_KEEP &&
    SIDES.every(({ side }) => drafts[side].value.trim() === "" && drafts[side].enabled === "keep");

  /** What to change on one unit, compared with what it has now. */
  const planFor = (sensorId: string): { changes: Change[]; skippedTurnOn: boolean } => {
    const current = alarms[sensorId];
    const changes: Change[] = [];
    let skippedTurnOn = false;
    const cooldown = bulkCooldown();
    if (cooldown !== null && Number(cooldown) !== current?.cooldownMins) {
      changes.push({ kind: "cooldown", minutes: Number(cooldown) });
    }
    for (const { side } of SIDES) {
      const draft = drafts[side];
      const before = draftFrom(current, side);
      if (single && draft.field && draft.field !== before.field) {
        changes.push({ kind: "field", side, field: draft.field });
      }
      // The server has no "clear setpoint" call, so an empty box leaves the value as is.
      if (draft.value.trim() !== "" && (!single || Number(draft.value) !== Number(before.value))) {
        changes.push({ kind: "setpoint", side, value: Number(draft.value) });
      }
      if (draft.enabled === "keep" || draft.enabled === before.enabled) continue;
      const turnOn = draft.enabled === "on";
      const hasValue = draft.value.trim() !== "" || (current && current[`${side}Setpoint`] !== null);
      // Same rule as the Chart page: no alarm without somewhere to send it (and a value to watch).
      if (turnOn && current && (!hasContact(current) || !hasValue)) {
        skippedTurnOn = true;
        continue;
      }
      changes.push({ kind: "enabled", side, on: turnOn });
    }
    return { changes, skippedTurnOn };
  };

  /**
   * Sends one unit's changes one by one, then reads the unit back and checks every change is really there.
   *
   * Each server setter loads the unit from a cache that can be up to 5 minutes old and saves the whole alarm row,
   * so a later call can quietly undo an earlier one. Whatever didn't stick is sent again (up to RETRY_ROUNDS),
   * and the table always gets what the server has, even after a failed call.
   */
  const applyToUnit = async (sensorId: string): Promise<UnitResult> => {
    const { changes, skippedTurnOn } = planFor(sensorId);
    let error = false;
    let pending = changes;
    let saved: UnitAlarm | undefined;

    for (let round = 0; round <= RETRY_ROUNDS && pending.length > 0; round++) {
      if (round > 0) {
        cooldownLog(`${sensorId}: not saved after round ${round}, sending again: ${pending.map(changeLabel).join(", ")}`);
      }
      for (const change of pending) {
        try {
          await sendChange(sensorId, change);
        } catch {
          error = true;
          break; // stop this unit; what did get saved is read back below
        }
      }
      // GET /api/alarm is not cached: this is what the database really has now.
      saved = await getUnitAlarm(sensorId);
      pending = changes.filter((change) => !changeHolds(saved as UnitAlarm, change));
      if (error) break;
    }
    if (!saved) saved = await getUnitAlarm(sensorId); // nothing to send
    return { alarm: saved, skippedTurnOn, notSaved: pending.map(changeLabel), error };
  };

  const save = async () => {
    const cooldown = bulkCooldown();
    const invalidCooldown = cooldown === null ? null : cooldownError(cooldown);
    if (invalidCooldown) {
      notify(`${COOLDOWN_LABEL}: ${invalidCooldown}`, "warning");
      return;
    }
    for (const { side, label } of SIDES) {
      const raw = drafts[side].value.trim();
      if (raw !== "" && !Number.isFinite(Number(raw))) {
        notify(`${label}: value must be a number`, "warning");
        return;
      }
      if (single && drafts[side].enabled === "on" && raw === "") {
        notify(`${label}: enter a value before turning it on`, "warning");
        return;
      }
    }

    setSaving(true);
    setSkipped([]);
    setNotSaved([]);
    const ids = targets.map((t) => t.sensorId);
    const results = await runLimited(ids, 4, applyToUnit);

    const updates: Record<string, UnitAlarm> = {};
    const failed: string[] = [];
    const notTurnedOn: string[] = [];
    results.forEach((result, index) => {
      const target = targets[index];
      if (result.status === "rejected") {
        // Even the read-back failed: we don't know what this unit has now.
        failed.push(`${target.name} (no answer from the server, reload to see its settings)`);
        return;
      }
      const unit = result.value;
      updates[target.sensorId] = unit.alarm;
      if (unit.notSaved.length > 0) {
        failed.push(`${target.name} (${unit.notSaved.join(", ")})`);
      } else if (unit.error) {
        // A call failed but everything asked for is on the server anyway.
        cooldownLog(`${target.sensorId}: a call failed, but the read-back shows every change saved`);
      }
      if (unit.skippedTurnOn) notTurnedOn.push(target.name);
    });
    // The table shows what the server has for every unit that answered, failed ones included.
    onUpdated(updates);
    setSaving(false);

    if (failed.length > 0) {
      // Keep the sheet open so the user sees what didn't save and can try again.
      setNotSaved(failed);
      setSkipped(notTurnedOn);
      notify(
        failed.length === targets.length ? "Could not save. Please try again." : `Not saved on ${failed.length} of ${targets.length} units`,
        "danger",
      );
      return;
    }
    if (notTurnedOn.length > 0) {
      // Keep the sheet open so the user sees which units weren't turned on.
      setSkipped(notTurnedOn);
      notify("Saved, but some alarms couldn't be turned on", "warning");
      return;
    }
    notify(single ? "Alarm saved" : `Saved for ${ids.length} units`, "success");
    onClose();
  };

  return (
    <IonModal isOpen={isOpen} onDidDismiss={onClose} initialBreakpoint={1} breakpoints={[0, 1]} className={s.modal}>
      <IonHeader>
        <IonToolbar>
          <IonTitle>{single ? single.name : `${targets.length} units selected`}</IonTitle>
          <IonButtons slot="end">
            <IonButton onClick={onClose} aria-label="Close">
              <IonIcon slot="icon-only" icon={closeOutline} />
            </IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>
      <IonContent className={s.modalContent}>
        <div className={s.form}>
          {single ? (
            <p className={s.formSubtitle}>
              {single.siteName} · {single.sensorId}
            </p>
          ) : (
            <>
              <div className={s.selectedUnits}>
                {(showAllTargets ? targets : targets.slice(0, PREVIEW_COUNT)).map((target) => (
                  <span key={target.sensorId} className={s.selectedChip} title={`${target.name} · ${target.sensorId} · ${target.siteName}`}>
                    {target.name}
                    <span className={s.selectedChipId}>{target.sensorId}</span>
                  </span>
                ))}
                {targets.length > PREVIEW_COUNT && (
                  <button type="button" className={s.selectedMore} onClick={() => setShowAllTargets((v) => !v)}>
                    {showAllTargets ? "Show less" : `+${targets.length - PREVIEW_COUNT} more`}
                  </button>
                )}
              </div>
              <p className={s.formSubtitle}>Empty fields and “No change” keep each unit’s current setting.</p>
            </>
          )}

          {SIDES.map(({ side, label }) => (
            <section key={side} className={s.formSection}>
              <h3 className={s.formSectionTitle}>{label}</h3>

              {single && (
                <div className={s.formRow}>
                  <span className={s.formLabel}>Field</span>
                  <IonSelect
                    className={s.formControl}
                    interface="popover"
                    value={drafts[side].field}
                    placeholder={fieldLabels === null ? "Loading…" : "—"}
                    disabled={!fieldLabels || Object.keys(fieldLabels).length === 0}
                    aria-label={`${label} field`}
                    onIonChange={(e) => update(side, { field: e.detail.value })}
                  >
                    {fieldLabels &&
                      Object.entries(fieldLabels).map(([key, fieldLabel]) => (
                        <IonSelectOption key={key} value={key}>
                          {fieldLabel}
                        </IonSelectOption>
                      ))}
                  </IonSelect>
                </div>
              )}

              <div className={s.formRow}>
                <span className={s.formLabel}>Setpoint</span>
                <IonInput
                  className={s.formControl}
                  type="number"
                  inputmode="decimal"
                  value={drafts[side].value}
                  placeholder={single ? "Enter value" : "No change"}
                  aria-label={`${label} setpoint`}
                  onIonInput={(e) => update(side, { value: String(e.detail.value ?? "") })}
                />
              </div>

              <div className={s.formRow}>
                <span className={s.formLabel}>Alarm</span>
                {single ? (
                  <div className={s.formToggle}>
                    <span className={drafts[side].enabled === "on" ? s.stateOn : s.stateOff}>
                      {drafts[side].enabled === "on" ? "On" : "Off"}
                    </span>
                    <IonToggle
                      checked={drafts[side].enabled === "on"}
                      disabled={!canEnableSingle && drafts[side].enabled !== "on"}
                      aria-label={`${label} on`}
                      onIonChange={(e) => update(side, { enabled: e.detail.checked ? "on" : "off" })}
                    />
                  </div>
                ) : (
                  <IonSelect
                    className={s.formControl}
                    interface="popover"
                    value={drafts[side].enabled}
                    aria-label={`${label} on or off`}
                    onIonChange={(e) => update(side, { enabled: e.detail.value })}
                  >
                    <IonSelectOption value="keep">No change</IonSelectOption>
                    <IonSelectOption value="on">Turn on</IonSelectOption>
                    <IonSelectOption value="off">Turn off</IonSelectOption>
                  </IonSelect>
                )}
              </div>
            </section>
          ))}

          <section className={s.formSection}>
            <h3 className={s.formSectionTitle}>Repeat alarm text</h3>
            {single ? (
              <CooldownControl
                sensorId={single.sensorId}
                value={singleAlarm ? singleAlarm.cooldownMins ?? null : undefined}
                onSaved={(saved) => singleAlarm && onUpdated({ [single.sensorId]: { ...singleAlarm, ...saved } })}
              />
            ) : (
              <>
                <div className={s.formRow}>
                  <span className={s.formLabel}>Every</span>
                  <IonSelect
                    className={s.formControl}
                    interface="popover"
                    value={cooldownChoice}
                    aria-label={COOLDOWN_LABEL}
                    onIonChange={(e) => setCooldownChoice(String(e.detail.value))}
                  >
                    <IonSelectOption value={COOLDOWN_KEEP}>No change</IonSelectOption>
                    {COOLDOWN_PRESETS.map((minutes) => (
                      <IonSelectOption key={minutes} value={String(minutes)}>
                        {minutes} min
                      </IonSelectOption>
                    ))}
                    <IonSelectOption value={COOLDOWN_CUSTOM}>Custom…</IonSelectOption>
                  </IonSelect>
                </div>
                {cooldownChoice === COOLDOWN_CUSTOM && (
                  <div className={s.formRow}>
                    <span className={s.formLabel}>Minutes</span>
                    <IonInput
                      className={s.formControl}
                      type="number"
                      inputmode="numeric"
                      min={1}
                      max={1440}
                      step="1"
                      value={cooldownCustom}
                      placeholder="1 to 1440"
                      aria-label="Custom cooldown in minutes"
                      onIonInput={(e) => setCooldownCustom(String(e.detail.value ?? ""))}
                    />
                  </div>
                )}
                <p className={s.formSubtitle}>{COOLDOWN_HELP}</p>
              </>
            )}
          </section>

          {single && !canEnableSingle && (
            <div className={s.hint}>
              <span>This unit has no email or phone number, so its alarms can&apos;t be turned on.</span>
              <IonButton fill="outline" size="small" className={s.hintButton} onClick={() => onAddContact(single, [single])}>
                Add email or phone
              </IonButton>
            </div>
          )}
          {withoutContact.length > 0 && (
            <div className={s.hint}>
              <span>
                No email or phone number on {withoutContact.length === targets.length ? "any of these units" : `${withoutContact.length} of ${targets.length} units`}, so
                their alarms can&apos;t be turned on:
              </span>
              <span className={s.hintSub}>Tap a unit to add an email or phone:</span>
              <div className={s.hintUnits}>
                {withoutContact.map((t) => (
                  <button
                    key={t.sensorId}
                    type="button"
                    className={s.addContactChip}
                    onClick={() => onAddContact(t, targets)}
                    aria-label={`Add email or phone for ${t.name}`}
                  >
                    <IonIcon icon={addOutline} aria-hidden="true" />
                    {t.name}
                    <span className={s.selectedChipId}>{t.sensorId}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {notSaved.length > 0 && (
            <div className={s.hint}>
              <span>Not saved (the list shows what these units have now). Press {single ? "Save" : "Apply"} to try again:</span>
              <ul className={s.hintList}>
                {notSaved.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          )}
          {skipped.length > 0 && (
            <p className={s.hint}>Not turned on (no email/phone or no setpoint): {skipped.join(", ")}</p>
          )}

          <div className={s.formActions}>
            <IonButton fill="outline" className={s.outlineButton} onClick={onClose} disabled={saving}>
              Cancel
            </IonButton>
            <IonButton className={s.solidButton} onClick={save} disabled={saving || nothingToApply}>
              {saving ? <IonSpinner name="crescent" /> : single ? "Save" : `Apply to ${targets.length}`}
            </IonButton>
          </div>
        </div>
      </IonContent>
    </IonModal>
  );
};

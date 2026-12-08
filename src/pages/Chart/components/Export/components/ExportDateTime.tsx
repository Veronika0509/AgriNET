import React from "react";
import {IonDatetime, IonDatetimeButton, IonModal} from "@ionic/react";
import s from '../../../style.module.css'

interface ExportDateTimeProps {
  type: string;
  /** Time zone of the picker, shown under the label; default "UTC". */
  timeZoneLabel?: string;
  // Makes the datetime id unique when several Export modals are on one page (moist has 3)
  idPrefix?: string;
  value: string | null;
  setValue: (value: string | null) => void;
}

/** One row of the export date range: "From"/"To" with its time zone, and the date-time button. */
export const ExportDateTime: React.FC<ExportDateTimeProps> = ({type, idPrefix, value, setValue, timeZoneLabel}) => {
  const datetimeId = idPrefix ? `${idPrefix}-${type}-datetime` : `${type}-datetime`
  return (
    <div className={s.export_dateRow}>
      <div className={s.export_dateLabel}>
        <span className={s.export_dateTitle}>{type === 'to' ? 'To' : 'From'}</span>
        <span className={s.export_hint}>{timeZoneLabel ?? 'UTC'}</span>
      </div>
      <IonDatetimeButton datetime={datetimeId} className={s.export_dateButton}></IonDatetimeButton>
      <IonModal keepContentsMounted={true} className={s.datetimePicker_modal}>
        <IonDatetime id={datetimeId} value={value} onIonChange={(e) => setValue(e.detail.value as string)}  show-default-buttons="true"></IonDatetime>
      </IonModal>
    </div>
  )
}

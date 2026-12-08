import {
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonLabel,
  IonModal,
  IonSegment,
  IonSegmentButton,
  IonSpinner,
  IonTitle,
  IonToolbar
} from "@ionic/react";
import {alertCircleOutline, calendarOutline, closeOutline, download} from "ionicons/icons";
import React, {useEffect, useRef, useState} from "react";
import {ExportDateTime} from "./components/ExportDateTime";
import s from '../../style.module.css'
import {validateDates} from "./functions/validateDates";
import {formatDateToISO} from "./functions/formatDate";

interface ExportProps {
  chartCode: string,
  sensorId: string,
  userId: string | number,
  // Dates currently selected in the chart page TopSection
  startDate?: string,
  endDate?: string,
  /**
   * Builds the file in the app instead of the server's api/chart/export (which has no
   * chartCode for universal charts). Gets the chosen range (local "yyyy-MM-ddTHH:mm:ss.SSS").
   */
  onDownload?: (fromDate: string, toDate: string, format: 'csv' | 'tab') => Promise<void>
  /** Time zone of the From/To pickers; default "UTC". */
  timeZoneLabel?: string
}

export const Export: React.FC<ExportProps> = ({chartCode, sensorId, userId, startDate, endDate, onDownload, timeZoneLabel}) => {
  const toDateValue: string = formatDateToISO(new Date())
  const fromDateValue = new Date(toDateValue)
  const [fromDate, setFromDate] = useState(formatDateToISO(new Date(fromDateValue.setDate(new Date(toDateValue).getDate() - 30))))
  const [toDate, setToDate] = useState(toDateValue)
  const [reportDuration, setRepostDuration] = useState(30)
  const [format, setFormat] = useState('Comma-separated')
  const [validationResult, setValidationResult] = useState<string | undefined>(undefined)
  // true once the user changes a date inside the modal; otherwise the TopSection dates are used
  const [isDateEditedInModal, setIsDateEditedInModal] = useState(false)
  const mModal = useRef<HTMLIonModalElement>(null);
  const mstModal = useRef<HTMLIonModalElement>(null);
  const mSumModal = useRef<HTMLIonModalElement>(null);
  const tempRhModal = useRef<HTMLIonModalElement>(null);
  const weather_leafModal = useRef<HTMLIonModalElement>(null);
  const universalModal = useRef<HTMLIonModalElement>(null);
  const [isDownloading, setIsDownloading] = useState(false)
  const [downloadError, setDownloadError] = useState<string | undefined>(undefined)

  const modalRefs: Record<string, React.RefObject<HTMLIonModalElement>> = {
    m: mModal,
    mst: mstModal,
    mSum: mSumModal,
    tempRh: tempRhModal,
    weather_leaf: weather_leafModal,
    universal: universalModal,
  };

  useEffect(() => {
    if (validateDates(fromDate, toDate)) {
      setRepostDuration(0)
      setValidationResult(validateDates(fromDate, toDate))
    } else {
      const fromDateTime: Date = new Date(fromDate)
      const toDateTime: Date = new Date(toDate)
      fromDateTime.setHours(0, 0, 0, 0);
      toDateTime.setHours(0, 0, 0, 0);
      const differenceInDays = Math.ceil((toDateTime.getTime() - fromDateTime.getTime()) / (1000 * 60 * 60 * 24));
      setRepostDuration(differenceInDays)
      setValidationResult(undefined)
    }
  }, [fromDate, toDate]);

  // Each time the modal opens, start from the dates chosen in the TopSection
  const onModalWillPresent = () => {
    setIsDateEditedInModal(false)
    if (startDate && !isNaN(new Date(startDate).getTime())) {
      setFromDate(formatDateToISO(new Date(startDate)))
    }
    if (endDate && !isNaN(new Date(endDate).getTime())) {
      setToDate(formatDateToISO(new Date(endDate)))
    }
  }

  const getTopSectionDate = (date: string | undefined, fallback: string) =>
    date && !isNaN(new Date(date).getTime()) ? formatDateToISO(new Date(date)) : fallback

  const onDownloadClick = async () => {
    // Unless the user picked other dates in the modal, export exactly the TopSection range
    const exportFromDate = isDateEditedInModal ? fromDate : getTopSectionDate(startDate, fromDate)
    const exportToDate = isDateEditedInModal ? toDate : getTopSectionDate(endDate, toDate)
    if (onDownload) {
      setIsDownloading(true)
      setDownloadError(undefined)
      try {
        await onDownload(exportFromDate, exportToDate, format === 'Comma-separated' ? 'csv' : 'tab')
        modalRefs[chartCode]?.current?.dismiss()
      } catch (error) {
        console.error('Export failed:', error)
        setDownloadError('Could not load the data. Please try again.')
      } finally {
        setIsDownloading(false)
      }
      return
    }
    const fromDateForFile = exportFromDate.replace('T', '%20').substring(0, 18)
    const toDateForFile = exportToDate.replace('T', '%20').substring(0, 18)
    const url = `https://app.agrinet.us/api/chart/export?sensorId=${sensorId}`
      + `&chartCode=${chartCode}`
      + `&fromDate=${fromDateForFile}`
      + `&toDate=${toDateForFile}`
      + `&userId=${userId}`
      + `&format=${format === 'Comma-separated' ? 'csv' : 'tab'}`;
    window.open(url, '_blank', 'location=no,width=500,height=400');
  }

  const days = `${reportDuration} ${reportDuration === 1 ? 'day' : 'days'}`
  const dismiss = () => modalRefs[chartCode]?.current?.dismiss()

  return (
    <div>
      <IonButton fill='solid' id={chartCode}>
        <IonIcon icon={download} slot="start"/>
        Export
      </IonButton>
      <IonModal trigger={chartCode} ref={modalRefs[chartCode]} onWillPresent={onModalWillPresent}
                className={s.export_modal}>
        <IonHeader>
          <IonToolbar>
            <IonTitle>Export Chart Data</IonTitle>
            <IonButtons slot='end'>
              <IonButton onClick={dismiss} aria-label="Close">
                <IonIcon slot="icon-only" icon={closeOutline}/>
              </IonButton>
            </IonButtons>
          </IonToolbar>
        </IonHeader>
        <IonContent className={s.export_modalContent}>
          <div className={s.export_modalBody}>
            <section className={s.export_section}>
              <h3 className={s.export_sectionTitle}>Date range</h3>
              <div className={s.export_card}>
                <ExportDateTime type={'from'} idPrefix={chartCode} timeZoneLabel={timeZoneLabel} value={fromDate} setValue={(v) => { if (v !== null) { setFromDate(v); setIsDateEditedInModal(true) } }}/>
                <div className={s.export_divider}/>
                <ExportDateTime type={'to'} idPrefix={chartCode} timeZoneLabel={timeZoneLabel} value={toDate} setValue={(v) => { if (v !== null) { setToDate(v); setIsDateEditedInModal(true) } }}/>
              </div>
              {validationResult ? (
                <div className={`${s.export_message} ${s.export_messageError}`}>
                  <IonIcon icon={alertCircleOutline}/>
                  <span>{validationResult}</span>
                </div>
              ) : (
                <div className={s.export_message}>
                  <IonIcon icon={calendarOutline}/>
                  <span>Report duration: <strong>{days}</strong></span>
                </div>
              )}
            </section>

            <section className={s.export_section}>
              <h3 className={s.export_sectionTitle}>File format</h3>
              <IonSegment value={format} onIonChange={(e) => e.detail.value && setFormat(String(e.detail.value))}
                          className={s.export_segment}>
                <IonSegmentButton value="Comma-separated">
                  <IonLabel>CSV</IonLabel>
                </IonSegmentButton>
                <IonSegmentButton value="Tab-separated">
                  <IonLabel>Tab-separated</IonLabel>
                </IonSegmentButton>
              </IonSegment>
              <p className={s.export_hint}>
                {format === 'Comma-separated'
                  ? 'Values separated by commas. Opens in Excel, Numbers or Google Sheets.'
                  : 'Values separated by tabs. Pastes straight into a spreadsheet.'}
              </p>
            </section>

            {downloadError && (
              <div className={`${s.export_message} ${s.export_messageError}`}>
                <IonIcon icon={alertCircleOutline}/>
                <span>{downloadError}</span>
              </div>
            )}
          </div>
        </IonContent>
        <IonFooter className={s.export_footer}>
          <div className={s.export_footerButtons}>
            <IonButton fill='outline' onClick={dismiss}>Cancel</IonButton>
            <IonButton onClick={onDownloadClick} disabled={!!validationResult || isDownloading}>
              {isDownloading
                ? <IonSpinner name="crescent" slot="start" className={s.export_spinner}/>
                : <IonIcon icon={download} slot="start"/>}
              {isDownloading ? 'Preparing…' : 'Download'}
            </IonButton>
          </div>
        </IonFooter>
      </IonModal>
    </div>
  )
}
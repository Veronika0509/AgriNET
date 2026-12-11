import React, { useCallback, useEffect, useRef, useState } from "react";
import { IonButton, IonContent, IonIcon, IonSpinner } from "@ionic/react";
import { ChartAreaSpinner, useChartLoading } from "../../ChartAreaLoading";
import { gridOutline } from "ionicons/icons";
import type * as am5 from "@amcharts/amcharts5";
import TopSection from "../../TopSection";
import s from "../wxet/style.module.css";
import { getCurrentDatetime } from "../../DateTimePicker/functions/getCurrentDatetime";
import { getDatetime } from "../../DateTimePicker/functions/getDatetime";
import { handleResize } from "../../../functions/handleResize";
import { formatDate } from "../../../functions/formatDate";
import { setDynamicChartHeight } from "../../../functions/chartHeightCalculator";
import { loadChartPreferences, savedChartPeriodInDays } from "../../../../../utils/chartPreferences";
import { setZoomMode as setGlobalZoomMode } from "../../../functions/zoomModeStore";
import { createAdditionalChart } from "../../../functions/types/moist/createAdditionalChart";
import { createUniversalChart, UNIVERSAL_CHART_DIV_ID } from "../../../functions/types/universal/createUniversalChart";
import {
  getUniversalBatteryData,
  getUniversalChartData,
  type UniversalChartQuery,
} from "../../../data/types/universal/getUniversalChartData";
import { cleanUniversalColor, isDarkUniversalColor, type UniversalChartResponse } from "../../../../Map/config/universalMarker";
import type { UniversalChartContext } from "../../../../Map/functions/types/universal/onUniversalSensorClick";
import { Export } from "../../Export";
import { AddCommentButton } from "../../AddComment/components/AddCommentButton";
import { AddCommentMessage } from "../../AddComment/components/AddCommentMessage";
import AddCommentModal from "../../AddComment/components/AddCommentModal";
import { getComments } from "../../AddComment/data/getComments";
import type { ChartComment } from "../../../functions/drawChartComments";
import { exportUniversalData } from "../../../functions/types/universal/exportUniversalData";
import { UniversalTable } from "./UniversalTable";

interface UniversalChartPageProps {
  sensorId: string | number;
  userId: string | number;
  isMobile: boolean;
  setIsMobile: (value: boolean) => void;
  /** { markerId, layer } set when the marker was clicked (or from the deep link). */
  additionalChartData: unknown;
  setAlarm: (value: boolean) => void;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Universal chart page (spec "Chart page rules"): the data chart page with up to four lines
 * (D1–D4) from GET api/chart/universal, battery chart from api/chart/universal-battery,
 * date range picker, Zoom and Add Alarm. No Historical, Soil Temp, Soil Data, AutoWATER,
 * Show Rain or comparing mode.
 */
export const UniversalChartPage = (props: UniversalChartPageProps) => {
  const context = (props.additionalChartData ?? {}) as Partial<UniversalChartContext>;
  const markerId = context.markerId;

  const root = useRef<am5.Root | null>(null);
  const batteryRoot = useRef<am5.Root | null>(null);
  const hiddenKeys = useRef<Set<string>>(new Set());

  const currentDate = getCurrentDatetime();
  const savedPreferences = loadChartPreferences();
  // Period to load, in days ("1" in Years mode means 365 days).
  const savedDays = savedChartPeriodInDays(savedPreferences);
  const [dateDifferenceInDays, setDateDifferenceInDays] = useState(savedPreferences.dateDifferenceInDays);
  const [startDate, setStartDate] = useState<string>(() => {
    const date = new Date(currentDate);
    date.setDate(date.getDate() - savedDays);
    return getDatetime(date);
  });
  const [endDate, setEndDate] = useState<string>(currentDate);
  /** Server query period: days back from endDate (exclusive, unit's local date; undefined = up to now). */
  const [period, setPeriod] = useState<{ days: number; endDate?: string }>({ days: savedDays });

  const [data, setData] = useState<UniversalChartResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [batteryChartShowed, setBatteryChartShowed] = useState(false);
  const { loading: chartLoading, withLoading } = useChartLoading<"battery">();
  const [zoomMode, setZoomMode] = useState(false);

  // Tabular Data (built from the loaded chart data)
  const [isTableShown, setIsTableShown] = useState(false);

  // Comments: stored per marker (chartId "U<markerId>-<sensorId>"), so pH and EC of one unit keep their own.
  const commentChartType = `U${markerId ?? ""}`;
  const [comments, setComments] = useState<ChartComment[]>([]);
  const [isCommentsShowed, setIsCommentsShowed] = useState(false);
  const [addCommentItemShowed, setAddCommentItemShowed] = useState<boolean | string>(false);
  const [commentDate, setCommentDate] = useState<Date | null>(null);

  const query = (): UniversalChartQuery => ({
    sensorId: props.sensorId,
    markerId,
    userId: props.userId,
    days: period.days,
    endDate: period.endDate,
  });

  // The date picker reports [start, end]; like the other data charts, the server's endDate is
  // exclusive, so ask for the day after the chosen end.
  const setCurrentDates = (dates: [Date | string, Date | string]) => {
    const end = new Date(dates[1]).setHours(0, 0, 0, 0);
    const start = new Date(dates[0]).setHours(0, 0, 0, 0);
    if (!end || Number.isNaN(end) || Number.isNaN(start)) return;
    setPeriod({ days: Math.max(1, Math.round((end - start) / DAY_MS)), endDate: formatDate(new Date(end + DAY_MS)) });
  };

  // Load chart data whenever the period changes.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getUniversalChartData(query())
      .then((response) => {
        if (cancelled) return;
        setData(response);
      })
      .catch((err) => {
        console.error("Universal chart load failed:", err);
        if (!cancelled) setError("Could not load chart data. Please try again.");
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [props.sensorId, markerId, period.days, period.endDate]); // eslint-disable-line

  const loadComments = useCallback(async () => {
    try {
      const response = await getComments(commentChartType, String(props.sensorId), period.days);
      setComments(Array.isArray(response.data) ? response.data : []);
    } catch (err) {
      console.error("Universal comments load failed:", err);
    }
  }, [commentChartType, props.sensorId, period.days]);

  useEffect(() => {
    if (isCommentsShowed) void loadComments();
  }, [isCommentsShowed, loadComments, period.endDate]);

  // After a comment is saved the modal sets "comments": reload them and leave adding mode.
  useEffect(() => {
    if (addCommentItemShowed === "comments") {
      setAddCommentItemShowed(false);
      void loadComments();
    }
  }, [addCommentItemShowed, loadComments]);

  // The chart reads the Zoom toggle from the shared store when it is built, so the store must be
  // updated before the draw effects below run (effects run in order). It is shared by all chart
  // pages, so it is also reset here when this page opens with the toggle off.
  useEffect(() => {
    setGlobalZoomMode(zoomMode);
  }, [zoomMode]);

  // Draw (and redraw on resize / zoom mode / comments).
  useEffect(() => {
    if (!data) return;
    setDynamicChartHeight(UNIVERSAL_CHART_DIV_ID);
    createUniversalChart(
      data,
      root,
      props.isMobile,
      hiddenKeys.current,
      (key, visible) => {
        if (visible) hiddenKeys.current.delete(key);
        else hiddenKeys.current.add(key);
      },
      {
        comments,
        show: isCommentsShowed,
        adding: addCommentItemShowed === true,
        onPickDate: setCommentDate,
        onChanged: loadComments,
        userId: props.userId,
      },
    );
  }, [data, props.isMobile, zoomMode, comments, isCommentsShowed, addCommentItemShowed]); // eslint-disable-line

  // Battery chart, same period as the main chart.
  useEffect(() => {
    if (!batteryChartShowed || !data?.hasBattery) return;
    let cancelled = false;
    withLoading("battery", getUniversalBatteryData)(query())
      .then((points) => {
        if (cancelled) return;
        const batteryData = points
          .filter((p) => p.value !== null && p.value !== undefined)
          // ISO form so Safari/iOS parses the unit's local time.
          .map((p) => ({ time: p.time.replace(" ", "T"), value: p.value as number }));
        createAdditionalChart("battery", batteryData as never, batteryRoot as never, undefined as never, undefined as never,
          String(props.sensorId), () => {}, false, undefined as never, props.userId, () => {}, false);
      })
      .catch((err) => console.error("Universal battery load failed:", err));
    return () => {
      cancelled = true;
    };
  }, [batteryChartShowed, data, zoomMode]); // eslint-disable-line

  useEffect(() => {
    handleResize(props.setIsMobile);
    const onResize = () => setDynamicChartHeight(UNIVERSAL_CHART_DIV_ID);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      root.current?.dispose();
      batteryRoot.current?.dispose();
    };
  }, []); // eslint-disable-line

  const background = cleanUniversalColor(data?.chartBgColor, "#FFFFFF");
  const textColor = isDarkUniversalColor(background) ? "#FFFFFF" : undefined;

  return (
    <IonContent
      style={{
        "--padding-bottom": "calc(var(--bottom-menu-height, 56px) + 12px)",
        "--background": background,
      } as React.CSSProperties}
    >
      <div className={s.wrapper} style={{ background }}>
        {/* The controls are styled for a light page: on a dark chartBgColor they get a light panel. */}
        <div
          data-chart-section="top"
          style={textColor ? { background: "#FFFFFF", borderRadius: 8, padding: "0 8px" } : undefined}
        >
          <TopSection
            sensorId={props.sensorId}
            root={root}
            isMobile={props.isMobile}
            setCurrentChartData={() => {}}
            endDate={endDate}
            startDate={startDate}
            setEndDate={setEndDate}
            setStartDate={setStartDate}
            type={"universal"}
            userId={props.userId}
            setCurrentDates={setCurrentDates}
            setAlarm={props.setAlarm}
            dateDifferenceInDays={dateDifferenceInDays}
            setDateDifferenceInDays={setDateDifferenceInDays}
            zoomMode={zoomMode}
            setZoomMode={setZoomMode}
            isCommentsShowed={isCommentsShowed}
            setIsCommentsShowed={setIsCommentsShowed}
            hasBattery={Boolean(data?.hasBattery)}
            batteryChartShowed={batteryChartShowed}
            setBatteryChartShowed={setBatteryChartShowed}
            batteryRoot={batteryRoot}
          />
        </div>

        <div style={{ display: batteryChartShowed && data?.hasBattery ? "block" : "none" }} className="ion-margin-top">
          <h2 className="ion-text-center">Battery Volts</h2>
          <div style={{ position: "relative" }}>
            <div className={s.additionalChart} id="batteryChart"></div>
            <ChartAreaSpinner show={chartLoading.battery} />
          </div>
        </div>
        <div data-chart-section="main-header">
          <h2 className="ion-text-center ion-margin-top" style={{ color: textColor }}>
            {data ? `${data.layer} · ${data.name}` : context.layer ?? ""}
          </h2>
          <div className={s.additionalButtons}>
            <IonButton
              fill={isTableShown ? "outline" : "solid"}
              onClick={() => setIsTableShown(!isTableShown)}
              disabled={!data}
            >
              <IonIcon slot="start" icon={gridOutline}></IonIcon>
              Tabular Data
            </IonButton>
            <Export
              chartCode="universal"
              timeZoneLabel="unit time"
              sensorId={String(props.sensorId)}
              userId={props.userId}
              startDate={startDate}
              endDate={endDate}
              onDownload={(from, to, format) =>
                exportUniversalData({ sensorId: props.sensorId, markerId, userId: props.userId }, from, to, format)
              }
            />
            <AddCommentButton
              addCommentItemShowed={addCommentItemShowed === true}
              setAddCommentItemShowed={setAddCommentItemShowed}
              isCommentsShowed={isCommentsShowed}
              setIsCommentsShowed={setIsCommentsShowed}
            />
          </div>
          <AddCommentMessage
            type="universal"
            addCommentItemShowed={addCommentItemShowed === true}
            setAddCommentModal={({ date }) => setCommentDate(date)}
          />
          {commentDate && (
            <AddCommentModal
              type="universal"
              chartType={commentChartType}
              userId={props.userId}
              sensorId={String(props.sensorId)}
              addCommentModal={commentDate}
              setAddCommentModal={() => setCommentDate(null)}
              setAddCommentItemShowed={setAddCommentItemShowed}
            />
          )}
          {isTableShown && data && <UniversalTable data={data} />}
        </div>
        {loading && (
          <div className="ion-text-center ion-margin-top">
            <IonSpinner name="crescent" />
          </div>
        )}
        {error && !loading && <p className="ion-text-center ion-margin-top" style={{ color: textColor }}>{error}</p>}
        <div
          id={UNIVERSAL_CHART_DIV_ID}
          className={s.chart}
          // Full width also on small screens (the shared .chart style is 90% wide there).
          style={{ visibility: data ? "visible" : "hidden", width: "100%" }}
        ></div>
      </div>
    </IonContent>
  );
};

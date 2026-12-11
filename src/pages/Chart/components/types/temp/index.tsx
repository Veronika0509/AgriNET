import React, {useEffect, useRef, useState} from "react";
import {getCurrentDatetime} from "../../DateTimePicker/functions/getCurrentDatetime";
import {getDatetime} from "../../DateTimePicker/functions/getDatetime";
import TopSection from "../../TopSection";
import s from "../wxet/style.module.css";
import {IonContent, useIonToast} from "@ionic/react";
import {createTempChart} from "../../../functions/types/temp/createTempChart";
import {handleResize} from "../../../functions/handleResize";
import {getTempMainChartData} from "../../../../Map/data/types/temp/getTempMainChartData";
import {getNwsForecastData} from "../../../data/types/temp&wxet/getNwsForecastData";
import {TabularData} from "../../TabularData";
import {Export} from "../../Export";
import {ButtonAndSpinner} from "../../TabularData/components/ButtonAndSpinner";
import {AddCommentButton} from "../../AddComment/components/AddCommentButton";
import {AddCommentMessage} from "../../AddComment/components/AddCommentMessage";
import {getComments} from "../../AddComment/data/getComments";
import AddCommentModal from "../../AddComment/components/AddCommentModal";
import {compareDates} from "../../../functions/types/moist/compareDates";
import {formatDate} from "../../../functions/formatDate";
import {getDaysFromChartData} from "../../../functions/getDaysFromChartData";
import {setDynamicChartHeight} from "../../../functions/chartHeightCalculator";
import { loadChartPreferences, savedChartPeriodInDays } from "../../../../../utils/chartPreferences";
import { setZoomMode as setGlobalZoomMode } from "../../../functions/zoomModeStore";
import {createAdditionalChart} from "../../../functions/types/moist/createAdditionalChart";

export const TempChartPage = (props: any) => {
  const root = useRef<any>(null);
  const batteryRoot = useRef<any>(null);
  const [batteryChartShowed, setBatteryChartShowed] = useState<boolean>(false)
  const [currentChartData, setCurrentChartData] = useState<any>()
  const currentDate: any = getCurrentDatetime()

  // Load saved preference from storage
  const savedPreferences = loadChartPreferences()
  // Period to load, in days ("1" in Years mode means 365 days).
  const savedDays = savedChartPeriodInDays(savedPreferences)

  const [dateDifferenceInDays, setDateDifferenceInDays] = React.useState(savedPreferences.dateDifferenceInDays);

  // Calculate initial start date based on saved preference
  const initialStartDate = (() => {
    const date = new Date(currentDate);
    date.setDate(date.getDate() - savedDays);
    return getDatetime(date);
  })()

  const [startDate, setStartDate] = useState<string>(initialStartDate);
  const [endDate, setEndDate] = useState<string>(currentDate);

  // Initialize currentDates with saved preference so initial server request uses correct date range
  const [currentDates, setCurrentDates] = useState(() => {
    const endDateFormatted = formatDate(new Date(currentDate));
    return [savedDays, endDateFormatted];
  })
  const [nwsForecast, setNwsForecast] = useState(false)
  const [nwsForecastDays, setNwsForecastDays] = useState(1)
  const [nwsForecastData, setNwsForecastData] = useState<any>(null)
  const [presentToast] = useIonToast();

  // Wrapper to adapt async toast to sync signature
  const present = (options: { message: string; duration?: number; position?: string; color?: string }) => {
    void (presentToast as any)(options);
  };

  const [tempTabularData, setTempTabularData] = useState<any>(null)
  const [isTempTabularDataLoading, setIsTempTabularDataLoading] = useState(false)
  const chartCode: string = 'tempRh'
  // Add Comment
  const [tempAddCommentModal, setTempAddCommentModal] = useState<any>(undefined)
  const [tempComments, setTempComments] = useState();
  const [tempAddCommentItemShowed, setTempAddCommentItemShowed] = useState<any>(false)
  const [isTempCommentsShowed, setIsTempCommentsShowed] = useState(false)
  const [zoomMode, setZoomMode] = useState(false)

  const updateCommentsArray = async (type: string) => {
    const newComments: any = await getComments(type, props.sensorId, getDaysFromChartData(currentChartData))
    setTempComments(newComments.data)
  }
  const updateChart = async (updateReason?: string, days?: any, endDateDays?: any) => {
    if (updateReason === 'comments') {
      const data = days ? days : currentChartData
      const comments: any = await getComments('T', props.sensorId, getDaysFromChartData(data))
      setTempComments(comments.data)
      if (tempAddCommentItemShowed === 'comments') {
        setTempAddCommentItemShowed(false)
      }
      createTempChart(
        data,
        root,
        props.isMobile,
        props.additionalChartData,
        nwsForecastData,
        setTempAddCommentModal,
        tempAddCommentItemShowed === 'comments' ? false : tempAddCommentItemShowed,
        comments.data,
        updateCommentsArray as any,
        props.userId,
        props.sensorId,
        isTempCommentsShowed
      )
    } else if (updateReason === 'nwsForecast') {
      if (nwsForecast) {
        const newChartData: any = await getNwsForecastData(props.sensorId, props.userId, nwsForecastDays)
        setNwsForecastData(newChartData.data[0])
        createTempChart(
          currentChartData,
          root,
          props.isMobile,
          props.additionalChartData,
          newChartData.data[0],
          setTempAddCommentModal,
          tempAddCommentItemShowed,
          (tempComments ?? []) as any,
          updateCommentsArray,
          props.userId,
          props.sensorId,
          isTempCommentsShowed
        )
      } else if (nwsForecastData) {
        setNwsForecastData(null)
        createTempChart(
          currentChartData,
          root,
          props.isMobile,
          props.additionalChartData,
          null,
          setTempAddCommentModal,
          tempAddCommentItemShowed,
          (tempComments ?? []) as any,
          updateCommentsArray,
          props.userId,
          props.sensorId,
          isTempCommentsShowed
        )
      }
    } else if (updateReason === 'dates') {
      const newChartData: any = await getTempMainChartData(present, props.sensorId, props.userId, days, endDateDays)
      setCurrentChartData(newChartData.data.data)

      if (isTempCommentsShowed) {
        updateChart('comments', newChartData.data.data)
      } else {
        createTempChart(
          newChartData.data.data,
          root,
          props.isMobile,
          props.additionalChartData,
          nwsForecastData,
          setTempAddCommentModal,
          tempAddCommentItemShowed,
          (tempComments ?? []) as any,
          updateCommentsArray,
          props.userId,
          props.sensorId,
          isTempCommentsShowed
        )
      }
    } else if (updateReason === 'sameData') {
      createTempChart(
        currentChartData.initialData ? currentChartData.data : currentChartData,
        root,
        props.isMobile,
        props.additionalChartData,
        nwsForecastData,
        setTempAddCommentModal,
        tempAddCommentItemShowed,
        (tempComments ?? []) as any,
        updateCommentsArray,
        props.userId,
        props.sensorId,
        isTempCommentsShowed,
      )
    } else {
      const newData: any = await getTempMainChartData(present, props.sensorId, props.userId, Number(currentDates[0]), String(currentDates[1]))
      setCurrentChartData(newData.data.data)
      createTempChart(
        newData.data.data,
        root,
        props.isMobile,
        props.additionalChartData,
        nwsForecastData,
        setTempAddCommentModal,
        tempAddCommentItemShowed,
        (tempComments ?? []) as any,
        updateCommentsArray,
        props.userId,
        props.sensorId,
        isTempCommentsShowed,
      )
    }
  }

  useEffect(() => {
    // A dead (skull) unit opens with its last available readings, which lie before the default
    // window: show their real range in From/To so the dates match the chart.
    const data = props.chartData
    if (Array.isArray(data) && data.length) {
      const first = new Date(String(data[0].DateTime).replace(' ', 'T'))
      const last = new Date(String(data[data.length - 1].DateTime).replace(' ', 'T'))
      if (!isNaN(first.getTime()) && !isNaN(last.getTime()) && last.getTime() < new Date(initialStartDate).getTime()) {
        first.setHours(0, 0, 0, 0)
        last.setHours(0, 0, 0, 0)
        setStartDate(getDatetime(first))
        setEndDate(getDatetime(last))
      }
    }
    setCurrentChartData({
      data: props.chartData,
      initialData: true
    })
    handleResize(props.setIsMobile)
    setDynamicChartHeight('tempChartDiv')
  }, []);
  useEffect(() => {
    if (currentChartData && currentChartData.initialData) {
      updateChart('sameData')
      setCurrentChartData(currentChartData.data)
    }
  }, [currentChartData])
  useEffect(() => {
    if (currentChartData && !currentChartData.initialData) {
      const updateCharts = async () => {
        const endDatetime = new Date(currentDates[1]).setHours(0, 0, 0, 0)
        if (endDatetime) {
          if (nwsForecast && compareDates(endDatetime)) {
            setNwsForecast(compareDates(endDatetime))
          }
        }
        const days = (endDatetime - new Date(currentDates[0]).setHours(0, 0, 0, 0)) / (24 * 60 * 60 * 1000)
        updateChart('dates', days, formatDate(new Date(endDatetime + (1000 * 60 * 60 * 24))))
      }
      updateCharts()
    }
  }, [props.isMobile, currentDates]);
  useEffect(() => {
    if (currentChartData && !currentChartData.initialData) {
      updateChart('nwsForecast')
    }
  }, [props.isMobile, nwsForecast, nwsForecastDays]);
  useEffect(() => {
    if (currentChartData && !currentChartData.initialData) {
      setDynamicChartHeight('tempChartDiv')
      if (tempAddCommentItemShowed === 'comments') {
        updateChart('comments')
      } else {
        updateChart('sameData')
      }
    }
  }, [tempAddCommentItemShowed])
  useEffect(() => {
    if (currentChartData && !currentChartData.initialData) {
      if (isTempCommentsShowed) {
        updateChart('comments')
      } else {
        updateChart('sameData')
      }
    }
  }, [isTempCommentsShowed]);
  useEffect(() => {
    setGlobalZoomMode(zoomMode)
    if (currentChartData && !currentChartData.initialData) {
      updateChart('sameData')
    }
  }, [zoomMode]);
  // Battery chart: uses the battery values from the main chart data returned by the server
  useEffect(() => {
    if (!batteryChartShowed || !currentChartData || currentChartData.initialData) return
    const chartDataArray = Array.isArray(currentChartData) ? currentChartData : (currentChartData?.data || [])
    const batteryData = chartDataArray
      .map((item: any) => ({DateTime: item.DateTime, Battery: item.Battery ?? item.battery}))
      .filter((item: any) => item.Battery !== undefined && item.Battery !== null && item.Battery !== '')
      .map((item: any) => ({...item, Battery: Number(item.Battery)}))
    createAdditionalChart("battery", batteryData, batteryRoot, undefined as any, undefined as any, props.sensorId, () => {}, false, undefined as any, props.userId, () => {}, false)
  }, [batteryChartShowed, currentChartData, zoomMode]);
  window.addEventListener("resize", () => setDynamicChartHeight('tempChartDiv'))

  return (
    <IonContent style={{'--padding-bottom': 'calc(var(--bottom-menu-height, 56px) + 12px)'} as React.CSSProperties}>
      <div className={s.wrapper}>
        <div data-chart-section="top">
          <TopSection
            sensorId={props.sensorId}
            root={root}
            isMobile={props.isMobile}
            setCurrentChartData={setCurrentChartData}
            endDate={endDate}
            startDate={startDate}
            setEndDate={setEndDate}
            setStartDate={setStartDate}
            additionalChartData={props.additionalChartData}
            type={'temp'}
            userId={props.userId}
            setCurrentDates={setCurrentDates}
            setNwsForecast={setNwsForecast}
            nwsForecastDays={nwsForecastDays}
            setNwsForecastDays={setNwsForecastDays as any}
            setAlarm={props.setAlarm}
            isCommentsShowed={isTempCommentsShowed}
            setIsCommentsShowed={setIsTempCommentsShowed}
            dateDifferenceInDays={dateDifferenceInDays}
            setDateDifferenceInDays={setDateDifferenceInDays}
            zoomMode={zoomMode}
            setZoomMode={setZoomMode}
            batteryChartShowed={batteryChartShowed}
            setBatteryChartShowed={setBatteryChartShowed}
            batteryRoot={batteryRoot}
          />
        </div>

        {/* Battery Chart Section */}
        <div style={{display: batteryChartShowed ? 'block' : 'none'}} className="ion-margin-top">
          <h2 className="ion-text-center">Battery Volts</h2>
          <div className={s.additionalChart} id="batteryChart"></div>
        </div>
        <div data-chart-section="main-header">
          <h2 className='ion-text-center ion-margin-top'>Temperature RH</h2>
          <div className={s.additionalButtons}>
            <ButtonAndSpinner data={tempTabularData} setData={setTempTabularData}
                              setIsLoading={setIsTempTabularDataLoading} sensorId={props.sensorId} chartCode={chartCode}
                              isLoading={isTempTabularDataLoading}/>
            <Export chartCode={chartCode} sensorId={props.sensorId} userId={props.userId}
                    startDate={startDate} endDate={endDate}/>
            <AddCommentButton
              addCommentItemShowed={tempAddCommentItemShowed}
              setAddCommentItemShowed={setTempAddCommentItemShowed}
              isCommentsShowed={isTempCommentsShowed}
              setIsCommentsShowed={setIsTempCommentsShowed}
            />
          </div>
          <AddCommentMessage
            type='temp'
            addCommentItemShowed={tempAddCommentItemShowed}
            setAddCommentModal={setTempAddCommentModal}
          ></AddCommentMessage>
          {tempAddCommentModal && <AddCommentModal
              type={'temp'}
              userId={props.userId}
              sensorId={props.sensorId}
              addCommentModal={tempAddCommentModal}
              setAddCommentModal={setTempAddCommentModal}
              setAddCommentItemShowed={setTempAddCommentItemShowed}
          />}
          <TabularData
            type={'temp'}
            sensorId={props.sensorId}
            data={tempTabularData}
            setData={setTempTabularData}
            isLoading={isTempTabularDataLoading}
            setIsLoading={setIsTempTabularDataLoading}
            chartCode={chartCode}
          />
        </div>
        <div id='tempChartDiv' className={s.chart}></div>
      </div>
    </IonContent>
  )
}
import s from "../../../style.module.css";
import {createRoot} from "react-dom/client";
import {truncateText} from "../../../functions/truncateTextFunc";
import skull from "../../../../../assets/images/skull.svg";
import alarm from "../../../../../assets/images/icons/wxetAlarm.png";
import type { SensorInfo } from "../../modals/SensorInfoDialog";
import { LongPressTracker } from "../../../utils/longPress";
import { UNIVERSAL_DEFAULT_REFRESH_SEC, UNIVERSAL_FRESHNESS_COLORS } from "../../../config/universalMarker";
import {
  buildUniversalItem,
  getUniversalMarkerView,
  type UniversalChartDataItem,
} from "../../../functions/types/universal/createUniversalMarker";
import { getUniversalMarkerData } from "../../../data/types/universal/getUniversalMarkerData";
import {
  disposeUniversalSparkline,
  drawUniversalSparkline,
} from "../../../functions/types/universal/createUniversalChartForOverlay";
import {
  onUniversalSensorClick,
  type UniversalChartOpeners,
} from "../../../functions/types/universal/onUniversalSensorClick";

export interface UniversalCustomOverlayInstance {
  chartData: UniversalChartDataItem;
  isUniversalMarkerChartDrawn: boolean;
  markDrawn: () => void;
  update: () => Promise<void>;
  [key: string]: unknown;
}

/** Height of the padding + bottom title around the sparkline, same as the Temp RH marker (75px box / 50px chart). */
const FRAME_EXTRA_HEIGHT = 25;

const formatBattery = (battery: number | null) => (battery === null || battery === undefined ? undefined : `${battery} V`);

/**
 * Map marker for a universal layer. Drawn like the Temp RH marker; size, colors, divider and
 * freshness all come from GET api/map/universal. Refreshes itself every autoUpdatePeriodSec.
 */
export const initializeUniversalCustomOverlay = (isGoogleApiLoaded: boolean) => {
  if (isGoogleApiLoaded) {
    return class UniversalCustomOverlay extends google.maps.OverlayView {
      private bounds: google.maps.LatLngBounds;
      public chartData: UniversalChartDataItem;
      private openers: UniversalChartOpeners;
      private setUniversalOverlays: (fn: (overlays: UniversalCustomOverlayInstance[]) => UniversalCustomOverlayInstance[]) => void
      private onLongPress: (info: SensorInfo) => void
      public isUniversalMarkerChartDrawn: boolean = false

      private root: ReturnType<typeof createRoot> | null = null;
      private offset: { x: number; y: number } = { x: 0, y: 0 };
      private div: HTMLElement | null = null;
      private longPress: LongPressTracker = new LongPressTracker(() => this.onLongPress(this.getSensorInfo()));
      private _pendingHidden: boolean = false;
      private refreshTimer: ReturnType<typeof setInterval> | null = null;

      constructor(
        bounds: google.maps.LatLngBounds,
        chartData: UniversalChartDataItem,
        openers: UniversalChartOpeners,
        setUniversalOverlays: (fn: (overlays: UniversalCustomOverlayInstance[]) => UniversalCustomOverlayInstance[]) => void,
        onLongPress: (info: SensorInfo) => void
      ) {
        super();
        this.bounds = bounds;
        this.chartData = chartData;
        this.openers = openers;
        this.setUniversalOverlays = setUniversalOverlays
        this.onLongPress = onLongPress
      }

      update() {
        return new Promise<void>((resolve) => {
          if (this.div && this.root) {
            this.root.render(this.renderContent());
          }
          resolve();
        });
      }

      markDrawn() {
        this.isUniversalMarkerChartDrawn = true;
        void this.update();
      }

      private getSensorInfo(): SensorInfo {
        return {
          name: this.chartData.name,
          sensorId: String(this.chartData.sensorId),
          battery: formatBattery(this.chartData.marker.battery),
        };
      }

      private get borderColor(): string {
        const { freshness } = this.chartData.marker
        return freshness === "green" || freshness === "yellow" || freshness === "old"
          ? UNIVERSAL_FRESHNESS_COLORS[freshness]
          : UNIVERSAL_FRESHNESS_COLORS.old
      }

      private openChart = () => {
        if (this.longPress.wasLongPress) return;
        onUniversalSensorClick(this.chartData, this.openers);
      }

      /** Hover/tap info: field name (when truncated), battery in volts (hidden when null), unit number. */
      private renderInfo() {
        const { name, sensorId, marker } = this.chartData
        const battery = formatBattery(marker.battery)
        return (
          <div className={`${s.overlay_info} ${s.overlay_universalInfo}`}>
            {name.length > 7 ? <p className={s.chartName}>{name}</p> : null}
            {battery && <p className={s.chartName}>Battery: {battery}</p>}
            <p className={s.chartName}>{String(sensorId)}</p>
          </div>
        )
      }

      renderContent() {
        const { marker, name } = this.chartData
        const { width, height } = marker
        const view = getUniversalMarkerView(marker)
        return (
          <div
              className={s.overlay_container}
              style={{ width }}
              onTouchStart={this.longPress.start}
              onTouchEnd={this.longPress.end}
              onTouchMove={this.longPress.move}
            >
            {view === "skull" ? (
              <div className={s.overlay_skullImage} onClick={this.openChart}>
                <div className={s.overlay_skullImageContent}>
                  <img src={skull} alt=""/>
                  <p>{truncateText(name)}</p>
                </div>
                {this.renderInfo()}
              </div>
            ) : (
              <div className={s.mainContainer} onClick={this.openChart}>
                <div className={s.overlay_chartContainer} style={{ background: this.borderColor, height: height + FRAME_EXTRA_HEIGHT }}>
                  {view === "nodata" ? (
                    <div className={`${s.overlay_chart} ${s.overlay_universalNoData}`} style={{ height }}>NO DATA</div>
                  ) : (
                    <>
                      <div id={this.chartData.id} className={s.overlay_chart} style={{ height, display: this.isUniversalMarkerChartDrawn ? 'block' : 'none' }}>
                        {marker.alarmEnabled && (
                          <div className={`${s.overlay_wxetOverlayAlarm} ${s.overlay_tempOverlayAlarm}`}>
                            <img src={alarm} alt="Alarm Image"/>
                          </div>
                        )}
                      </div>
                      {this.isUniversalMarkerChartDrawn ? null : <div className={s.overlay_loader}></div>}
                    </>
                  )}
                  <p className={s.overlay_underInformationOverlayText} style={{ color: marker.freshness === 'old' ? '#fff' : '#000' }}>
                    {truncateText(name)}
                  </p>
                </div>
                {this.renderInfo()}
              </div>
            )}
          </div>
        );
      }

      /** Re-reads the marker from the server and redraws it. Keeps the old data if the call fails. */
      private async refresh() {
        try {
          const marker = await getUniversalMarkerData(this.chartData.sensorId, this.chartData.mainId, this.chartData.userId)
          this.chartData = buildUniversalItem(
            { id: this.chartData.mainId, sensorId: this.chartData.sensorId, name: this.chartData.name },
            this.chartData.layerName,
            this.chartData.userId,
            marker,
          )
        } catch (error) {
          console.warn("Universal marker refresh failed:", this.chartData.sensorId, error)
          return
        }
        if (!this.div || !this.root) return
        const view = getUniversalMarkerView(this.chartData.marker)
        if (view !== "chart") {
          disposeUniversalSparkline(this.chartData.id)
          this.isUniversalMarkerChartDrawn = false
          this.root.render(this.renderContent())
          return
        }
        // The sparkline element must exist (and be visible for sizing) before amCharts draws into it.
        this.isUniversalMarkerChartDrawn = true
        this.root.render(this.renderContent())
        requestAnimationFrame(() => drawUniversalSparkline(this.chartData))
      }

      private startRefresh() {
        if (this.refreshTimer) return
        const seconds = this.chartData.marker.autoUpdatePeriodSec > 0
          ? this.chartData.marker.autoUpdatePeriodSec
          : UNIVERSAL_DEFAULT_REFRESH_SEC
        this.refreshTimer = setInterval(() => void this.refresh(), seconds * 1000)
      }

      private stopRefresh() {
        if (this.refreshTimer) clearInterval(this.refreshTimer)
        this.refreshTimer = null
      }

      onAdd() {
        const divId = `overlay-${this.chartData.id}`;
        this.div = document.getElementById(divId) as HTMLElement | null;

        if (!this.div) {
          this.div = document.createElement("div");
          this.div.id = divId;
          this.div.style.borderStyle = "none";
          this.div.style.borderWidth = "0px";
          this.div.style.position = "absolute";
          this.div.style.webkitTransform = 'translateZ(0)';
          this.div.addEventListener('mouseenter', () => {
            if (this.div) this.div.style.zIndex = "9999";
          });
          this.div.addEventListener('mouseleave', () => {
            if (this.div) this.div.style.zIndex = "0";
          });

          this.offset = {
            x: (Math.random() - 0.5) * 20,
            y: (Math.random() - 0.5) * 20
          };
          const panes = this.getPanes();
          if (panes) {
            panes.floatPane.appendChild(this.div);
            if (this._pendingHidden) {
              this.div.style.visibility = "hidden";
            }
          }
          if (!this.root) {
            this.root = createRoot(this.div);
          }
          this.root.render(this.renderContent());
        }

        if (getUniversalMarkerView(this.chartData.marker) === "chart") {
          this.setUniversalOverlays((overlays: UniversalCustomOverlayInstance[]) => {
            const overlayExists = overlays.some(overlay => overlay.chartData.id === this.chartData.id);
            return overlayExists ? overlays : [...overlays, this as unknown as UniversalCustomOverlayInstance];
          });
        }
        this.startRefresh();
      }

      draw() {
        const projection = this.getProjection();
        if (!projection || !this.div) return;

        const pixel = projection.fromLatLngToDivPixel(this.bounds.getCenter());
        if (pixel) {
          this.div.style.left = `${pixel.x + this.offset.x}px`;
          this.div.style.top = `${pixel.y + this.offset.y}px`;
        }
      }

      getDiv() {
        return this.div;
      }

      onRemove() {
        this.stopRefresh();
        disposeUniversalSparkline(this.chartData.id);
        if (this.div && this.div.parentNode) {
          (this.div.parentNode as HTMLElement).removeChild(this.div);
          this.div = null;
        }
      }

      hide() {
        this._pendingHidden = true;
        if (this.div) {
          this.div.style.visibility = "hidden";
        }
      }

      show() {
        this._pendingHidden = false;
        if (this.div) {
          this.div.style.visibility = "visible";
        }
      }
    }
  }
  return undefined;
}

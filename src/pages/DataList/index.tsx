import React, { useMemo, useState, useEffect } from 'react';
import { useHistory } from 'react-router-dom';
import {
  IonPage,
  IonContent,
  IonHeader,
  IonToolbar,
  IonTitle,
  IonButtons,
  IonButton,
  IonIcon,
  IonSelect,
  IonSelectOption,
  IonSpinner,
} from '@ionic/react';
import {arrowBackOutline, refreshOutline} from 'ionicons/icons';
import { useAppContext } from '../../context/AppContext';
import axios from 'axios';
import { MoistTable } from '../Chart/components/TabularData/components/types/moist/MoistTable';
import { SumChartCard } from './components/SumChartCard';
import { getRefillPrediction } from '../Chart/data/types/moist/getRefillPrediction';
import { TempTable } from '../Chart/components/TabularData/components/types/temp/TempTable';
import { WxetTable } from '../Chart/components/TabularData/components/types/wxet/WxetTable';

import {getSensorItems} from "../Map/data/getSensorItems";
import { getUniversalChartData } from "../Chart/data/types/universal/getUniversalChartData";
import { UniversalTable } from "../Chart/components/types/universal/UniversalTable";
import type { UniversalChartResponse } from "../Map/config/universalMarker";
import { onMoistSensorClick } from "../Map/functions/types/moist/onMoistSensorClick";

interface DataListPageProps {
  setPage: React.Dispatch<React.SetStateAction<number>>;
  siteList: any[];
}

interface TabularDataItem {
  sensorId: string;
  label: string;
  data: Record<string, any>[];
  metric: string;
  freshness: string;
  sensorCount: number | null;
  moistureLegend: {
    id: number;
    name: string;
    s1?: string;
    s2?: string;
    s3?: string;
    s4?: string;
    s5?: string;
    s6?: string;
  } | null;
}

const implementedMapTypes = new Set(['moist', 'soiltemp', 'wxet', 'fuel']);

/** Universal layers go in the type dropdown as "universal:<layer>", one entry per layer. */
const UNIVERSAL_PREFIX = 'universal:';
/** Days of readings loaded per universal marker; the table shows only the newest rows. */
const UNIVERSAL_DAYS = 7;

interface UniversalMarkerRef {
  sensorId: string;
  /** TSGmarkers row number, sent as markerId. */
  markerId: string | number;
  layer: string;
}

interface UniversalDataItem {
  markerId: string | number;
  layer: string;
  data: UniversalChartResponse;
}

const freshnessColors: Record<string, string> = {
  'undefined': '#8BF972FF',
  '30m': '#8BF972FF',
  '6h': '#8BF972FF',
  '3h': '#FFFF00FF',
  '13h': '#FFFF00FF',
  '3d': '#808080FF',
  'outdated': '#000000FF'
};

const DataListPage: React.FC<DataListPageProps> = ({ setPage, siteList }) => {
  const {
    userId,
    setSiteId,
    setSiteName,
    setChartData,
    setAdditionalChartData,
    setChartPageType,
    setChartReturnPage,
  } = useAppContext();
  const history = useHistory();

  const openMoistChart = (item: TabularDataItem) => {
    const sensor = getSensorItems('moist-fuel', siteList).find(
      (s: any) => s.sensorId === item.sensorId
    );
    // Come back to the Data List page (7) when leaving the Chart page via its back arrow.
    setChartReturnPage(7);
    onMoistSensorClick(
      history,
      item.sensorId,
      sensor?.id,
      item.label,
      setChartData,
      setPage,
      setSiteId,
      setSiteName,
      setAdditionalChartData,
      siteList,
      setChartPageType
    );
  };
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [tabularData, setTabularData] = useState<TabularDataItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isMobile] = useState(window.innerWidth < 750);
  const [isWxetMobile] = useState(window.innerWidth < 425);
  const [isLargeScreen] = useState(window.innerWidth >= 1024);
  const [initialLoadDone, setInitialLoadDone] = useState(false);
  const [predictions, setPredictions] = useState<Record<string, number | undefined>>({});
  // Per-moist-sensor: does its Summed graph actually render? When it doesn't, the
  // table is shown plain, without the sensor card.
  const [sumChartVisible, setSumChartVisible] = useState<Record<string, boolean>>({});
  // Universal markers: not in tabular-data-by-layers, loaded from api/chart/universal per marker.
  const [universalData, setUniversalData] = useState<UniversalDataItem[]>([]);
  const [universalLoading, setUniversalLoading] = useState(false);

  // Universal markers of the user's sites (merged into siteList from api/map/universal-sites).
  const universalMarkers = useMemo(() => {
    const markers = new Map<string, UniversalMarkerRef>();
    siteList.forEach((site: any) => {
      (site.layers ?? []).forEach((layer: any) => {
        (layer.markers ?? []).forEach((marker: any) => {
          if (marker?.markerType === 'universal' && marker.sensorId && marker.id !== undefined) {
            markers.set(String(marker.id), { sensorId: marker.sensorId, markerId: marker.id, layer: layer.name });
          }
        });
      });
    });
    return Array.from(markers.values());
  }, [siteList]);

  const universalLayers = useMemo(
    () => Array.from(new Set(universalMarkers.map((m) => m.layer))).sort(),
    [universalMarkers]
  );

  const sensorTypes = useMemo(() => {
    const typesMap = new Map<string, string>();
    siteList.forEach((site: any) => {
      if (site.layers && Array.isArray(site.layers)) {
        site.layers.forEach((layer: any) => {
          if (layer.name) {
            const lowerName = layer.name.toLowerCase();
            const existingName = typesMap.get(lowerName);
            if (!existingName || layer.name[0] === layer.name[0].toUpperCase()) {
              typesMap.set(lowerName, layer.name);
            }
          }
        });
      }
    });
    const allLayerNames = Array.from(typesMap.values());
    const implemented = allLayerNames
      .filter(name => implementedMapTypes.has(name.toLowerCase()))
      .sort();
    return implemented;
  }, [siteList]);

  const getDisplayName = (type: string) => {
    const displayNames: Record<string, string> = {
      'Moist': 'Soil Moisture',
      'moist': 'Soil Moisture',
      'SoilTemp': 'Temp RH',
      'soiltemp': 'Temp RH',
      'WXET': 'Weather Station',
      'wxet': 'Weather Station',
    };
    if (type.startsWith(UNIVERSAL_PREFIX)) return type.slice(UNIVERSAL_PREFIX.length);
    return displayNames[type] || type;
  };

  // Always fetches every available type — the dropdown selection only controls
  // what's shown from the already-fetched data (see groupedData), it never
  // triggers its own request.
  const fetchUniversalData = async () => {
    if (universalMarkers.length === 0 || !userId) {
      setUniversalData([]);
      return;
    }
    setUniversalLoading(true);
    const results = await Promise.allSettled(
      universalMarkers.map(async (marker) => ({
        markerId: marker.markerId,
        layer: marker.layer,
        data: await getUniversalChartData({
          sensorId: marker.sensorId,
          markerId: marker.markerId,
          userId,
          days: UNIVERSAL_DAYS,
        }),
      }))
    );
    const loaded: UniversalDataItem[] = [];
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        loaded.push(result.value);
      } else {
        console.error('Error fetching universal data:', universalMarkers[index].sensorId, result.reason);
      }
    });
    setUniversalData(loaded);
    setUniversalLoading(false);
  };

  const fetchData = async () => {
    // Universal markers load on their own (some are slow), so the other tables don't wait for them.
    void fetchUniversalData();
    if (sensorTypes.length === 0) {
      return;
    }

    const layers = sensorTypes.join(',');
    const requestUrl = 'https://app.agrinet.us/api/chart/tabular-data-by-layers';
    const requestParams = { layers, userId };
    setLoading(true);

    try {
      const response = await axios.get(requestUrl, {
        params: requestParams,
      });
      setTabularData(response.data.items || []);
      setError(null);
    } catch (err) {
      console.error('Error fetching tabular data:', err);
      setError('Failed to load data');
      setTabularData([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if ((sensorTypes.length > 0 || universalLayers.length > 0) && userId && !initialLoadDone) {
      fetchData();
      setSelectedTypes([...sensorTypes, ...universalLayers.map((layer) => UNIVERSAL_PREFIX + layer)]);
      setInitialLoadDone(true);
    }
  }, [sensorTypes, universalLayers, userId, initialLoadDone]);

  useEffect(() => {
    if (!tabularData.length || !userId) return;

    const moistSensors = tabularData.filter(item => getSensorType(item.sensorId) === 'Moist');
    if (moistSensors.length === 0) return;

    const fetchPredictions = async () => {
      const results: Record<string, number | undefined> = {};
      await Promise.all(
        moistSensors.map(async (item) => {
          try {
            const prediction = await getRefillPrediction(item.sensorId, userId);
            results[item.sensorId] = prediction.days_to_refill;
          } catch {
            // fail silently
          }
        })
      );
      setPredictions(results);
    };

    fetchPredictions();
  }, [tabularData, userId]);

  const handleBack = () => {
    setPage(0);
    history.replace('/menu');
  };

  const markerTypeMap: Record<string, string> = {
    'moist-fuel': 'Moist',
    'temp-rh-v2': 'SoilTemp',
    'temp-rh': 'SoilTemp',
    'wxet': 'WXET',
    'virtual-weather-station': 'WXVS',
    'valve': 'Valve',
    'vfd': 'VFD',
    'psi': 'PSI',
    'planthealth': 'PlantHealth',
    'infra-red': 'IR',
    'chemical': 'CHEM',
    'neutron': 'Nprobe',
    'srs-green-fuel': 'SRS',
    'srs-ref-fuel': 'SRS',
    'graphic': 'EXTL',
  };

  const getSensorType = (sensorId: string): string => {
    const allSensors = getSensorItems(undefined, siteList);
    const currentSensor = allSensors.find((sensor: any) => sensor.sensorId === sensorId);

    if (currentSensor?.markerType) {
      return markerTypeMap[currentSensor.markerType] || 'unknown';
    }
    return 'unknown';
  };

  const typeOrder = ['Moist', 'SoilTemp', 'WXET'];
  const typeDisplayNames: Record<string, string> = {
    'Moist': 'Soil Moisture',
    'SoilTemp': 'Temp RH',
    'WXET': 'Weather Station',
  };

  const groupedData = useMemo(() => {
    const groups: Record<string, TabularDataItem[]> = {};

    tabularData.forEach(item => {
      // Skip sensors that have no rows — they render nothing, so their layer
      // shouldn't get a heading either.
      if (!item.data || item.data.length === 0) return;
      const sensorType = getSensorType(item.sensorId);
      if (!groups[sensorType]) {
        groups[sensorType] = [];
      }
      groups[sensorType].push(item);
    });

    // Sort Moist group by days_to_refill (shortest first)
    if (groups['Moist']) {
      groups['Moist'].sort((a, b) => {
        const aDays = predictions[a.sensorId];
        const bDays = predictions[b.sensorId];
        if (aDays === undefined && bDays === undefined) return 0;
        if (aDays === undefined) return 1;
        if (bDays === undefined) return -1;
        return aDays - bDays;
      });
    }

    // Sort Temp RH and Weather Station groups by current temperature (lowest first).
    // The first row is the latest reading; sensors without a temperature go last.
    const sortByLatestTemp = (items: TabularDataItem[], tempKey: string) => {
      const getTemp = (item: TabularDataItem) => {
        const value = item.data[0]?.[tempKey];
        const num = value === null || value === undefined || value === '' ? NaN : Number(value);
        return Number.isFinite(num) ? num : undefined;
      };
      items.sort((a, b) => {
        const aTemp = getTemp(a);
        const bTemp = getTemp(b);
        if (aTemp === undefined && bTemp === undefined) return 0;
        if (aTemp === undefined) return 1;
        if (bTemp === undefined) return -1;
        return aTemp - bTemp;
      });
    };
    if (groups['SoilTemp']) sortByLatestTemp(groups['SoilTemp'], 'MS 1');
    if (groups['WXET']) sortByLatestTemp(groups['WXET'], 'Temp');

    // Groups always cover every fetched type — the dropdown selection only
    // toggles their visibility below (see `selected`), it never removes them
    // from the tree, so mounted chart components (SumChartCard) don't get
    // torn down and refetched just from checking/unchecking a type.
    const result = typeOrder
      .filter(type => groups[type] && groups[type].length > 0)
      .map(type => ({
        type,
        displayName: typeDisplayNames[type] || type,
        items: groups[type],
        selected: selectedTypes.some(t => t.toLowerCase() === type.toLowerCase()),
      }));
    return result;
  }, [tabularData, siteList, predictions, selectedTypes]);

  // One group per universal layer (pH, EC, UniTest…), shown after the regular types.
  const universalGroups = useMemo(() => {
    const hasRows = (item: UniversalDataItem) => (item.data.lines?.[0]?.data?.length ?? 0) > 0;
    return universalLayers
      .map((layer) => ({
        layer,
        items: universalData.filter((item) => item.layer === layer && hasRows(item)),
        selected: selectedTypes.includes(UNIVERSAL_PREFIX + layer),
      }))
      .filter((group) => group.items.length > 0);
  }, [universalLayers, universalData, selectedTypes]);

  const renderDataTable = (item: TabularDataItem) => {
    if (!item.data || item.data.length === 0) return null;

    const sensorType = getSensorType(item.sensorId);
    const firstRowColor = freshnessColors[item.freshness] || '#8BF972FF';

    const tabularDataFormatted = {
      label: item.label,
      sensorCount: item.sensorCount || 0,
      data: item.data.map((row, index) => ({
        ...row,
        freshness: index === 0 ? item.freshness : undefined
      })),
      freshness: item.freshness
    };

    return (
      <div key={item.sensorId} style={{ marginBottom: "16px" }}>
        {sensorType === 'Moist' ? (
          // One card per sensor: the table and its summed graph read as a single unit.
          // If the sensor has no summed-graph data, drop the card and show a plain table.
          <div
            style={
              sumChartVisible[item.sensorId] === false
                ? undefined
                : {
                    border: '1px solid #e6e6ef',
                    borderRadius: '12px',
                    overflow: 'hidden',
                    background: '#fff',
                    boxShadow: '0 1px 4px rgba(20, 20, 60, 0.06)',
                    maxWidth: isLargeScreen ? '780px' : undefined,
                    marginLeft: isLargeScreen ? 'auto' : undefined,
                    marginRight: isLargeScreen ? 'auto' : undefined,
                  }
            }
          >
            <div style={sumChartVisible[item.sensorId] === false ? undefined : { padding: '4px 12px 14px' }}>
              <MoistTable
                type="moistMain"
                data={tabularDataFormatted}
                firstRowColor={firstRowColor}
                isWxetMobile={isWxetMobile}
                scrollable
                daysToRefill={predictions[item.sensorId]}
              />
            </div>
            {/* Renders nothing when the sensor has no summed-graph data. */}
            <SumChartCard
              sensorId={item.sensorId}
              onOpenChart={() => openMoistChart(item)}
              onChartVisibilityChange={(visible) =>
                setSumChartVisible((prev) =>
                  prev[item.sensorId] === visible ? prev : { ...prev, [item.sensorId]: visible }
                )
              }
            />
          </div>
        ) : sensorType === 'SoilTemp' ? (
          <TempTable
            tabularData={tabularDataFormatted}
            isMobile={isMobile}
            freshnessColors={freshnessColors}
            scrollable
          />
        ) : sensorType === 'WXET' ? (
          <WxetTable
            tabularData={tabularDataFormatted}
            isMobile={isMobile}
            freshnessColors={freshnessColors}
            scrollable
          />
        ) : (
          <div style={{ padding: "12px", backgroundColor: "#f5f5f5", border: "1px solid #ddd", borderRadius: "8px" }}>
            <strong>{item.label}</strong> ({item.sensorId}) - {sensorType} table not implemented
          </div>
        )}
      </div>
    );
  };

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonButton onClick={handleBack}>
              <IonIcon slot="icon-only" icon={arrowBackOutline} />
            </IonButton>
          </IonButtons>
          <IonTitle>Data List</IonTitle>
        </IonToolbar>
      </IonHeader>
      <div style={{ position: "relative", height: "100%" }}>
        <IonContent style={{ "--background": "white", "--padding-bottom": "calc(var(--bottom-menu-height, 56px) + 12px)" }}>
          <div style={{ padding: "12px 16px", display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
            <IonSelect
              multiple={true}
              value={selectedTypes}
              placeholder="Select sensor types"
              onIonChange={(e) => setSelectedTypes(e.detail.value)}
              interface="popover"
              label="Sensor Types"
              labelPlacement="start"
              style={{ flex: 1, minWidth: "200px" }}
            >
              {[...sensorTypes, ...universalLayers.map((layer) => UNIVERSAL_PREFIX + layer)].map((type) => (
                <IonSelectOption key={type} value={type}>
                  {getDisplayName(type)}
                </IonSelectOption>
              ))}
            </IonSelect>
            <IonButton size="default" onClick={fetchData}>
              Update
            </IonButton>
          </div>
          <div style={{ padding: "0 16px 16px" }}>
            {loading ? (
              <div style={{ textAlign: "center", padding: "32px" }}>
                <IonSpinner name="crescent" />
              </div>
            ) : error ? (
              <div style={{ textAlign: "center", color: "#dc3545", padding: "32px" }}>
                {error}
              </div>
            ) : tabularData.length === 0 && universalGroups.length === 0 && !universalLoading ? (
              <div style={{ textAlign: "center", color: "#666", padding: "32px" }}>
                No data available
              </div>
            ) : (
              groupedData.map(group => (
                <div
                  key={group.type}
                  style={{ marginBottom: "24px", display: group.selected ? undefined : "none" }}
                >
                  <h2 style={{
                    fontSize: "18px",
                    fontWeight: "600",
                    color: "#333",
                    margin: "16px 0 12px 0",
                    textAlign: "center"
                  }}>
                    {group.displayName}
                  </h2>
                  {group.items.map(renderDataTable)}
                </div>
              ))
            )}
            {!loading && !error && universalGroups.map(group => (
              <div
                key={UNIVERSAL_PREFIX + group.layer}
                style={{ marginBottom: "24px", display: group.selected ? undefined : "none" }}
              >
                <h2 style={{
                  fontSize: "18px",
                  fontWeight: "600",
                  color: "#333",
                  margin: "16px 0 12px 0",
                  textAlign: "center"
                }}>
                  {group.layer}
                </h2>
                {group.items.map(item => (
                  <div key={String(item.markerId)} style={{ marginBottom: "16px" }}>
                    <UniversalTable data={item.data} />
                  </div>
                ))}
              </div>
            ))}
            {!loading && !error && universalLoading && (
              <div style={{ textAlign: "center", padding: "16px" }}>
                <IonSpinner name="crescent" />
              </div>
            )}
          </div>
        </IonContent>
        <IonButton
          shape='round'
          onClick={fetchData}
          style={{
            cursor: "pointer",
            position: "fixed",
            bottom: "calc(var(--bottom-menu-height, 56px) + 12px)",
            right: "20px",
            '--padding-start': '5px',
            '--padding-end': '5px',
            width: '35px',
            height: '36px',
          }}
        >
          <IonIcon slot="icon-only" icon={refreshOutline}></IonIcon>
        </IonButton>
      </div>
    </IonPage>
  );
};

export default DataListPage;
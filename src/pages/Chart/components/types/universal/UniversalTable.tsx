import React from "react";
import s from "../moist/style.module.css";
import { cleanUniversalColor, type UniversalChartResponse } from "../../../../Map/config/universalMarker";

/** Chart palette, same as the chart uses when a line has no color. */
const PALETTE = ["#000000", "#1f77b4", "#ff7f0e", "#2ca02c"];

export interface UniversalTableRow {
  time: string;
  values: (number | null)[];
}

/**
 * Rows for the table and the export: one per timestamp, newest first, a value per line
 * (all lines share the same timestamps, point for point).
 */
export const universalRows = (data: UniversalChartResponse): UniversalTableRow[] => {
  const lines = data.lines ?? [];
  const times = lines[0]?.data.map((point) => point.time) ?? [];
  return times
    .map((time, index) => ({ time, values: lines.map((line) => line.data[index]?.value ?? null) }))
    .reverse();
};

/** The table shows only the newest readings. */
const TABLE_ROW_LIMIT = 2;

const formatValue = (value: number | null) => (value === null || value === undefined ? "—" : String(Math.round(value * 100) / 100));

interface UniversalTableProps {
  data: UniversalChartResponse;
}

/** "Tabular Data" for a universal chart: the readings of the period shown, one column per line. */
export const UniversalTable: React.FC<UniversalTableProps> = ({ data }) => {
  const lines = data.lines ?? [];
  const rows = universalRows(data).slice(0, TABLE_ROW_LIMIT);
  return (
    <div style={{ overflowX: "auto", maxHeight: 400, overflowY: "auto", margin: "12px 0" }}>
      <table className={s.mainTabularDataTable} style={{ tableLayout: "auto", whiteSpace: "nowrap", background: "#fff" }}>
        <thead className={s.mainTabularDataTableThead}>
          <tr>
            <th className={`${s.mainTabularDataTableTh} ${s.mainTabularDataTableThLarge}`} style={{ color: "#000" }}>{data.name}</th>
            {lines.map((line, index) => (
              <th
                key={line.key}
                className={s.mainTabularDataTableTh}
                style={{ backgroundColor: cleanUniversalColor(line.color, PALETTE[index % PALETTE.length]), color: "#fff" }}
              >
                {/* Only the dN_unit text from the settings row; D1, D2… when it is empty. */}
                {(line.unit ?? "").trim() || line.key.toUpperCase()}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className={s.mainTabularDataTableTbody}>
          {rows.map((row) => (
            <tr key={row.time} className={s.mainTabularDataTableTr}>
              <td className={s.mainTabularDataTableTd} style={{ color: "#000" }}>{row.time}</td>
              {row.values.map((value, index) => (
                <td key={lines[index].key} className={s.mainTabularDataTableTd} style={{ color: "#000" }}>
                  {formatValue(value)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

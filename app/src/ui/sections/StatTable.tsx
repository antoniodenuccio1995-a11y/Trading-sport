// Tabella statistiche squadra con confronto rispetto alla media del campionato, in gruppi.
import type { Agg } from "../../stats/team";
import { fmtNum, fmtPct, heat, tone } from "../components/common";
import { GROUPS, type Metric } from "./metrics";

export interface Col { label: string; agg: Agg; ref?: Agg | null; isRef?: boolean }

export const fmtMetric = (m: Metric, v: number | null) => (m.unit === "pct" ? fmtPct(v) : m.unit === "int" ? (v === null ? "—" : String(Math.round(v))) : fmtNum(v));

function Delta({ v, r, m, refName }: { v: number | null; r: number | null; m: Metric; refName: string }) {
  if (v === null || r === null) return null;
  const d = v - r, isNum = m.unit === "num";
  if (Math.abs(d) < (isNum ? 0.05 : 1)) return <span class="delta">=</span>;
  const txt = `${d > 0 ? "▲" : "▼"}${isNum ? Math.abs(d).toFixed(2).replace(".", ",") : Math.round(Math.abs(d))}`;
  return <span class="delta" title={`${d > 0 ? "Sopra" : "Sotto"} ${refName} (${fmtMetric(m, r)})`}>{txt}</span>;
}

export function StatTable({ cols, refCol, refName = "la media lega" }: { cols: Col[]; refCol?: { label: string; agg: Agg }; refName?: string }) {
  const span = cols.length + 1 + (refCol ? 1 : 0);
  return (
    <div class="tw"><table class="t stat-t">
      <thead><tr><th class="l">Statistica</th>{cols.map((c) => <th key={c.label} class={c.isRef ? "ref" : ""}>{c.label}</th>)}{refCol && <th class="ref">{refCol.label}</th>}</tr></thead>
      <tbody>
        <tr><td class="l">Partite</td>{cols.map((c, i) => <td key={i} class={c.isRef ? "ref" : ""}>{c.agg.n}</td>)}{refCol && <td class="ref">—</td>}</tr>
        {GROUPS.map((g) => [
          <tr key={g.title} class="grp"><th colSpan={span} class="l">{g.title}</th></tr>,
          ...g.rows.map((m) => (
            <tr key={m.label}><td class="l" title={m.hint}>{m.label}{m.hint ? <span class="hint-i" aria-hidden="true"> ⓘ</span> : null}</td>
              {cols.map((c, i) => {
                const v = m.f(c.agg), r = c.ref ? m.f(c.ref) : null;
                const cls = c.isRef || m.unit !== "pct" || !m.heat ? (c.isRef ? "ref" : "") : c.ref && !m.share ? tone(v, r, c.agg.n, m.heat === "down") : heat(v, m.heat === "down");
                return <td key={i} class={cls}>{fmtMetric(m, v)}<Delta v={v} r={r} m={m} refName={refName} /></td>;
              })}
              {refCol && <td class="ref">{fmtMetric(m, m.f(refCol.agg))}</td>}
            </tr>
          )),
        ])}
      </tbody>
    </table></div>
  );
}

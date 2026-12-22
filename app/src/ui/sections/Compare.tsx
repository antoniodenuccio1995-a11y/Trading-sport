// Vista a barre delle statistiche: casa contro ospite a colpo d'occhio, con la media del campionato,
// più la "scala degli Over" a colonne e i segnali (forma relativa, tiri in porta, fortuna, serie in corso).
import type { Match } from "../../data/types";
import { pdo, relativeForm, sotr, streaks } from "../../stats/indicators";
import type { Agg } from "../../stats/team";
import { useChartWidth } from "../components/charts";
import { GROUPS, type Metric } from "./metrics";
import { fmtMetric } from "./StatTable";

// voci senza un lato "migliore": soglie di gol, GG, totali, cartellini
const NEUTRAL = /Over|GG|totali|gol medi|Cartellini|0-0|Pareggi/;
const OVERS = ["Over 0,5", "Over 1,5", "Over 2,5", "Over 3,5", "Over 4,5", "Over 5,5", "Over 6,5"];

export function CompareLegend({ home, away, refLabel = "media del campionato", ladder }: { home: string; away: string; refLabel?: string; ladder?: boolean }) {
  return (
    <div class="cmp-legend">
      <span><i class="sw h" />{home}</span><span><i class="sw a" />{away}</span>{ladder ? <span><i class="sw dash" />{refLabel}: linea tratteggiata</span>
        : <span><i class="sw ref" /><em class="ref-num">45%</em>{refLabel}: il numero sulla stanghetta</span>}
    </div>
  );
}

/** Barre affiancate per gruppo: casa a sinistra, ospite a destra; più acceso il lato migliore. */
export function CompareBars({ home, away, refH, refA, skip = [] }: { home: Agg; away: Agg; refH: Agg; refA: Agg; skip?: string[] }) {
  return (
    <div class="cmp">
      {GROUPS.filter((g) => !skip.includes(g.title)).map((g) => {
        const rows = g.rows.filter((m) => m.unit !== "int" && (m.f(home) !== null || m.f(away) !== null));
        if (!rows.length) return null;
        return (
          <section key={g.title} class="cmp-group">
            <h3>{g.title}</h3>
            {rows.map((m) => <Row key={m.label} m={m} h={m.f(home)} a={m.f(away)} rh={m.f(refH)} ra={m.f(refA)} />)}
          </section>
        );
      })}
    </div>
  );
}

function Row({ m, h, a, rh, ra }: { m: Metric; h: number | null; a: number | null; rh: number | null; ra: number | null }) {
  const max = m.unit === "pct" ? 100 : Math.max(0.01, ...[h, a, rh, ra].filter((x): x is number => x !== null)) * 1.12;
  const w = (v: number | null) => (v === null ? 0 : Math.max(0, Math.min(100, (100 * v) / max)));
  // lato migliore: più alto se "up", più basso se "down"; nessuno se neutro o pari
  const best = !m.heat || m.neutral || NEUTRAL.test(m.label) || h === null || a === null || Math.abs(h - a) < (m.unit === "pct" ? 1 : 0.05) ? 0 : (m.heat === "up") === (h > a) ? 1 : 2;
  // medie piccole da tutte e due le parti: i numeri si staccano dal centro invece di finire uno sull'altro
  const near = rh !== null && ra !== null && w(rh) < 10 && w(ra) < 10 ? " near" : "";
  return (
    <div class="cmp-row" title={m.hint}>
      <span class={`cmp-v h${best === 1 ? " best" : ""}`}>{fmtMetric(m, h)}</span>
      <span class="cmp-track l" aria-hidden="true">
        <i class={`bar h${best === 2 ? " dim" : ""}`} style={`transform:scaleX(${w(h) / 100})`} />
        {rh !== null && <b class={`tick${near}`} style={`right:${w(rh)}%`}><em>{fmtMetric(m, rh)}</em></b>}
      </span>
      <span class="cmp-label">{m.label}</span>
      <span class="cmp-track r" aria-hidden="true">
        <i class={`bar a${best === 1 ? " dim" : ""}`} style={`transform:scaleX(${w(a) / 100})`} />
        {ra !== null && <b class={`tick${near}`} style={`left:${w(ra)}%`}><em>{fmtMetric(m, ra)}</em></b>}
      </span>
      <span class={`cmp-v a${best === 2 ? " best" : ""}`}>{fmtMetric(m, a)}</span>
    </div>
  );
}

/** Scala degli Over: per ogni soglia due colonne (casa, ospite) e la media del campionato. */
export function OverLadder({ home, away, league, names }: { home: Agg; away: Agg; league: Agg; names: [string, string] }) {
  const [box, W] = useChartWidth(820);
  const ms = GROUPS.find((g) => g.title === "Scala degli Over")!.rows.filter((m) => OVERS.includes(m.label));
  const H = 250, m = { l: 34, r: 8, t: 18, b: 54 }, iw = W - m.l - m.r, ih = H - m.t - m.b;
  const step = iw / ms.length, bw = Math.min(26, step * 0.32);
  const Y = (v: number) => m.t + ih - (ih * v) / 100;
  return (
    <div ref={box} class="chart-box">
      <svg class="chart ladder" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Scala degli Over: ${names[0]} contro ${names[1]}`}>
        {[0, 25, 50, 75, 100].map((v) => <g key={v}><line x1={m.l} x2={W - m.r} y1={Y(v)} y2={Y(v)} class="grid" /><text x={m.l - 6} y={Y(v) + 4} text-anchor="end" class="tick">{v}%</text></g>)}
        {ms.map((mt, i) => {
          const cx = m.l + step * i + step / 2, vh = mt.f(home), va = mt.f(away), vr = mt.f(league);
          return (
            <g key={mt.label}>
              {vh !== null && <rect x={cx - bw - 1.5} y={Y(vh)} width={bw} height={Math.max(1, Y(0) - Y(vh))} rx={1} class="col h"><title>{`${names[0]} · ${mt.label}: ${Math.round(vh)}%`}</title></rect>}
              {va !== null && <rect x={cx + 1.5} y={Y(va)} width={bw} height={Math.max(1, Y(0) - Y(va))} rx={1} class="col a"><title>{`${names[1]} · ${mt.label}: ${Math.round(va)}%`}</title></rect>}
              {vr !== null && <line x1={cx - bw - 6} x2={cx + bw + 6} y1={Y(vr)} y2={Y(vr)} class="ref-line"><title>{`Media del campionato: ${Math.round(vr)}%`}</title></line>}
              {step > 38 && vh !== null && <text x={cx - bw / 2 - 1.5} y={Y(vh) - 4} text-anchor="middle" class="val">{Math.round(vh)}</text>}
              {step > 38 && va !== null && <text x={cx + bw / 2 + 1.5} y={Y(va) - 4} text-anchor="middle" class="val">{Math.round(va)}</text>}
              <text x={cx} y={H - 30} text-anchor="middle" class="xlab">{mt.label.replace("Over ", "")}</text>
              {vr !== null && <text x={cx} y={H - 16} text-anchor="middle" class="xref">{step > 70 ? "media " : ""}{Math.round(vr)}%</text>}
            </g>
          );
        })}
        <text x={m.l + iw / 2} y={H - 5} text-anchor="middle" class="tick">{step > 70 ? "Over (soglia di gol nella partita)" : "Soglia di gol · sotto, la media del campionato"}</text>
      </svg>
    </div>
  );
}

/** Segnali di una squadra: forma relativa, dominio dei tiri in porta, indice di fortuna, serie in corso. */
export function Signals({ name, list, team, agg, color }: { name: string; list: Match[]; team: number; agg: Agg; color: "h" | "a" }) {
  const rf = relativeForm(list, team), so = sotr(agg), pd = pdo(agg), st = streaks(list, team);
  const f2 = (v: number) => v.toFixed(2).replace(".", ",");
  return (
    <div class={`signals-box ${color}`}>
      <h3><i class={`sw ${color}`} />{name}</h3>
      <ul class="sig-list">
        <li><b>Forma relativa</b>{rf ? <span class={rf.diff >= 0.3 ? "pos" : rf.diff <= -0.3 ? "neg" : ""}>{rf.diff >= 0 ? "▲" : "▼"} {f2(Math.abs(rf.diff))} punti a partita <small>(ultime {rf.n}: {f2(rf.recent)} · periodo: {f2(rf.all)})</small></span> : <span class="muted">servono almeno 10 partite</span>}</li>
        <li><b>Tiri in porta (SoTR)</b>{so !== null ? <span class={so >= 0.55 ? "pos" : so <= 0.45 ? "neg" : ""}>{Math.round(so * 100)}% dei tiri in porta della partita <small>{so >= 0.55 ? "· domina" : so <= 0.45 ? "· subisce il gioco" : "· equilibrio"}</small></span> : <span class="muted">dato non disponibile</span>}</li>
        <li><b>Indice di fortuna (PDO)</b>{pd !== null ? <span class={pd >= 1080 || pd <= 920 ? "warn-t" : ""}>{pd} <small>{pd >= 1080 ? "· risultati migliori del gioco: tende a calare" : pd <= 920 ? "· risultati peggiori del gioco: tende a risalire" : "· nella norma (circa 1000)"}</small></span> : <span class="muted">dato non disponibile</span>}</li>
      </ul>
      {st.length ? <div class="streaks">{st.map((x) => <span key={x.key} class={`streak ${x.good === true ? "good" : x.good === false ? "bad" : ""}`}><b>{x.n}</b> {x.label}</span>)}</div>
        : <p class="muted" style="margin:6px 0 0">Nessuna serie in corso di almeno 3 partite.</p>}
    </div>
  );
}

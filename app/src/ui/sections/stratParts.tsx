// Pezzi comuni alle strategie pronte (pagina Strategie) e a quelle tue (Impostazioni).
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { roiAt, MIN_N, type Filters, type StratResult } from "../../stats/strategies";
import { pp } from "../../stats/insights";
import { DecimalInput, Tabs, fmtOdd } from "../components/common";
import { href } from "../router";

export const n1 = (v: number) => v.toFixed(1).replace(".", ",");
export const sgn = (v: number) => `${v < 0 ? "−" : v > 0 ? "+" : ""}${n1(Math.abs(v))}%`;
export const eur = (v: number) => `${v < 0 ? "−" : v > 0 ? "+" : ""}${Math.abs(v).toFixed(2).replace(".", ",")} €`;
export const pct = (v: number) => `${Math.round(v * 100)}%`;
export const nMatch = (n: number) => `${n.toLocaleString("it-IT")} ${n === 1 ? "partita" : "partite"}`;

export const DEFAULT: Filters = { league: "all", fav: "all", minute: 65, onlyNil: false, commission: 5 };

/** Un gruppo di campi facoltativi: chiuso dice cosa c'è scelto, aperto se qualcosa è già scelto. */
export function Fold({ title, set, none, children }: { title: string; set: string; none: string; children: ComponentChildren }) {
  const [start] = useState(() => !!set);
  return <details class="ed-fold" open={start}><summary><b>{title}</b><span>{set || none}</span></summary><div>{children}</div></details>;
}

export function TrustChip({ r }: { r: StratResult }) {
  if (r.trust === "few") return <span class="chip strat-few">Pochi dati</span>;
  if (r.def.kind === "live") return <span class="chip">Base: {nMatch(r.n)}</span>;
  if (r.trust === "noise") return <span class="chip strat-noise">Può essere caso</span>;
  return <span class={`chip ${r.roi! > 0 ? "strat-up" : "strat-down"}`}>{r.roi! > 0 ? "Positivo oltre il caso" : "Negativo oltre il caso"}</span>;
}


export function PreNumbers({ r }: { r: StratResult }) {
  return (
    <>
      <div class="kpis strat-kpis">
        <div class="kpi"><b class={r.roi! > 0 ? "pos" : r.roi! < 0 ? "neg" : ""}>{sgn(r.roi!)}</b><span>rendimento sul rischio (± {n1(r.roiMargin!)} punti)</span></div>
        <div class="kpi"><b>{pct(r.p)}</b><span>trade vincenti</span></div>
        <div class="kpi"><b>{fmtOdd(r.avgOdds)}</b><span>quota media</span></div>
        <div class="kpi"><b>{eur(r.roi! * 10)}</b><span>ogni 100 trade da 10 € (base: {nMatch(r.n)})</span></div>
        <div class="kpi"><b>{r.lossRun}</b><span>trade perdenti di fila, la serie peggiore</span></div>
      </div>
      <p class="note">Quota: {r.def.oddsLabel}{r.def.exchange ? ", commissione inclusa" : ""}. Prima metà delle partite {r.halves[0] === null ? "—" : sgn(r.halves[0])}, seconda metà {r.halves[1] === null ? "—" : sgn(r.halves[1])}.</p>
      <details class="strat-more">
        <summary>Stagione per stagione</summary>
        <div class="tw"><table class="t">
          <thead><tr><th class="l">Stagione</th><th>Partite</th><th>Vincenti</th><th>Rendimento</th></tr></thead>
          <tbody>{r.seasons.map((x) => <tr key={x.season}><td class="l">{x.season}</td><td>{x.n}</td><td>{Math.round(x.win)}%</td><td class={x.roi! > 0 ? "pos" : x.roi! < 0 ? "neg" : ""}>{x.roi === null ? "—" : sgn(x.roi)}</td></tr>)}</tbody>
        </table></div>
      </details>
    </>
  );
}

export function LiveNumbers({ r, f }: { r: StratResult; f: Filters }) {
  const [odds, setOdds] = useState<number | null>(null);
  const lay = r.def.side === "lay";
  const mine = odds && odds > 1 ? roiAt(r.def.side, odds, r.p, f.commission) : null;
  const near = odds && r.beLow !== null && r.beHigh !== null && odds >= r.beLow && odds <= r.beHigh;
  return (
    <>
      <div class="kpis strat-kpis">
        <div class="kpi"><b>{pct(r.p)}</b><span>vincente ({r.wins.toLocaleString("it-IT")} su {nMatch(r.n)})</span></div>
        <div class="kpi"><b>{fmtOdd(r.be)}</b><span>in pari a quota (tra {fmtOdd(r.beLow)} e {fmtOdd(r.beHigh)})</span></div>
        {r.goalAfter !== null && <div class="kpi"><b>{pct(r.goalAfter)}</b><span>arriva almeno un gol dopo il {f.minute}'</span></div>}
      </div>
      <p class="strat-read">
        {lay ? `In media si perde bancando sopra ${fmtOdd(r.be)}: più bassa è la quota del lay, meglio è.` : `In media si perde entrando sotto ${fmtOdd(r.be)}: serve una quota più alta.`}
        {" "}Commissione {String(f.commission).replace(".", ",")}% inclusa.
      </p>
      <div class="strat-ctl">
        <label>La quota che trovi di solito<DecimalInput class="input" value={odds} onValue={setOdds} placeholder={lay ? "es. 2,10" : "es. 1,80"} /></label>
        {mine !== null && (
          <p class="strat-mine">
            <b class={mine > 0 ? "pos" : mine < 0 ? "neg" : ""}>{sgn(mine)}</b> sul rischio a quota {fmtOdd(odds)}
            {near ? " · vicino alla pari: la differenza può essere caso." : ""}
          </p>
        )}
      </div>
      {r.n >= MIN_N && r.halves[0] !== null && r.halves[1] !== null && (
        <p class="note">Prima metà delle partite vincente {pp("nel", r.halves[0] / 100)}, seconda metà {pp("nel", r.halves[1] / 100)}.</p>
      )}
    </>
  );
}


const STRAT_TABS: [string, string][] = [["strategie", "Come funzionano"], ["avvisi", "Avvisi"]];
/** Titolo e schede comuni a Strategie e Avvisi (dalla 1.40 una voce sola nel menu). */
export const StratHead = ({ active }: { active: "strategie" | "avvisi" }) => (
  <>
    <div class="page-head"><h1>Strategie</h1></div>
    <Tabs tabs={STRAT_TABS} active={active} link={(k) => href([k])} />
  </>
);

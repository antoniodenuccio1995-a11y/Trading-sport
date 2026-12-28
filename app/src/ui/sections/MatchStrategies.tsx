// Strategie su questa partita (scheda "Partite simili"): quali si applicano, cosa rende la giocata
// alla quota di oggi e cosa avrebbe reso in passato nelle partite simili e con le due squadre.
import { useMemo } from "preact/hooks";
import { leagueName, teamName } from "../../data/store";
import type { Match } from "../../data/types";
import { matchStrategies, type MatchStrat } from "../../stats/matchStrategies";
import { oddSource, type CurrentOdds } from "../../data/currentOdds";
import { MIN_N, type Rule, type StratResult } from "../../stats/strategies";
import { Card, fmtOdd, usePref, useStore } from "../components/common";

const RISK = 10;
const eur = (v: number) => `${v < 0 ? "−" : v > 0 ? "+" : ""}${Math.abs(v).toFixed(2).replace(".", ",")} €`;
const pct = (v: number) => `${v < 0 ? "−" : v > 0 ? "+" : ""}${Math.abs(v).toFixed(1).replace(".", ",")}%`;
const FEW = 30;

export function MatchStrategies({ m, odds }: { m: Match; odds?: CurrentOdds }) {
  const s = useStore();
  const [sf] = usePref<{ commission?: number }>("strat.f", {});
  const [rules] = usePref<Rule[]>("strat.mine", []);
  const comm = sf.commission ?? 5;
  const r = useMemo(() => matchStrategies(m, s.matches, { commission: comm, rules, odds }), [m, s.matches, comm, rules, odds]);
  const H = teamName(m.h), A = teamName(m.a);
  const on = r.list.filter((x) => x.fit !== "no"), off = r.list.filter((x) => x.fit === "no");
  const cols = [`${leagueName(m.lg)}, partite simili`, `${H} in casa`, `${A} in trasferta`];
  return (
    <Card title="Strategie su questa partita" cid="partita.simstrategie">
      <p class="note sim-intro">Tocca una strategia per i dettagli. Per ogni strategia che si può usare qui: cosa vinci o perdi con {RISK} € di rischio alla quota di oggi, e cosa avrebbe reso in passato, ripetuta sempre uguale, nelle partite simili ({leagueName(m.lg)}, stessa favorita e fascia di quota), con {H} in casa e con {A} in trasferta. Contano solo le partite giocate prima di questa.</p>
      {on.map((x) => <Row key={x.def.id} x={x} cols={cols} />)}
      {off.length > 0 && (
        <details class="mst-off">
          <summary>Non si applicano a questa partita ({off.length})</summary>
          <ul>{off.map((x) => <li key={x.def.id}><b>{x.def.name}</b>: {x.why}</li>)}</ul>
        </details>
      )}
      <p class="note">Rendimento: profitto medio sul rischio, con le quote di chiusura dell'archivio (media bookmaker; lay su Betfair dal 2024/25, commissione {String(comm).replace(".", ",")}%). Le strategie in diretta non hanno quote storiche: si vede quante volte la giocata è stata vincente e la quota di pareggio. Con una sola squadra le partite sono poche: il risultato può essere solo caso. Letture del passato, non previsioni.</p>
    </Card>
  );
}

function Row({ x, cols }: { x: MatchStrat; cols: string[] }) {
  const live = x.def.kind === "live";
  const rs = [x.sim, x.home, x.away];
  const evClear = x.ev !== null && x.sim.n >= MIN_N && Math.abs(x.ev) > (x.evMargin ?? 0);
  const brief = !x.sim.n ? "Nessuna partita simile nel passato"
    : live ? `Nelle simili vincente ${Math.round(x.sim.p * 100)}%, quota di pareggio ${fmtOdd(x.sim.be)}`
    : `Nelle simili rendimento ${x.sim.roi === null ? "—" : pct(x.sim.roi)}${x.ifWin !== null ? ` · oggi ${eur(RISK * x.ifWin)} / ${eur(-RISK)}` : ""}`;
  return (
    <details class={`mst ${x.def.side}`}>
      <summary>
        <div class="mst-h">
          <b>{x.def.name}</b>
          <span class={`chip ${x.fit === "yes" ? "strat-up" : ""}`}>{x.fit === "yes" ? "Si applica" : `In diretta: ${x.why}`}</span>
        </div>
        <div class="mst-sub muted">{x.def.short}{x.def.id.startsWith("mia-") ? " · tua" : ""}</div>
        <div class="mst-brief">{brief}</div>
      </summary>
      {x.nowOdds !== null && x.ifWin !== null && (
        <p class="mst-now">
          Quota di oggi <b>{fmtOdd(x.nowOdds)}</b>{x.nowSrc && <span class="muted"> ({oddSource(x.nowSrc)})</span>}: se vince <b class="pos">{eur(RISK * x.ifWin)}</b>, se perde <b class="neg">{eur(-RISK)}</b>.
          {x.ev !== null && <> Con la percentuale vincente delle partite simili, in media <b class={evClear ? (x.ev > 0 ? "pos" : "neg") : ""}>{eur((RISK * x.ev) / 100)}</b> a trade (±{((RISK * (x.evMargin ?? 0)) / 100).toFixed(2).replace(".", ",")} €){x.sim.n < MIN_N ? ", pochi dati" : !evClear ? ", può essere caso" : ""}.</>}
        </p>
      )}
      <div class="tw"><table class="t sim-t mst-t">
        <thead><tr><th class="l" />{cols.map((c, i) => <th key={i}>{c}</th>)}</tr></thead>
        <tbody>
          <tr><td class="l">Trade</td>{rs.map((r, i) => <td key={i}>{r.n}{r.n && r.n < FEW ? <small class="muted"><br />pochi</small> : null}</td>)}</tr>
          <tr><td class="l">Vincenti</td>{rs.map((r, i) => <td key={i}>{r.n ? `${Math.round(r.p * 100)}%` : "—"}</td>)}</tr>
          {live
            ? <tr><td class="l">Quota di pareggio</td>{rs.map((r, i) => <td key={i}>{r.n ? fmtOdd(r.be) : "—"}</td>)}</tr>
            : <>
              <tr><td class="l">Rendimento</td>{rs.map((r, i) => <Roi key={i} r={r} />)}</tr>
              <tr><td class="l">Ogni 10 trade da {RISK} €</td>{rs.map((r, i) => <td key={i} class={tone(r)}>{r.roi === null ? "—" : eur(r.roi)}</td>)}</tr>
            </>}
        </tbody>
      </table></div>
      {live && <p class="note mst-note">{x.def.side === "lay" ? "Nel lay conviene entrare sotto la quota di pareggio." : "Nel back conviene entrare sopra la quota di pareggio."}</p>}
    </details>
  );
}

const tone = (r: StratResult) => (r.roi === null || r.n < FEW || Math.abs(r.roi) <= (r.roiMargin ?? 0) ? "muted" : r.roi > 0 ? "pos" : "neg");
function Roi({ r }: { r: StratResult }) {
  if (r.roi === null) return <td class="muted">—</td>;
  return <td class={tone(r)}>{pct(r.roi)}<small class="muted"><br />±{Math.round(r.roiMargin ?? 0)}</small></td>;
}

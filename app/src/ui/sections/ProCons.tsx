// Pro e contro (1.39): scelta una giocata, le statistiche della partita che c'entrano, divise in pro e contro,
// e a che quota si va in pari entrando adesso o più tardi. Verde e rosso solo se provati sull'archivio (stats/factors.ts).
import { useMemo } from "preact/hooks";
import { teamName } from "../../data/store";
import type { CurrentOdds, OddNow } from "../../data/currentOdds";
import type { Match } from "../../data/types";
import { leagueAll } from "../../stats/derived";
import { FACTOR, PLAYS, chance00, drawAfterGoal, factorValue, factorValues, playJudge, proCon, type FKey, type Factor, type Play, type PlayId } from "../../stats/factors";
import { goalsNote, type PreGoals } from "../../stats/implied";
import { fitOf } from "../../stats/matchStrategies";
import { STRATS, breakEven } from "../../stats/strategies";
import { h2h } from "../../stats/team";
import { Card, fmtOdd, useComm, usePref, useStore } from "../components/common";
import { href } from "../router";

const P = (x: number) => `${Math.round(x)}%`;
/** Quota di oggi della giocata (in diretta non c'è). */
function today(id: PlayId, o: CurrentOdds): OddNow | null {
  switch (id) {
    case "layDrawPre": return o.lay.X;
    case "over25": return o.back.o25;
    case "under25": return o.back.u25;
    case "homeFav": return o.back["1"];
    case "drawEven": return o.back.X;
    case "gg": case "ht05": return o.other(id, "b");
  }
  return null;
}

export const Count = ({ r }: { r: { pro: Factor[]; con: Factor[] } }) => <><b class={r.pro.length ? "pos" : ""}>{r.pro.length} pro</b> · <b class={r.con.length ? "neg" : ""}>{r.con.length} contro</b></>;

/** Strategia scelta e statistiche della partita divise per lei: la stessa lettura per il riquadro e per la riga in Sintesi. */
export function useProCon(m: Match) {
  const s = useStore();
  const [id, setId] = usePref<PlayId>("procontro", "layDrawPre");
  const play = PLAYS.find((p) => p.id === id) ?? PLAYS[0];
  const vals = useMemo(() => factorValues(m, leagueAll(m.lg), h2h(s.matches, m.h, m.a, m.d, 6)), [m, s.matches]);
  const r = useMemo(() => proCon(play.id, vals), [play, vals]);
  // le percentuali delle due giocate con una condizione valgono solo nelle partite che la rispettano
  const def = play.id === "homeFav" || play.id === "drawEven" ? STRATS.find((d) => d.id === play.id)! : null;
  const fit = def ? fitOf(def, m) : null, out = fit?.fit === "no" ? fit.why : "";
  return { play, setId, vals, r, out };
}

export function ProCons({ m, g, odds }: { m: Match; g: PreGoals | null; odds: CurrentOdds }) {
  const { play, setId, vals, r, out } = useProCon(m);
  const [comm] = useComm();
  const few = vals.gt === undefined;
  return (
    <Card title="Pro e contro" cid="partita.procontro" right={!out && <span class="pc-n"><Count r={r} /></span>}>
      <label class="pc-pick">Strategia
        <select class="input" value={play.id} onChange={(e) => setId((e.target as HTMLSelectElement).value as PlayId)}>
          {([["pre", "Prima del via"], ["live", "In diretta"]] as const).map(([k, t]) => (
            <optgroup key={k} label={t}>{PLAYS.filter((p) => p.kind === k).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>
          ))}
        </select>
      </label>
      {out ? <p class="empty">Questa partita non rientra: {out}.</p> : <>
        {g && <Price m={m} play={play} g={g} avg={r.avg} now={today(play.id, odds)} comm={comm} />}
        <div class="pc-cols"><List title="Pro" cls="pos" rows={r.pro} avg={r.avg} /><List title="Contro" cls="neg" rows={r.con} avg={r.avg} /></div>
        {!r.pro.length && !r.con.length && <p class="muted">Nessuna statistica spicca: per questa strategia è una partita nella media.</p>}
        {few && <p class="note">Statistiche della stagione dalla sesta partita di ogni squadra in questo campionato.</p>}
        {g && <When m={m} play={play} g={g} comm={comm} />}
        {r.mid.length > 0 && <details class="pc-more"><summary>Nella media <span class="muted">({r.mid.length}, non spostano)</span></summary><Rows rows={r.mid} /></details>}
        {r.weak.length > 0 && (
          <details class="pc-more">
            <summary>Contano poco <span class="muted">({r.weak.length})</span></summary>
            <table class="t pc-w"><thead><tr><th class="l">Statistica</th><th>Qui</th><th>Riesce se è bassa → alta</th></tr></thead>
              <tbody>{r.weak.map((f) => <tr key={f.k}><td class="l">{FACTOR[f.k].label}</td><td>{factorValue(f.k, f.v)}</td><td>{P(f.pLo)} → {P(f.pHi)}</td></tr>)}</tbody></table>
          </details>
        )}
        <p class="note">Misurato su {r.n.toLocaleString("it-IT")} partite dal 2021. Statistiche della stagione, media delle due squadre. Un pro dice che riesce più spesso, non che conviene: la quota lo conta già. Più pro insieme dicono spesso la stessa cosa, non si sommano.</p>
      </>}
    </Card>
  );
}

function Price({ m, play, g, avg, now, comm }: { m: Match; play: Play; g: PreGoals; avg: number; now: OddNow | null; comm: number }) {
  const t = play.minute ?? 0, p = chance00(play.id, g, t), be = breakEven(play.side, p, comm), lay = play.side === "lay";
  // senza la quota lay di oggi si mostra la media dei bookmaker, ma non si confronta: il lay costa di più
  const book = play.id === "layDrawPre" && !now ? m.cd ?? m.od : null, v = now?.v ?? book;
  return (
    <>
      <div class="kpis pc-k">
        <div class="kpi"><b>{P(p * 100)}</b><span>{t ? `riesce, se è 0-0 al ${t}'` : `riesce: ${play.win}`}</span><span>di solito {P(play.avg00 ?? avg)}</span></div>
        <div class="kpi"><b>{fmtOdd(be)}</b><span>quota in pari</span><span>{lay ? "nel lay serve più bassa" : "nel back serve più alta"}</span></div>
        {play.kind === "pre" && <div class="kpi"><b>{fmtOdd(v)}</b><span>quota di oggi{now ? `, ${now.src === "tua" ? "tua" : now.from}` : book ? ", media bookmaker" : ""}</span><span>{!v ? <a href={href(["partita", m.id], { tab: "mercati" })}>scrivila in Mercati</a> : book || !be ? "il lay di solito è più alto" : Math.abs(v - be) < 0.005 ? "uguale a quella in pari" : v < be ? "più bassa di quella in pari" : "più alta di quella in pari"}</span></div>}
      </div>
      {!playJudge(play.id, g.src) && <p class="note">{goalsNote(g)}</p>}
    </>
  );
}

/** Un elenco di pro o di contro. `name`: il nome della statistica (con le squadre, in diretta); `max`: quante in vista, le altre a un tocco. */
export function List({ title, cls, rows, avg, name, max = 99 }: { title: string; cls: string; rows: Factor[]; avg: number; name?: (k: FKey) => string; max?: number }) {
  if (!rows.length) return null;
  const top = rows.length > max + 1 ? rows.slice(0, max) : rows, rest = rows.slice(top.length);
  return (
    <div class="pc-g">
      <div class={`pc-h ${cls}`}><b>{title}</b><span>qui</span><span>riesce <small>(media {P(avg)})</small></span></div>
      <Rows rows={top} cls={cls} name={name} />
      {rest.length > 0 && <details class="pc-more"><summary>Altri {rest.length}</summary><Rows rows={rest} cls={cls} name={name} /></details>}
    </div>
  );
}
function Rows({ rows, cls, name = (k) => FACTOR[k].label }: { rows: Factor[]; cls?: string; name?: (k: FKey) => string }) {
  return (
    <ul class={`pc-l${cls ? "" : " flat"}`}>{rows.map((f) => (
      <li key={f.k}>
        <span class="pc-s">{name(f.k)}<i class={`pc-bar${f.pHi > f.pLo ? "" : " inv"}`} aria-hidden="true"><i style={`left:${f.at}%`} /></i></span>
        <b>{factorValue(f.k, f.v)}</b>
        {cls && <b class={cls}>{P(f.p!)}</b>}
      </li>
    ))}</ul>
  );
}

function When({ m, play, g, comm }: { m: Match; play: Play; g: PreGoals; comm: number }) {
  const lay = play.side === "lay", at = play.minute ?? 30, x = lay ? drawAfterGoal(g, at) : null, favH = g.lh >= g.la;
  return (
    <details class="pc-more pc-when" open>
      <summary>Quando entrare</summary>
      <table class="t"><thead><tr><th class="l">Se è ancora 0-0</th><th>Riesce</th><th>Quota in pari</th></tr></thead>
        <tbody>{play.steps.map((t) => { const p = chance00(play.id, g, t); return <tr key={t} class={t === (play.minute ?? 0) ? "on" : ""}><td class="l">{t ? `${t}'` : "Prima del via"}</td><td>{P(p * 100)}</td><td>{fmtOdd(breakEven(play.side, p, comm))}</td></tr>; })}</tbody></table>
      <p class="note">{lay ? "Nel lay serve una quota più bassa di quella in pari. Più aspetti, meno rischi sulla quota, ma riesce meno spesso." : "Nel back serve una quota più alta di quella in pari."} Commissione {String(comm).replace(".", ",")}% inclusa.</p>
      {x && <p class="pc-goal">Dopo un gol al {at}' finisce comunque in parità: <b>{P((favH ? x.h : x.a) * 100)}</b> se segna {teamName(favH ? m.h : m.a)}, <b>{P((favH ? x.a : x.h) * 100)}</b> se segna {teamName(favH ? m.a : m.h)}.</p>}
    </details>
  );
}

// Diretta (1.24): partita vera mentre si gioca, quota equa adesso, entrare o uscire secondo il modello e il tuo piano.
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import { teamName } from "../../data/store";
import type { Match } from "../../data/types";
import { liveClock, isStale, modelMinute, type LiveRow, type LiveStats } from "../../data/live";
import { hasStoredSession, tradePL, type Trade } from "../../data/personal";
import { exitPL, hasPlan, planLine } from "../../data/plan";
import { loadTrades, marketLabel } from "../../data/trades";
import { liveProbabilities } from "../../stats/live";
import type { Forecast } from "../../stats/poisson";
import { breakEven, closeStake, entryMinute, expected, marketProb, planAlarms } from "../../stats/signals";
import { Card, DecimalInput, Seg, fmtOdd, fmtPct } from "../components/common";

const P = (x: number) => fmtPct(x * 100);
const eur = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(2).replace(".", ",")} €`;
const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(Math.round(v * 100))}%`;
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });

/** Mercati che il conto minuto per minuto copre (i tempi no). */
const MARKETS: [string, string][] = [
  ["1", "1"], ["X", "X"], ["2", "2"], ["o05", "Over 0,5"], ["o15", "Over 1,5"], ["o25", "Over 2,5"], ["o35", "Over 3,5"], ["o45", "Over 4,5"],
  ["u15", "Under 1,5"], ["u25", "Under 2,5"], ["u35", "Under 3,5"], ["gg", "Goal"], ["ng", "No goal"],
];

function StatRow({ k, h, a, pct }: { k: string; h: number | null; a: number | null; pct?: boolean }) {
  if (h === null && a === null) return null;
  const f = (v: number | null) => (v === null ? "—" : pct ? `${Math.round(v)}%` : String(v));
  return <tr><td>{f(h)}</td><td class="l lv-sk">{k}</td><td>{f(a)}</td></tr>;
}

function Stats({ h, a, H, A }: { h: LiveStats; a: LiveStats; H: string; A: string }) {
  return (
    <div class="tw"><table class="t lv-t lv-st">
      <thead><tr><th>{H}</th><th class="l"></th><th>{A}</th></tr></thead>
      <tbody>
        <StatRow k="Tiri" h={h.sh} a={a.sh} /><StatRow k="In porta" h={h.sot} a={a.sot} />
        <StatRow k="Angoli" h={h.co} a={a.co} /><StatRow k="Possesso" h={h.poss} a={a.poss} pct /><StatRow k="Falli" h={h.fo} a={a.fo} />
      </tbody>
    </table></div>
  );
}

/** Entrare adesso: quota offerta contro la stima del modello, commissione compresa. */
function Entry({ p }: { p: ReturnType<typeof liveProbabilities> }) {
  const [mk, setMk] = useState("o25");
  const [side, setSide] = useState<"back" | "lay">("back");
  const [q, setQ] = useState<number | null>(null);
  const [comm, setComm] = useState<number | null>(5);
  const pr = marketProb(mk, p);
  const c = comm ?? 0;
  const be = pr === null ? null : breakEven(side, pr, c);
  const ev = pr !== null && q && q > 1 ? expected(side, q, pr, c) : null;
  const gone = pr !== null && (pr < 0.005 || pr > 0.995);
  return (
    <div class="lv-sig">
      <h3>Entrare adesso?</h3>
      <div class="lv-form">
        <label><span>Mercato</span>
          <select value={mk} onChange={(e) => setMk((e.target as HTMLSelectElement).value)}>{MARKETS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>
        <Seg<"back" | "lay"> label="Back o lay" value={side} onChange={setSide} options={[["back", "Back"], ["lay", "Lay"]]} />
        <label><span>Quota dell'exchange</span><DecimalInput value={q} onValue={setQ} placeholder="es. 2,10" /></label>
        <label><span>Commissione %</span><DecimalInput value={comm} onValue={setComm} /></label>
      </div>
      {pr === null ? <p class="muted">Mercato non coperto dal conto in diretta.</p> : gone ? <p class="muted">Con questo punteggio il mercato è già deciso.</p> : <>
        <p class="lv-say">Stima del modello: <b>{P(pr)}</b>, quota equa <b>{fmtOdd(1 / pr)}</b>. Con la commissione, il {side} è in pari {side === "back" ? "da" : "fino a"} <b>{fmtOdd(be)}</b>.</p>
        {ev !== null && <p class={`lv-verdict ${ev > 0 ? "up" : "down"}`}>
          {ev > 0
            ? <>A {fmtOdd(q)} la resa attesa secondo il modello è <b>{signed(ev)}</b> per ogni euro: la quota è dalla parte giusta della stima.</>
            : <>A {fmtOdd(q)} la resa attesa secondo il modello è <b>{signed(ev)}</b> per ogni euro: per il modello qui non c'è margine.</>}
        </p>}
      </>}
    </div>
  );
}

/** Un trade aperto su questa partita: piano, allarmi, quanto puntare per chiudere. */
function OpenTrade({ t, p, minute, live, m }: { t: Trade; p: ReturnType<typeof liveProbabilities>; minute: number; live: LiveRow; m: Match }) {
  const [now, setNow] = useState<number | null>(null);
  const pr = marketProb(t.mkey, p);
  const entered = entryMinute(Math.floor(t.id / 60000), m.ko);
  const alarms = planAlarms(t, now, minute, live, entered === null ? null : Math.max(entered, 1), { h: teamName(m.h), a: teamName(m.a) });
  const rule = alarms.some((x) => x.k === "target" || x.k === "stop" || x.k === "minute");
  const stake = now ? closeStake(t, now) : null, pl = now ? exitPL(t, now) : null;
  const ev = pr !== null && now && now > 1 ? expected(t.side, now, pr, t.comm ?? 5) : null;
  return (
    <div class="lv-trade">
      <div class="row"><b>{t.side === "lay" ? "Lay" : "Back"} {marketLabel(t.mkey, t.mk)} a {fmtOdd(t.q)}</b><span class="muted">puntata {t.s} €</span></div>
      {hasPlan(t) ? <p class="muted">Il tuo piano: {planLine(t.plan!)}</p> : <p class="muted">Nessun piano di uscita scritto per questo trade.</p>}
      <label class="lv-now-q"><span>Quota di adesso sull'exchange</span><DecimalInput value={now} onValue={setNow} placeholder="es. 3,00" /></label>
      {stake !== null && pl !== null && <p class="lv-say">Per chiudere: <b>{t.side === "lay" ? "back" : "lay"} di {stake.toFixed(2).replace(".", ",")} €</b> a {fmtOdd(now)}. Risultato su tutti gli esiti: <b class={pl >= 0 ? "pos" : "neg"}>{eur(pl)}</b>{pl > 0 ? " (commissione tolta)" : ""}.</p>}
      {alarms.length > 0 && <ul class="lv-alarms">{alarms.map((x, i) => <li key={i} class={x.k}>{x.text}</li>)}</ul>}
      {rule && <p class="lv-plan-first">Il piano l'hai scritto prima di entrare, a mente fredda: di solito conviene seguirlo, anche se il modello dice altro.</p>}
      {pr !== null && <p class="lv-say">Stima del modello adesso: {P(pr)}, quota equa {fmtOdd(1 / pr)}.{ev !== null && <> Se entrassi adesso a {fmtOdd(now)}, la resa attesa sarebbe {signed(ev)}{ev <= 0 ? ": restare dentro non ha margine per il modello." : "."}</>}</p>}
    </div>
  );
}

export function LiveSignals({ m, fc, live, at, manual, children }: { m: Match; fc: Forecast; live: LiveRow; at: string | null; manual?: boolean; children?: ComponentChildren }) {
  const H = teamName(m.h), A = teamName(m.a);
  const minute = modelMinute(live);
  const p = useMemo(() => liveProbabilities(fc.lh, fc.la, { min: minute, h: live.h, a: live.a }), [fc, minute, live.h, live.a]);
  const [trades, setTrades] = useState<Trade[]>([]);
  useEffect(() => {
    if (!hasStoredSession()) return;
    let alive = true;
    loadTrades().then((r) => { if (alive) setTrades(r.trades.filter((t) => t.mid === m.id && tradePL(t) === null && t.res !== "void")); }).catch(() => {});
    return () => { alive = false; };
  }, [m.id]);
  const old = at ? isStale(at) : true;
  const reds = [live.rh && `${H} in ${11 - live.rh}`, live.ra && `${A} in ${11 - live.ra}`].filter(Boolean).join(", ");
  return (
    <Card title="In diretta" cid="partita.diretta">
      <div class={`lv-head ${live.st}`}>
        <span class="lv-clock">{liveClock(live)}</span>
        <span class="lv-sc"><span>{H}</span> <b>{live.h}–{live.a}</b> <span>{A}</span></span>
      </div>
      {manual
        ? <p class="note">Scritta da te, solo su questo telefono o computer. Fonte: tu.</p>
        : <p class="note">{at ? `Aggiornato alle ${hhmm(at)}, ogni minuto circa. Fonte: ESPN.` : "Fonte: ESPN."}{old && live.st !== "post" ? " I dati non arrivano da qualche minuto: controlla il risultato sull'exchange." : ""}</p>}
      {manual && children}
      {live.ev.length > 0 && <ul class="lv-ev">{live.ev.map((e, i) => (
        <li key={i}><span class={`lv-ek ${e.k}`}>{e.k === "g" ? "Gol" : "Rosso"}</span> {e.min} {e.side === "h" ? H : e.side === "a" ? A : ""}{e.by ? ` · ${e.by}` : ""}{e.og ? " (autogol)" : e.pen ? " (rigore)" : ""}</li>
      ))}</ul>}
      {reds && <p class="lv-warn">Espulsione: {reds}. Le stime qui sotto non ne tengono conto, quindi per la squadra in inferiorità sono troppo alte.</p>}
      {!manual && <Stats h={live.sh} a={live.sa} H={H} A={A} />}
      {live.st !== "post" && <Entry p={p} />}
      {live.st !== "post" && trades.length > 0 && <div class="lv-sig"><h3>Uscire adesso?</h3>{trades.map((t) => <OpenTrade key={t.id} t={t} p={p} minute={minute} live={live} m={m} />)}</div>}
      {!manual && children}
      <p class="note">Le stime partono dalla forza delle squadre, dal minuto e dal punteggio. Non sanno di tiri, cambi ed espulsioni. Sui gol possono stare 3-6 punti sotto il vero. Sono una lettura dei numeri, non una previsione certa.</p>
    </Card>
  );
}

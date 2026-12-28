// Diretta (1.24): partita vera mentre si gioca, quota equa adesso, entrare o uscire secondo il modello e il tuo piano.
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import { teamName } from "../../data/store";
import type { Match } from "../../data/types";
import { liveClock, isStale, modelMinute, type LiveRow, type LiveStats } from "../../data/live";
import { hasStoredSession, tradePL, type Trade } from "../../data/personal";
import { exitPL, hasPlan, planLine } from "../../data/plan";
import { loadTrades, marketLabel } from "../../data/trades";
import { liveProbabilities, type LiveProb } from "../../stats/live";
import type { Forecast } from "../../stats/poisson";
import { closeStake, EDGE, entryMinute, expected, marketProb, planAlarms, valueLine, verdict, type ValueLine } from "../../stats/signals";
import { sitProb, SIT_MIN, type Situation } from "../../stats/situation";
import { Agree, sitWhere, useSituation } from "./LiveArchive";
import { Card, DecimalInput, Seg, fmtOdd, fmtPct, usePref } from "../components/common";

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

const SIDE = { back: "Back", lay: "Lay" } as const;
const mkLabel = (k: string) => MARKETS.find((x) => x[0] === k)?.[1] ?? k;

/**
 * La barra delle quote: rosso dove non è di valore, grigio "al limite" (dentro l'errore tipico del modello), verde di valore.
 * Le quote sono in scala logaritmica, la tacca è la quota scritta.
 */
function Scale({ side, v, q }: { side: "back" | "lay"; v: ValueLine; q: number | null }) {
  if (v.even === null) return null;
  const lowCut = side === "back" ? v.none : v.value, highCut = side === "back" ? v.value : v.none;
  const pts = [v.even, lowCut, highCut, q].filter((x): x is number => !!x && x > 1 && isFinite(x));
  const lo = Math.max(1.01, Math.min(...pts) / 1.15), hi = Math.max(...pts) * 1.15;
  const X = (x: number) => Math.max(0, Math.min(100, (100 * Math.log(x / lo)) / Math.log(hi / lo)));
  const a = lowCut ? X(lowCut) : 0, b = highCut ? X(highCut) : 100;
  const [left, right] = side === "back" ? ["no", "value"] : ["value", "no"];
  return (
    <div class="lv-scale" role="img" aria-label={`${SIDE[side]}: ${side === "back" ? `di valore da ${fmtOdd(v.value)} in su` : `di valore fino a ${fmtOdd(v.value)}`}${q ? `, quota scritta ${fmtOdd(q)}` : ""}`}>
      <div class="lv-scale-bar">
        <i class={left} style={`left:0;width:${a}%`} /><i class="thin" style={`left:${a}%;width:${b - a}%`} /><i class={right} style={`left:${b}%;width:${100 - b}%`} />
        {q && q > 1 && <b class="lv-scale-q" style={`left:${X(q)}%`}><span>{fmtOdd(q)}</span></b>}
      </div>
      <div class="lv-scale-ticks">
        {lowCut && <span style={`left:${a}%`}>{fmtOdd(lowCut)}</span>}
        {highCut && <span style={`left:${b}%`}>{fmtOdd(highCut)}</span>}
      </div>
      <p class="lv-scale-leg"><span><i class="value" />di valore</span><span><i class="thin" />al limite</span><span><i class="no" />non di valore</span></p>
    </div>
  );
}

/** Il giudizio in grande: di valore, al limite, non di valore; e da che quota cambia. */
function VerdictBox({ side, q, pr, c, v }: { side: "back" | "lay"; q: number | null; pr: number; c: number; v: ValueLine }) {
  const from = v.value === null ? null : side === "back" ? <>da <b>{fmtOdd(v.value)}</b> in su</> : <>fino a <b>{fmtOdd(v.value)}</b></>;
  const never = <>Con una stima così {side === "back" ? "bassa" : "alta"} il {side} non è mai di valore con margine: il modello è poco preciso agli estremi.</>;
  if (!q || q <= 1) {
    return (
      <div class="lv-vbox wait">
        <p class="lv-vhead">Scrivi la quota che vedi sull'exchange</p>
        <p>{from ? <>Il {side} è di valore {from} (in pari a {fmtOdd(v.even)}).</> : never}</p>
      </div>
    );
  }
  const k = verdict(side, q, pr, c), ev = expected(side, q, pr, c);
  const head = { value: "✓ Di valore", thin: "≈ Al limite", no: "✗ Non di valore" }[k];
  return (
    <div class={`lv-vbox ${k}`}>
      <p class="lv-vhead">{head} <span>a {fmtOdd(q)}</span></p>
      <p class="lv-verdict-t">A {fmtOdd(q)} la resa attesa secondo il modello è <b>{signed(ev)}</b> per ogni euro.</p>
      <p>{k === "value" ? <>Resta di valore {from}.</>
        : k === "thin" ? <>La quota è vicina alla stima: la differenza sta dentro l'errore tipico del modello (circa {Math.round(EDGE * 100)} punti). {from ? <>Diventa di valore {from}.</> : never}</>
        : from ? <>Diventa di valore {from}.</> : never}</p>
    </div>
  );
}

/** Entrare adesso: quota offerta contro la stima del modello e contro l'archivio, commissione compresa. */
function Entry({ p, sit, H, A }: { p: LiveProb; sit: Situation | null; H: string; A: string }) {
  const [mk, setMk] = useState("o25");
  const [side, setSide] = useState<"back" | "lay">("back");
  const [q, setQ] = useState<number | null>(null);
  const [comm, setComm] = useState<number | null>(5);
  const pr = marketProb(mk, p);
  const c = comm ?? 0;
  const gone = pr !== null && (pr < 0.005 || pr > 0.995);
  const v = pr === null ? null : valueLine(side, pr, c);
  const ar = sit ? sitProb(mk, sit.s) : null, n = sit?.s.n ?? 0;
  const arEv = ar !== null && q && q > 1 ? expected(side, q, ar, c) : null;
  const mEv = pr !== null && q && q > 1 ? expected(side, q, pr, c) : null;
  return (
    <div class="lv-sig lv-entry">
      <h3>Entrare adesso?</h3>
      <div class="lv-form">
        <label><span>Mercato</span>
          <select value={mk} onChange={(e) => setMk((e.target as HTMLSelectElement).value)}>{MARKETS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>
        <Seg<"back" | "lay"> label="Back o lay" value={side} onChange={setSide} options={[["back", "Back"], ["lay", "Lay"]]} />
        <label><span>Quota dell'exchange</span><DecimalInput value={q} onValue={setQ} placeholder="es. 2,10" /></label>
        <label><span>Commissione %</span><DecimalInput value={comm} onValue={setComm} /></label>
      </div>
      {pr === null || !v ? <p class="muted">Mercato non coperto dal conto in diretta.</p> : gone ? <p class="muted">Con questo punteggio il mercato è già deciso.</p> : <>
        <VerdictBox side={side} q={q} pr={pr} c={c} v={v} />
        <Scale side={side} v={v} q={q} />
        <p class="lv-say">Stima del modello: <b>{P(pr)}</b>, quota equa <b>{fmtOdd(1 / pr)}</b>. Con la commissione, il {side} è in pari {side === "back" ? "da" : "fino a"} <b>{fmtOdd(v.even)}</b>.</p>
        {sit && <div class="lv-arch">
          <h4>Il secondo parere: l'archivio</h4>
          {ar === null || !n ? <p class="muted">Nessuna partita come questa nell'archivio.</p>
            : n < SIT_MIN ? <p class="muted">Solo {n} {n === 1 ? "partita" : "partite"} come questa ({sitWhere(sit)}): troppo poche per un giudizio.</p>
            : <>
              <p>In <b>{n.toLocaleString("it-IT")}</b> partite come questa ({sitWhere(sit)}) {mkLabel(mk)} è uscito nel <b>{P(ar)}</b>; il modello dice {P(pr)}. <Agree model={pr} p={ar} n={n} /></p>
              {arEv !== null && mEv !== null && <p class={`lv-pro ${(arEv > 0) === (mEv > 0) ? "same" : "diff"}`}>{(arEv > 0) === (mEv > 0)
                ? <>Con la percentuale dell'archivio la resa sarebbe {signed(arEv)}: {arEv > 0 ? "anche l'archivio dice di sì." : "anche l'archivio dice di no."}</>
                : <>Con la percentuale dell'archivio la resa sarebbe {signed(arEv)}: {mEv > 0 ? "il modello dice sì, l'archivio no. Prudenza." : "il modello dice no, l'archivio sì. Non basta per entrare."}</>}</p>}
            </>}
        </div>}
      </>}
      <AllMarkets p={p} sit={sit} c={c} pick={(k) => setMk(k)} H={H} A={A} />
    </div>
  );
}

/** Tutti i mercati in una tabella: da che quota il back è di valore, fino a che quota il lay. */
function AllMarkets({ p, sit, c, pick, H, A }: { p: LiveProb; sit: Situation | null; c: number; pick: (k: string) => void; H: string; A: string }) {
  const [open, setOpen] = usePref("lv.allmk", false);
  const name = (k: string, l: string) => (k === "1" ? `1 · ${H}` : k === "2" ? `2 · ${A}` : l);
  const rows = MARKETS.map(([k, l]) => ({ k, l: name(k, l), pr: marketProb(k, p) })).filter((r) => r.pr !== null && r.pr >= 0.005 && r.pr <= 0.995);
  const n = sit?.s.n ?? 0;
  return (
    <details class="lv-all" open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>Tutti i mercati: da che quota conviene</summary>
      <div class="tw"><table class="t lv-t lv-allt">
        <thead><tr><th class="l">Mercato</th><th>Modello</th><th>Archivio</th><th>Back da</th><th>Lay fino a</th></tr></thead>
        <tbody>{rows.map((r) => {
          const b = valueLine("back", r.pr!, c).value, l = valueLine("lay", r.pr!, c).value, ar = sit && n ? sitProb(r.k, sit.s) : null;
          return (
            <tr key={r.k}>
              <td class="l"><button type="button" class="linkish" onClick={() => pick(r.k)} aria-label={`Scegli ${r.l} nel calcolo`}>{r.l}</button></td>
              <td>{P(r.pr!)}</td>
              <td class={n < SIT_MIN ? "muted" : ""}>{ar === null ? "—" : P(ar)}</td>
              <td><b>{b === null || b > 200 ? "—" : fmtOdd(b)}</b></td>
              <td><b>{l === null || l <= 1.01 ? "—" : fmtOdd(l)}</b></td>
            </tr>
          );
        })}</tbody>
      </table></div>
      <p class="note">Back da: la quota da cui il back è di valore anche se la stima del modello sbagliasse di {Math.round(EDGE * 100)} punti, commissione compresa. Lay fino a: lo stesso per il lay. Tocca un mercato per provarlo nel calcolo qui sopra. Archivio: {n ? `${n.toLocaleString("it-IT")} partite come questa${n < SIT_MIN ? " (poche: in grigio)" : ""}` : "nessuna partita come questa"}.</p>
    </details>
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
  const sit = useSituation(m, { min: minute, h: live.h, a: live.a }, "auto", live.st !== "post");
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
      {live.st !== "post" && <Entry p={p} sit={sit} H={H} A={A} />}
      {live.st !== "post" && trades.length > 0 && <div class="lv-sig"><h3>Uscire adesso?</h3>{trades.map((t) => <OpenTrade key={t.id} t={t} p={p} minute={minute} live={live} m={m} />)}</div>}
      {!manual && children}
      <p class="note">Le stime guardano forza delle squadre, minuto e punteggio. Non vedono tiri, cambi ed espulsioni. Sui gol, provate su 11.000 partite, sbagliano di solito di meno di un punto percentuale. Sono una lettura dei numeri, non una certezza.</p>
    </Card>
  );
}

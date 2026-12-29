// Diretta (1.24): partita vera mentre si gioca. Dalla 1.38 la stima parte dalle quote prese prima del via, l'uscita viene
// prima dell'entrata e una quota "meglio della stima" non è un invito a entrare: nelle prove era in pari.
import type { ComponentChildren } from "preact";
import { useMemo, useState } from "preact/hooks";
import { commText } from "../../data/commission";
import { dayToIso } from "../../data/dates";
import { liveClock, isStale, modelMinute, type LiveRow, type LiveStats } from "../../data/live";
import { hasStoredSession, type Trade } from "../../data/personal";
import { leagueName, teamName } from "../../data/store";
import { DEFAULT_SETTINGS, NO_STRATEGY, currentBalance, marketLabel, strategyOf } from "../../data/trades";
import type { Match } from "../../data/types";
import { canJudge, goalsNote, type PreGoals } from "../../stats/implied";
import { liveProbabilities, type LiveProb } from "../../stats/live";
import { EDGE, expected, marketProb, valueLine, verdict, type ValueLine } from "../../stats/signals";
import { sitProb, SIT_MIN, type Situation } from "../../stats/situation";
import { Agree, sitWhere, useSituation } from "./LiveArchive";
import { LiveTrades, openOn } from "./LiveTrades";
import { Card, DecimalInput, Seg, fmtOdd, fmtPct, useComm, usePref } from "../components/common";
import { useMyTrades } from "../components/useMyTrades";
import { TradeForm, newTrade } from "../pages/Trades";

const P = (x: number) => fmtPct(x * 100);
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

/** La barra delle quote: rosso peggio della stima, grigio chiaro in linea (dentro l'errore della stima), grigio pieno meglio. */
function Scale({ side, v, q }: { side: "back" | "lay"; v: ValueLine; q: number | null }) {
  if (v.even === null) return null;
  const lowCut = side === "back" ? v.none : v.value, highCut = side === "back" ? v.value : v.none;
  const pts = [v.even, lowCut, highCut, q].filter((x): x is number => !!x && x > 1 && isFinite(x));
  const lo = Math.max(1.01, Math.min(...pts) / 1.15), hi = Math.max(...pts) * 1.15;
  const X = (x: number) => Math.max(0, Math.min(100, (100 * Math.log(x / lo)) / Math.log(hi / lo)));
  const a = lowCut ? X(lowCut) : 0, b = highCut ? X(highCut) : 100;
  const [left, right] = side === "back" ? ["no", "value"] : ["value", "no"];
  return (
    <div class="lv-scale" role="img" aria-label={`${SIDE[side]}: meglio della stima ${side === "back" ? `da ${fmtOdd(v.value)} in su` : `fino a ${fmtOdd(v.value)}`}${q ? `, quota scritta ${fmtOdd(q)}` : ""}`}>
      <div class="lv-scale-bar">
        <i class={left} style={`left:0;width:${a}%`} /><i class="thin" style={`left:${a}%;width:${b - a}%`} /><i class={right} style={`left:${b}%;width:${100 - b}%`} />
        {q && q > 1 && <b class="lv-scale-q" style={`left:${X(q)}%`}><span>{fmtOdd(q)}</span></b>}
      </div>
      <div class="lv-scale-ticks">
        {lowCut && <span style={`left:${a}%`}>{fmtOdd(lowCut)}</span>}
        {highCut && <span style={`left:${b}%`}>{fmtOdd(highCut)}</span>}
      </div>
      <p class="lv-scale-leg"><span><i class="no" />peggio della stima</span><span><i class="thin" />in linea</span><span><i class="value" />meglio</span></p>
    </div>
  );
}

/** Il giudizio in grande: come sta la quota rispetto alla stima. Mai un invito a entrare. */
function VerdictBox({ side, q, pr, c, v, judge }: { side: "back" | "lay"; q: number | null; pr: number; c: number; v: ValueLine; judge: boolean }) {
  const even = <>Il {side} va in pari {side === "back" ? "da" : "fino a"} <b>{fmtOdd(v.even)}</b>.</>;
  if (!judge) {
    return (
      <div class="lv-vbox wait">
        <p class="lv-vhead">Senza quote di prima del via non do un giudizio</p>
        <p>La stima viene solo dalle statistiche: è troppo imprecisa per dire se una quota è alta. La prossima volta scrivi le quote in Mercati prima del calcio d'inizio.</p>
      </div>
    );
  }
  if (!q || q <= 1) return <div class="lv-vbox wait"><p class="lv-vhead">Scrivi la quota che vedi sull'exchange</p><p>{even}</p></div>;
  const k = verdict(side, q, pr, c), ev = <b>{signed(expected(side, q, pr, c))}</b>;
  return (
    <div class={`lv-vbox ${k}`}>
      <p class="lv-vhead">{{ value: "Meglio della stima", thin: "In linea con la stima", no: "Peggio della stima" }[k]} <span>a {fmtOdd(q)}</span></p>
      {k === "value" ? <>
          <p><b>Non è un segnale per entrare.</b> Sulla carta {ev} per ogni euro, ma in 394 casi così di partite vere il risultato è stato +1%, con un margine di ±15: in pari.</p>
          <p>Guarda la partita: il mercato può aver visto un'espulsione, un infortunio, un assedio.</p>
        </>
        : k === "thin" ? <p>La differenza sta dentro l'errore della stima (circa {Math.round(EDGE * 100)} punti): nessun vantaggio. {even}</p>
        : <p>Alla lunga si perde: a {fmtOdd(q)} la stima dà {ev} per ogni euro. {even}</p>}
    </div>
  );
}

/** Entrare adesso: la quota offerta contro la stima, commissione compresa, e quante volte è successo nell'archivio. */
function Entry({ m, g, p, sit, H, A, now, minute }: { m: Match; g: PreGoals; p: LiveProb; sit: Situation | null; H: string; A: string; now: string; minute: number }) {
  const [mk, setMk] = useState("o25");
  const [side, setSide] = useState<"back" | "lay">("back");
  const [q, setQ] = useState<number | null>(null);
  const [c] = useComm();
  const { load, save } = useMyTrades();
  const [form, setForm] = useState<{ t: Trade; strategies: string[] } | null>(null), [msg, setMsg] = useState<"" | "login" | "ok" | "busy">("");
  const pr = marketProb(mk, p);
  const gone = pr !== null && (pr < 0.005 || pr > 0.995);
  const v = pr === null ? null : valueLine(side, pr, c), judge = canJudge(g.src, mk);
  const ar = sit ? sitProb(mk, sit.s) : null, n = sit?.s.n ?? 0;
  const start = async () => {
    if (!hasStoredSession()) { setMsg("login"); return; }
    setMsg("busy");
    const s = await load(), set = s?.settings ?? DEFAULT_SETTINGS, list = s?.list ?? [];
    setMsg("");
    setForm({
      strategies: [...new Set(list.map(strategyOf))].filter((x) => x !== NO_STRATEGY),
      t: { ...newTrade(set, { mid: m.id, mkey: mk, mk: marketLabel(mk), d: dayToIso(m.d), lg: leagueName(m.lg), m: `${H} – ${A}`, side, q: q ?? 0, comm: c, st: "In diretta", n: `Stima ${P(pr!)} · ${now}` }, currentBalance(list, set)), em: minute },
    });
  };
  return (
    <div class="lv-entry">
      <p class="note">{goalsNote(g)}</p>
      <div class="lv-form">
        <label><span>Mercato</span>
          <select class="input" value={mk} onChange={(e) => setMk((e.target as HTMLSelectElement).value)}>{MARKETS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>
        <Seg<"back" | "lay"> label="Back o lay" value={side} onChange={setSide} options={[["back", "Back"], ["lay", "Lay"]]} />
        <label><span>Quota dell'exchange</span><DecimalInput class="input" value={q} onValue={setQ} placeholder="es. 2,10" /></label>
      </div>
      {pr === null || !v ? <p class="muted">Mercato non coperto dal conto in diretta.</p> : gone ? <p class="muted">Con questo punteggio il mercato è già deciso.</p> : <>
        <VerdictBox side={side} q={q} pr={pr} c={c} v={v} judge={judge} />
        {judge && <Scale side={side} v={v} q={q} />}
        <p class="lv-say">Stima: <b>{P(pr)}</b>, quota equa <b>{fmtOdd(1 / pr)}</b>.</p>
        <p class="note">Commissione {commText(c)} compresa. Si cambia in <a href="#/impostazioni?tab=altro">Impostazioni</a>.</p>
        {sit && <div class="lv-arch">
          <h4>Nell'archivio</h4>
          {ar === null || !n ? <p class="muted">Nessuna partita come questa nell'archivio.</p>
            : n < SIT_MIN ? <p class="muted">Solo {n} {n === 1 ? "partita" : "partite"} come questa ({sitWhere(sit)}): troppo poche.</p>
            : <p>In <b>{n.toLocaleString("it-IT")}</b> partite come questa ({sitWhere(sit)}) {mkLabel(mk)} è uscito nel <b>{P(ar)}</b>; la stima dice {P(pr)}. <Agree model={pr} p={ar} n={n} /></p>}
        </div>}
        {q && q > 1 && !form && <button type="button" class="btn lv-open" disabled={msg === "busy"} onClick={start}>Sei entrato? Apri il trade</button>}
      </>}
      {msg === "login" && <div class="banner" role="status">Per registrare un trade fai l'accesso dall'<a href="#/personale"><b>Area personale</b></a>.</div>}
      {msg === "ok" && <div class="banner" role="status">Trade registrato: lo trovi qui sopra, in "Uscire adesso?".</div>}
      {form && <TradeForm key={form.t.id} isNew value={form.t} strategies={form.strategies} onCancel={() => setForm(null)} onSave={async (t) => { await save(t); setForm(null); setMsg("ok"); }} />}
      <AllMarkets p={p} g={g} sit={sit} c={c} pick={(k) => setMk(k)} H={H} A={A} />
    </div>
  );
}

/** Tutti i mercati in una tabella: stima, archivio e quota a cui back e lay vanno in pari. */
function AllMarkets({ p, g, sit, c, pick, H, A }: { p: LiveProb; g: PreGoals; sit: Situation | null; c: number; pick: (k: string) => void; H: string; A: string }) {
  const [open, setOpen] = usePref("lv.allmk", false);
  const name = (k: string, l: string) => (k === "1" ? `1 · ${H}` : k === "2" ? `2 · ${A}` : l);
  const rows = MARKETS.map(([k, l]) => ({ k, l: name(k, l), pr: marketProb(k, p) })).filter((r) => r.pr !== null && r.pr >= 0.005 && r.pr <= 0.995);
  const n = sit?.s.n ?? 0;
  return (
    <details class="lv-all" open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>Tutti i mercati: le quote in pari</summary>
      <div class="tw"><table class="t lv-t lv-allt">
        <thead><tr><th class="l">Mercato</th><th>Stima</th><th>Archivio</th><th>Back da</th><th>Lay fino a</th></tr></thead>
        <tbody>{rows.map((r) => {
          const ok = canJudge(g.src, r.k), b = ok ? valueLine("back", r.pr!, c).even : null, l = ok ? valueLine("lay", r.pr!, c).even : null, ar = sit && n ? sitProb(r.k, sit.s) : null;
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
      <p class="note">Back da, lay fino a: le quote a cui non si vince e non si perde, commissione compresa. {rows.some((r) => !canJudge(g.src, r.k)) ? "Il trattino vuol dire che mancano le quote di prima del via. " : ""}Tocca un mercato per provarlo qui sopra. Archivio: {n ? `${n.toLocaleString("it-IT")} partite come questa${n < SIT_MIN ? " (poche: in grigio)" : ""}` : "nessuna partita come questa"}.</p>
    </details>
  );
}

export function LiveSignals({ m, g, live, at, manual, children }: { m: Match; g: PreGoals | null; live: LiveRow; at: string | null; manual?: boolean; children?: ComponentChildren }) {
  const H = teamName(m.h), A = teamName(m.a);
  const minute = modelMinute(live), done = live.st === "post";
  const p = useMemo(() => (g ? liveProbabilities(g.lh, g.la, { min: minute, h: live.h, a: live.a }) : null), [g, minute, live.h, live.a]);
  const sit = useSituation(m, { min: minute, h: live.h, a: live.a }, "auto", !done);
  const inTrade = openOn(useMyTrades().snap?.list, m.id).length > 0;
  // null = scelta automatica: con un trade aperto "Entrare adesso?" resta chiuso
  const [openE, setOpenE] = useState<boolean | null>(null);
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
        : <p class="note">{at ? `Aggiornato alle ${hhmm(at)}, ogni minuto circa. Fonte: ESPN.` : "Fonte: ESPN."}{old && !done ? " I dati non arrivano da qualche minuto: controlla il risultato sull'exchange." : ""}</p>}
      {manual && children}
      {reds && <p class="lv-warn">Espulsione: {reds}. Le stime qui sotto non ne tengono conto, quindi per la squadra in inferiorità sono troppo alte.</p>}
      {!done && <LiveTrades m={m} p={p} minute={minute} live={live} />}
      {live.ev.length > 0 && <ul class="lv-ev">{live.ev.map((e, i) => (
        <li key={i}><span class={`lv-ek ${e.k}`}>{e.k === "g" ? "Gol" : "Rosso"}</span> {e.min} {e.side === "h" ? H : e.side === "a" ? A : ""}{e.by ? ` · ${e.by}` : ""}{e.og ? " (autogol)" : e.pen ? " (rigore)" : ""}</li>
      ))}</ul>}
      {!manual && <Stats h={live.sh} a={live.sa} H={H} A={A} />}
      {!done && (g && p
        ? <details class="lv-sig lv-ent" open={openE ?? !inTrade} onToggle={(e) => { const o = (e.currentTarget as HTMLDetailsElement).open; if (o !== (openE ?? !inTrade)) setOpenE(o); }}>
            <summary>Entrare adesso?{inTrade && <span class="muted"> Hai già un trade aperto su questa partita</span>}</summary>
            <Entry m={m} g={g} p={p} sit={sit} H={H} A={A} minute={minute} now={`${liveClock(live)}, ${live.h}-${live.a}`} />
          </details>
        : <p class="muted">Pochi dati e nessuna quota di prima del via: niente stima per questa partita.</p>)}
      {!manual && children}
      <p class="note">Le stime guardano forza delle squadre, minuto e punteggio. Non vedono tiri, cambi ed espulsioni. Sono una lettura dei numeri, non una certezza.</p>
    </Card>
  );
}

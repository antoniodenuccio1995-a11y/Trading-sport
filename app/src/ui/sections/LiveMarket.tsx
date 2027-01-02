// "Entrare adesso?" (1.41): i mercati divisi come su un exchange e, per quello scelto, come è cambiato dal via, le statistiche
// pro e contro con questo punteggio, cosa succede da qui in poi, la quota che si vede e il trade.
// Una quota "meglio della stima" non è un invito a entrare: nelle prove era in pari.
import "../live.css";
import { useMemo, useRef, useState } from "preact/hooks";
import { commText } from "../../data/commission";
import { dayToIso } from "../../data/dates";
import { hasStoredSession, type Trade } from "../../data/personal";
import { getStore, leagueName } from "../../data/store";
import { DEFAULT_SETTINGS, MARKET_GROUPS, NO_STRATEGY, currentBalance, marketLabel, strategyOf } from "../../data/trades";
import type { Match } from "../../data/types";
import { leagueAll } from "../../stats/derived";
import { factorLabel, factorValues } from "../../stats/factors";
import { canJudge, goalsNote, type PreGoals } from "../../stats/implied";
import { ahead, chancesAt, chancesBefore, decided, liveProCon, measuredOn, type LiveAt } from "../../stats/liveMarkets";
import { breakEven, expected, valueLine, verdict, type ValueLine } from "../../stats/signals";
import { SIT_MIN, agree, sitProb, type Situation } from "../../stats/situation";
import { h2h } from "../../stats/team";
import { DecimalInput, Seg, fmtOdd, fmtPct, useComm, usePref } from "../components/common";
import { useMyTrades } from "../components/useMyTrades";
import { OldOdd, useLiveOdd } from "../components/useLiveOdd";
import { TradeForm, newTrade } from "../pages/Trades";
import { List } from "./ProCons";

type Side = "back" | "lay";
const SIDE = { back: "Back", lay: "Lay" } as const;
const P = (x: number) => fmtPct(x * 100);
const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(Math.round(v * 100))}%`;
const it = (n: number) => n.toLocaleString("it-IT");
const groupOf = (k: string) => MARKET_GROUPS.find((g) => g.keys.includes(k))?.k ?? "gol";
/** Il nome sulla riga: il tempo lo dice già il gruppo. */
const rowName = (k: string, H: string, A: string) => (k[0] === "1" ? H : k[0] === "2" ? A : k[0] === "X" ? "Pareggio" : marketLabel(k).replace(/ [12]° tempo$| \((GG|NG)\)$/g, ""));
const fullName = (k: string, H: string, A: string) => `${rowName(k, H, A)}${k.endsWith("h1") ? " 1° tempo" : k.endsWith("h2") ? " 2° tempo" : ""}`;
/** Oltre queste quote la riga non dice più niente di utile. */
const showOdd = (v: number | null) => (v === null || v > 200 || v <= 1.01 ? "—" : fmtOdd(v));

/** Una riga di caselle: minuto (o squadra) sopra, il numero grande, un dettaglio sotto. */
export function Strip({ label, cells }: { label: string; cells: { top: string; big: string; sub?: string; cls?: string }[] }) {
  if (!cells.length) return null;
  return (
    <div class="lm-strip">
      <span class="lm-sl">{label}</span>
      <ol style={`--n:${cells.length}`}>{cells.map((c) => <li key={c.top}><span>{c.top}</span><b class={c.cls ?? ""}>{c.big}</b>{c.sub && <small>{c.sub}</small>}</li>)}</ol>
    </div>
  );
}

export function LiveMarket({ m, g, st, sit, H, A, now, minute }: { m: Match; g: PreGoals; st: LiveAt; sit: Situation | null; H: string; A: string; now: string; minute: number }) {
  const [sel, setSel] = usePref<{ k: string; side: Side }>("lv.sel", { k: "o25", side: "back" });
  const [group, setGroup] = useState(() => groupOf(sel.k));
  const [c] = useComm();
  const chance = useMemo(() => chancesAt(g, st), [g, st.min, st.h, st.a, st.second]), before = useMemo(() => chancesBefore(g), [g]);
  const open = (k: string) => { const p = chance(k); return p !== null && !decided(p); };
  const keys = MARKET_GROUPS.find((x) => x.k === group)!.keys, alive = keys.filter(open);
  // il più incerto del gruppo: toccando un gruppo l'analisi parte da lì
  const best = (ks: string[]) => [...ks].sort((a, b) => Math.abs(chance(a)! - 0.5) - Math.abs(chance(b)! - 0.5))[0];
  const cur = alive.includes(sel.k) ? sel.k : best(alive), gone = keys.includes(sel.k) && !open(sel.k) && alive.length > 0;
  // sul telefono l'analisi sta sotto le quote: se non si vede, si scorre fin lì
  const panel = useRef<HTMLDivElement>(null);
  const pick = (k: string, side: Side) => {
    setSel({ k, side });
    const el = panel.current;
    if (el && el.getBoundingClientRect().top > innerHeight * 0.55) el.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  };
  const toGroup = (k: string) => { setGroup(k); const ks = MARKET_GROUPS.find((x) => x.k === k)!.keys.filter(open); if (ks.length) setSel({ k: best(ks), side: sel.side }); };
  return (
    <div class="lv-entry">
      {g.src !== "quote" && <p class="note">{goalsNote(g)}</p>}
      <div class="lm-groups"><Seg label="Tipo di mercato" value={group} onChange={toGroup} options={MARKET_GROUPS.map((x) => [x.k, x.label] as [string, string])} /></div>
      {gone && <p class="note">{fullName(sel.k, H, A)}: con questo punteggio è già deciso.</p>}
      {!cur ? <p class="empty">{group === "h1" && st.min >= 45 ? "Il 1° tempo è finito." : group === "h2" && st.second === null ? "I gol in elenco non tornano con il punteggio: non so quanti sono del 2° tempo." : "Con questo punteggio è già tutto deciso."}</p>
        : <div class="lm-cols">
            <div class="lm-board" role="table" aria-label="Mercati: quanto è probabile adesso e quote in pari">
              <div class="lm-r lm-rh" role="row"><span role="columnheader">Quote in pari</span><span role="columnheader">Adesso</span><span role="columnheader">Back da</span><span role="columnheader">Lay fino a</span></div>
              {alive.map((k) => {
                const p = chance(k)!, was = before(k), ok = canJudge(g.src, k);
                return (
                  <div class={`lm-r${k === cur ? " on" : ""}`} role="row" key={k}>
                    <b role="rowheader">{rowName(k, H, A)}</b>
                    <span class="lm-p" role="cell"><b>{P(p)}</b>{was !== null && <small>era {P(was)}</small>}</span>
                    {(["back", "lay"] as const).map((side) => (
                      <span role="cell" key={side}><button type="button" class={`lm-q ${side}`} aria-pressed={k === cur && side === sel.side} aria-label={`${SIDE[side]} ${fullName(k, H, A)}`} onClick={() => pick(k, side)}>{ok ? showOdd(breakEven(side, p, c)) : "—"}</button></span>
                    ))}
                  </div>
                );
              })}
            </div>
            <div ref={panel} class="lm-anchor"><Panel key={`${cur}${sel.side}`} m={m} g={g} st={st} sit={sit} H={H} A={A} now={now} minute={minute} k={cur} side={sel.side} c={c} p={chance(cur)!} was={before(cur)} /></div>
          </div>}
    </div>
  );
}

function Panel({ m, g, st, sit, H, A, now, minute, k, side, c, p, was }: { m: Match; g: PreGoals; st: LiveAt; sit: Situation | null; H: string; A: string; now: string; minute: number; k: string; side: Side; c: number; p: number; was: number | null }) {
  const { q, set: setQ, at: when, old } = useLiveOdd(m.id, k, side, st, minute);
  const lay = side === "lay", win = (x: number) => (lay ? 1 - x : x), judge = canJudge(g.src, k), name = fullName(k, H, A);
  const vals = useMemo(() => factorValues(m, leagueAll(m.lg), h2h(getStore().matches, m.h, m.a, m.d, 6)), [m]);
  const r = useMemo(() => liveProCon(k, side, st, vals), [k, side, st.min, st.h, st.a, st.second, vals]);
  const go = useMemo(() => ahead(k, g, st), [k, g, st.min, st.h, st.a, st.second]);
  const ar = sit ? sitProb(k, sit.s) : null, n = sit ? (k.endsWith("h1") ? sit.s.htN : sit.s.n) : 0, far = ar !== null && n >= SIT_MIN ? agree(p, ar, n) : null;
  const cell = (top: string, x: number) => (decided(x) ? { top, big: win(x) > 0.5 ? "vinto" : "perso", cls: win(x) > 0.5 ? "pos" : "neg" } : { top, big: P(win(x)), sub: judge ? showOdd(breakEven(side, x, c)) : undefined });
  const v = valueLine(side, p, c);
  return (
    <section class="lm-panel" aria-label={`${SIDE[side]} ${name}`}>
      <h3><span class={`lm-tag ${side}`}>{SIDE[side]}</span> {name}</h3>
      <div class="kpis pc-k">
        <div class="kpi"><b>{was !== null && <><small>{P(win(was))} → </small></>}{P(win(p))}</b><span>riesce: prima del via, adesso</span></div>
        <div class="kpi"><b>{judge ? fmtOdd(v.even) : "—"}</b><span>quota in pari</span><span>{lay ? "nel lay serve più bassa" : "nel back serve più alta"}</span></div>
        {far && far !== "few" ? <div class="kpi"><b>{P(win(ar!))}</b><span>archivio, {it(n)} partite</span><span>{far === "same" ? "come la stima" : (far === "higher") !== lay ? "più della stima" : "meno della stima"}</span></div>
          : r && <div class="kpi"><b>{fmtPct(r.avg)}</b><span>di solito, al {r.at}'</span><span>{measuredOn(k, st)}</span></div>}
      </div>
      {r ? <>
          <div class="lm-pc"><List title="Pro" cls="pos" rows={r.pro} avg={r.avg} max={3} name={(x) => factorLabel(x, H, A)} /><List title="Contro" cls="neg" rows={r.con} avg={r.avg} max={3} name={(x) => factorLabel(x, H, A)} /></div>
          <p class="note">{!r.pro.length && !r.con.length ? (vals.gt === undefined ? "Statistiche della stagione dalla sesta partita di ogni squadra. " : "Nessuna statistica spicca: partita nella media. ") : ""}Pro e contro misurati al {r.at}' {measuredOn(k, st)}, su {it(r.n)} partite.</p>
        </>
        : <p class="muted">Con questo punteggio nessuna statistica di prima del via sposta abbastanza.</p>}
      {(go.stay.length > 0 || go.goal.length > 0) && <div class="lm-next">
        <h4>Da qui in poi <span class="muted">riesce{judge ? " e quota in pari" : ""}</span></h4>
        <Strip label={`Se resta ${st.h}–${st.a}`} cells={go.stay.map((x) => cell(`${x.t}'`, x.p))} />
        <Strip label="Se segna adesso" cells={go.goal.map((x) => cell(x.side === "h" ? H : A, x.p))} />
      </div>}
      <label class="lm-odd"><span>Quota che vedi{when !== null && <small class="muted"> scritta al {when}'</small>}</span><DecimalInput class="input" value={q} onValue={setQ} placeholder="es. 2,10" /></label>
      <OldOdd o={old} onUse={setQ} />
      <Verdict side={side} q={q} p={p} c={c} judge={judge} />
      {judge && q !== null && q > 1 && <Scale side={side} v={v} q={q} />}
      <OpenHere m={m} k={k} side={side} q={q} c={c} H={H} A={A} minute={minute} p={p} note={`Stima ${P(p)} · ${now}`} />
    </section>
  );
}

/** Come sta la quota rispetto alla stima. Mai un invito a entrare. */
function Verdict({ side, q, p, c, judge }: { side: Side; q: number | null; p: number; c: number; judge: boolean }) {
  if (!judge) return <div class="lv-vbox wait"><p class="lv-vhead">Senza quote di prima del via non do un giudizio</p><p>La prossima volta scrivile in Mercati prima del calcio d'inizio.</p></div>;
  if (!q || q <= 1) return null;
  const k = verdict(side, q, p, c);
  return (
    <div class={`lv-vbox ${k}`}>
      <p class="lv-vhead">{{ value: "Meglio della stima", thin: "In linea con la stima", no: "Peggio della stima" }[k]} <span>{signed(expected(side, q, p, c))} per ogni euro</span></p>
      {k === "value" ? <p><b>Non è un segnale per entrare:</b> in 394 casi così il risultato è stato in pari (+1%, margine ±15). Il mercato può aver visto qualcosa in campo.</p>
        : <p>{k === "thin" ? "La differenza sta dentro l'errore della stima: nessun vantaggio." : "A questa quota alla lunga si perde."}</p>}
    </div>
  );
}

/** La barra delle quote: rosso peggio della stima, grigio chiaro in linea (dentro l'errore della stima), grigio pieno meglio. */
function Scale({ side, v, q }: { side: Side; v: ValueLine; q: number }) {
  const lowCut = side === "back" ? v.none : v.value, highCut = side === "back" ? v.value : v.none;
  const pts = [v.even, lowCut, highCut, q].filter((x): x is number => !!x && x > 1 && isFinite(x));
  const lo = Math.max(1.01, Math.min(...pts) / 1.15), hi = Math.max(...pts) * 1.15;
  const X = (x: number) => Math.max(0, Math.min(100, (100 * Math.log(x / lo)) / Math.log(hi / lo)));
  const a = lowCut ? X(lowCut) : 0, b = highCut ? X(highCut) : 100;
  const [left, right] = side === "back" ? ["no", "value"] : ["value", "no"];
  return (
    <div class="lv-scale" role="img" aria-label={`${SIDE[side]}: meglio della stima ${side === "back" ? `da ${fmtOdd(v.value)} in su` : `fino a ${fmtOdd(v.value)}`}, quota scritta ${fmtOdd(q)}`}>
      <div class="lv-scale-bar">
        <i class={left} style={`left:0;width:${a}%`} /><i class="thin" style={`left:${a}%;width:${b - a}%`} /><i class={right} style={`left:${b}%;width:${100 - b}%`} />
        <b class="lv-scale-q" style={`left:${X(q)}%`}><span>{fmtOdd(q)}</span></b>
      </div>
      <div class="lv-scale-ticks">
        {lowCut && <span style={`left:${a}%`}>{fmtOdd(lowCut)}</span>}
        {highCut && <span style={`left:${b}%`}>{fmtOdd(highCut)}</span>}
      </div>
      <p class="lv-scale-leg"><span><i class="no" />peggio</span><span><i class="thin" />in linea</span><span><i class="value" />meglio</span></p>
    </div>
  );
}

/** Il trade dal mercato scelto: modulo breve già compilato. */
function OpenHere({ m, k, side, q, c, H, A, minute, p, note }: { m: Match; k: string; side: Side; q: number | null; c: number; H: string; A: string; minute: number; p: number; note: string }) {
  const { load, save } = useMyTrades();
  const [form, setForm] = useState<{ t: Trade; strategies: string[] } | null>(null), [msg, setMsg] = useState<"" | "login" | "ok" | "busy">("");
  const start = async () => {
    if (!hasStoredSession()) { setMsg("login"); return; }
    setMsg("busy");
    const s = await load(), set = s?.settings ?? DEFAULT_SETTINGS, list = s?.list ?? [];
    setMsg("");
    setForm({
      strategies: [...new Set(list.map(strategyOf))].filter((x) => x !== NO_STRATEGY),
      t: { ...newTrade(set, { mid: m.id, mkey: k, mk: marketLabel(k), d: dayToIso(m.d), lg: leagueName(m.lg), m: `${H} – ${A}`, side, q: q ?? 0, comm: c, st: "In diretta", n: note }, currentBalance(list, set)), em: minute, p: Math.round(p * 1000) / 1000 },
    });
  };
  return (
    <>
      {!form && <button type="button" class="btn primary lv-open" disabled={msg === "busy"} onClick={start}>Apri il trade</button>}
      {msg === "login" && <div class="banner" role="status">Per registrare un trade fai l'accesso in <a href="#/registro"><b>Trade</b></a>.</div>}
      {msg === "ok" && <div class="banner" role="status">Trade registrato: lo trovi in "Uscire adesso?".</div>}
      {form && <TradeForm key={form.t.id} quick isNew value={form.t} strategies={form.strategies} onCancel={() => setForm(null)} onSave={async (t) => { await save(t); setForm(null); setMsg("ok"); }} />}
      <p class="note">Commissione {commText(c)} compresa. Si cambia in <a href="#/impostazioni?tab=altro">Impostazioni</a>.</p>
    </>
  );
}

// Confronto delle quote di mercato (exchange o bookmaker) con la stima.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { ODD_KEYS, currentOdds, keepPreMatch, oddSource, withCurrentOdds, type OddKey, type OddNow } from "../../data/currentOdds";
import { readQuotes, useSeen } from "../components/useCurrentOdds";
import { similar } from "../../stats/similar";
import { MIN_N } from "../../stats/strategies";
import { mergeSnaps, remoteQuotes, saveQuotes, storeLocalQuotes, type MatchQuotes, type QuoteSnap } from "../../data/personal";
import { played, type Match } from "../../data/types";
import { agreement, evBack, evLay, marketProbs, maxLay, minBack, verdict, type Quote } from "../../stats/market";
import { GAP_NOTE } from "../../stats/insights";
import type { Forecast } from "../../stats/poisson";
import { Card, Seg, fmtOdd, fmtPct, useComm, usePref, useStore } from "../components/common";
import { useMyTrades } from "../components/useMyTrades";
import { commText } from "../../data/commission";
import { hasStoredSession } from "../../data/personal";
import { useLayout } from "../../data/layout";
import { DEFAULT_SETTINGS, currentBalance, marketLabel, type Trade } from "../../data/trades";
import { dayToIso } from "../../data/dates";
import { leagueName, teamName } from "../../data/store";
import { TradeForm, newTrade } from "../pages/Trades";
import { href } from "../router";

type Ex = "exchange" | "book";
/** Le istantanee di prima della 1.38 dicono ancora quale exchange era. */
const EX_NAME: Record<string, string> = { exchange: "Exchange", betfair: "Betfair Exchange", betflag: "Betflag Exchange", book: "Bookmaker (quota fissa)" };
const toEx = (v: string): Ex => (v === "book" ? "book" : "exchange");
const LABELS: Record<string, string> = { mattina: "Mattina", ingresso: "Ingresso", chiusura: "Chiusura", altro: "Altro" };

interface Row { key: string; label: string; p: number | null }
function groups(fc: Forecast): { title: string; rows: Row[] }[] {
  const h = fc.halves;
  return [
    { title: "Esito finale", rows: [{ key: "1", label: "1 · Casa", p: fc.home }, { key: "X", label: "X · Pareggio", p: fc.draw }, { key: "2", label: "2 · Ospite", p: fc.away }] },
    { title: "Under / Over 2,5", rows: [{ key: "o25", label: "Over 2,5", p: fc.o25 }, { key: "u25", label: "Under 2,5", p: 1 - fc.o25 }] },
    { title: "Under / Over 1,5", rows: [{ key: "o15", label: "Over 1,5", p: fc.o15 }, { key: "u15", label: "Under 1,5", p: 1 - fc.o15 }] },
    { title: "Goal / No goal", rows: [{ key: "gg", label: "Goal (GG)", p: fc.btts }, { key: "ng", label: "No goal (NG)", p: 1 - fc.btts }] },
    { title: "1° tempo · Under / Over 0,5", rows: [{ key: "o05h1", label: "Over 0,5 1° tempo", p: fc.ht05 }, { key: "u05h1", label: "Under 0,5 1° tempo", p: 1 - fc.ht05 }] },
    { title: "1° tempo · Under / Over 1,5", rows: [{ key: "o15h1", label: "Over 1,5 1° tempo", p: fc.ht15 }, { key: "u15h1", label: "Under 1,5 1° tempo", p: 1 - fc.ht15 }] },
    { title: "2° tempo · Under / Over 0,5", rows: [{ key: "o05h2", label: "Over 0,5 2° tempo", p: h ? h.h2.goal : null }, { key: "u05h2", label: "Under 0,5 2° tempo", p: h ? 1 - h.h2.goal : null }] },
  ];
}

const num = (s: string) => { const v = Number(s.replace(",", ".")); return v > 1 ? Math.round(v * 100) / 100 : null; };
/** 0.034 → "+3,4", −0.02 → "−2,0" (virgola e meno tipografico) */
const signed = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(1).replace(".", ",")}`;
const ev = (v: number | null) => (v === null ? "—" : `${signed(v * 100)}%`);

export function MarketCompare({ m, fc }: { m: Match; fc: Forecast }) {
  const [exRaw, setEx] = usePref<string>("mkt.ex", "exchange"), ex = toEx(exRaw);
  const [exComm] = useComm(), comm = ex === "book" ? 0 : exComm;
  const [data, setData] = useState<MatchQuotes>(() => readQuotes(m.id));
  const [label, setLabel] = useState("mattina");
  const [msg, setMsg] = useState("");
  const [ver, setVer] = useState(0); // cambia quando le quote vengono caricate dall'esterno
  const q = data.draft ?? {};
  const c = comm / 100;

  useEffect(() => {
    setData(readQuotes(m.id));
    setVer((v) => v + 1);
    remoteQuotes(m.id).then((snaps) => { if (snaps && snaps.length) setData((d) => ({ ...d, snaps: mergeSnaps(d.snaps, snaps) })); });
  }, [m.id]);

  const update = (next: MatchQuotes) => { setData(next); storeLocalQuotes(m.id, next); };
  const stamp = () => ({ draftT: Date.now(), draftEx: ex, draftComm: comm });
  const setQ = (key: string, side: "b" | "l", v: string) => update({ ...keepPreMatch(data, m.ko), ...stamp(), draft: { ...q, [key]: { ...q[key], [side]: num(v) } } });
  const fill = (vals: Record<string, number | null>) => {
    const d = { ...q };
    for (const [k, v] of Object.entries(vals)) if (v) d[k] = { ...d[k], b: v };
    update({ ...keepPreMatch(data, m.ko), ...stamp(), draft: d }); setVer(ver + 1);
  };
  const saveSnap = async () => {
    if (!Object.values(q).some((x) => x?.b || x?.l)) { setMsg("Inserisci almeno una quota."); return; }
    const snap: QuoteSnap = { t: Date.now(), label, ex, comm, q };
    const next = { ...data, snaps: [...data.snaps, snap].slice(-10) };
    setData(next);
    const where = await saveQuotes(m.id, next);
    setMsg(where === "cloud" ? "Quote salvate nel tuo account (anche su altri dispositivi)." : hasStoredSession() ? "Quote salvate solo su questo dispositivo: l’account non risponde, riprova più tardi." : "Quote salvate su questo dispositivo. Accedi in Impostazioni → Account per averle ovunque.");
  };
  const remove = async (i: number) => { const gone = data.snaps[i]?.t, next = { ...data, snaps: data.snaps.filter((_, k) => k !== i) }; setData(next); await saveQuotes(m.id, next, gone); };

  const { load, save } = useMyTrades();
  const [adding, setAdding] = useState<Trade | null>(null);
  const [addPrices, setAddPrices] = useState<{ back?: number | null; lay?: number | null }>({});
  const [tradeMsg, setTradeMsg] = useState("");
  const loginBox = useRef<HTMLDivElement>(null);
  useEffect(() => { if (tradeMsg === "login") loginBox.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [tradeMsg]);
  const startTrade = async (key: string, p: number | null) => {
    if (!hasStoredSession()) { setTradeMsg("login"); return; }
    const b = q[key]?.b ?? null, l = q[key]?.l ?? null;
    const side: "back" | "lay" = !b && l ? "lay" : "back";
    const r = await load(), set = r?.settings ?? DEFAULT_SETTINGS;
    setTradeMsg("");
    setAddPrices({ back: b, lay: ex === "book" ? null : l });
    setAdding(newTrade(set, {
      mid: m.id, mkey: key, mk: marketLabel(key), d: dayToIso(m.d), lg: leagueName(m.lg), m: `${teamName(m.h)} – ${teamName(m.a)}`,
      side, q: (side === "lay" ? l : b) ?? 0, comm,
      st: "Da analisi partita", p: p ? Math.round(p * 1000) / 1000 : undefined, n: p ? `Stima ${Math.round(p * 100)}% · ${EX_NAME[ex]}` : EX_NAME[ex],
    }, r ? currentBalance(r.list, set) : set.cap));
  };
  // vista semplice: sul telefono ogni mercato è una riga, i campi si aprono toccandola (sul computer è già una riga)
  const { full } = useLayout();
  const [open, setOpen] = useState<string[]>([]);
  const isOpenRow = (k: string) => full || open.includes(k) || !!q[k]?.b || !!q[k]?.l;
  const G = groups(fc);
  const diffs: number[] = [];
  const st = useStore();
  // quote di oggi: la più recente tra la tua e quella scaricata (1, X, 2, Over/Under 2,5)
  const seen = useSeen(m);
  const cur = useMemo(() => currentOdds(m, data, seen, true), [m, data, seen]);
  const started = !played(m) && m.ko !== null && Date.now() > m.ko * 60000;
  // partite simili (stesso campionato, favorita e fascia di quota con le quote di oggi): quante volte esce ogni esito
  const simP = useMemo(() => {
    // poche partite nel campionato: si allarga a tutti i campionati
    const mx = withCurrentOdds(m, currentOdds(m, data, seen));
    let r = similar(mx, st.matches, m.lg, 5);
    if (r && r.n < 30) r = similar(mx, st.matches, null, 5);
    const out: Partial<Record<string, { p: number; n: number }>> = {};
    if (r) for (const x of r.rows) if (x.n >= 30) out[x.k] = { p: x.p, n: x.n };
    return out;
  }, [m, data, seen, st.matches]);
  /** Quota usata per i conti: la più recente (tua o scaricata) dove c'è, altrimenti quella scritta. */
  const eff = (key: string, side: "b" | "l"): { v: number | null; c: number; o: OddNow | null } => {
    const typed = q[key]?.[side] ?? null;
    const o = (ODD_KEYS as string[]).includes(key) ? (side === "b" ? cur.back[key as OddKey] : key === "1" || key === "X" || key === "2" ? cur.lay[key] : null) : null;
    if (!o) return { v: typed, c, o: null };
    // una quota tua di questa bozza usa la commissione scelta qui; le altre la loro (media bookmaker: nessuna)
    return { v: o.v, c: o.src === "tua" && o.v === typed ? c : o.comm / 100, o: o.v === typed ? null : o };
  };
  return (
    <Card title="Confronta con il mercato" cid="partita.mercato">
      <div class="mkt-head">
        <Seg<Ex> label="Mercato" value={ex} onChange={setEx} options={[["exchange", "Exchange"], ["book", "Bookmaker"]]} />
        {ex === "exchange" && <a class="muted mkt-comm" href="#/impostazioni?tab=altro" title="Si cambia in Impostazioni">Commissione {commText(comm)}</a>}
        <span class="spacer" />
        {/* solo a partita giocata: prima i campi vuoti usano già le quote scaricate, e copiarle le farebbe passare per scritte adesso */}
        {played(m) && (m.oh || m.oo) && <button type="button" class="btn" onClick={() => fill({ "1": m.oh, X: m.od, "2": m.oa, o25: m.oo, u25: m.ou })}>Usa quote medie bookmaker</button>}
        {played(m) && m.bh && <button type="button" class="btn" onClick={() => fill({ "1": m.bh, X: m.bd, "2": m.ba })}>Usa Betfair (chiusura)</button>}
      </div>
      {started && <p class="note mkt-live">Partita iniziata: qui la stima è quella di prima del via. Le quote di adesso scrivile in <a href={href(["partita", m.id], { tab: "minuti" })}>In diretta</a>.</p>}
      {(m.oh || m.oo) && <p class="muted mkt-src">Qui la stima usa solo le statistiche delle squadre, per confrontarla con le quote. In Sintesi parte dalle quote: è la più precisa.</p>}
      {tradeMsg === "login" && <div class="banner" role="status" ref={loginBox}>Per registrare un trade fai l'accesso in <a href="#/registro"><b>Trade</b></a>.</div>}
      <div class="tw mkt"><table class="t">
        <thead><tr><th class="l">Mercato</th><th>Stima</th><th>Quota equa</th><th>Back</th><th>Lay</th><th>Mercato</th><th>Scarto</th><th class="l">Lettura</th><th title="Value per 1 € a rischio, al netto della commissione">Value back</th><th title="Value per 1 € a rischio, al netto della commissione">Value lay</th><th></th></tr></thead>
        <tbody>
          {G.map((g) => {
            const mp = marketProbs(g.rows.map((r) => ({ b: eff(r.key, "b").v, l: eff(r.key, "l").v }) as Quote));
            return [
              <tr class="grp" key={g.title}><td colSpan={11}>{g.title}{mp.margin !== null ? ` · margine ${(mp.margin * 100).toFixed(1).replace(".", ",")}%` : ""}</td></tr>,
              ...g.rows.map((r, i) => {
                const eb = eff(r.key, "b"), el = eff(r.key, "l"), b = eb.v, l = ex === "book" ? null : el.v, mk = mp.probs[i];
                const sp = simP[r.key] ?? null;
                const vd = r.p !== null && mk !== null ? verdict(r.p, mk) : null;
                if (vd) diffs.push(vd.diff);
                return (
                  <tr key={r.key} class={isOpenRow(r.key) ? "" : "shut"}>
                    <td class="l m-name">{full ? r.label : <button type="button" class="m-open" aria-expanded={isOpenRow(r.key)} onClick={() => setOpen(open.includes(r.key) ? open.filter((k) => k !== r.key) : [...open, r.key])}>{r.label}</button>}</td>
                    <td class="m-v" data-l="stima"><b>{r.p === null ? "—" : fmtPct(r.p * 100)}</b></td>
                    <td class="m-v" data-l="equa">{r.p ? fmtOdd(1 / r.p) : "—"}</td>
                    <td class="m-q" data-l="Back"><input key={`b${ver}`} class="q" inputMode="decimal" aria-label={`Quota back ${r.label}`} defaultValue={q[r.key]?.b ? String(q[r.key]!.b).replace(".", ",") : ""} placeholder={eb.o && !q[r.key]?.b ? fmtOdd(eb.o.v) : "—"} onInput={(e) => setQ(r.key, "b", (e.target as HTMLInputElement).value)} />{eb.o && <Newer o={eb.o} typed={!!q[r.key]?.b} />}</td>
                    <td class="m-q" data-l="Lay"><input key={`l${ver}`} class="q" inputMode="decimal" aria-label={`Quota lay ${r.label}`} defaultValue={q[r.key]?.l ? String(q[r.key]!.l).replace(".", ",") : ""} placeholder={el.o && !q[r.key]?.l ? fmtOdd(el.o.v) : "—"} disabled={ex === "book"} onInput={(e) => setQ(r.key, "l", (e.target as HTMLInputElement).value)} />{el.o && ex !== "book" && <Newer o={el.o} typed={!!q[r.key]?.l} />}</td>
                    <td class={`m-x${mk === null ? " nil" : ""}`} data-l="mercato">{mk === null ? "—" : fmtPct(mk * 100)}</td>
                    <td class={`m-x ${vd ? "" : "nil"}`} data-l="scarto">{vd ? `${signed(vd.diff * 100)} pt` : "—"}</td>
                    <td class="l m-read">{vd ? <Reading v={vd.v} p={r.p!} c={c} /> : r.p !== null ? <span class="muted" title="Quote a cui la stima va in pari, commissione compresa">in pari: back {fmtOdd(minBack(r.p, c))} · lay {fmtOdd(maxLay(r.p, c))}</span> : <span class="muted">dati 1° tempo assenti</span>}</td>
                    <ValueCell label="value back" model={b && r.p !== null ? evBack(r.p, b, eb.c) : null} sim={b && sp ? { v: evBack(sp.p, b, eb.c), n: sp.n } : null} />
                    <ValueCell label="value lay" model={l && r.p !== null ? evLay(r.p, l, el.c) : null} sim={l && sp ? { v: evLay(sp.p, l, el.c), n: sp.n } : null} />
                    <td class="m-add"><button type="button" class="mini-btn add" title="Registra questo trade" onClick={() => startTrade(r.key, r.p)}>＋ Trade</button></td>
                  </tr>
                );
              }),
            ];
          })}
        </tbody>
      </table></div>
      {tradeMsg && tradeMsg !== "login" && <div class="banner" role="status">{tradeMsg} <a href="#/registro"><b>Vai ai tuoi trade →</b></a></div>}
      {adding && <TradeForm key={adding.id} isNew value={adding} prices={addPrices} onCancel={() => setAdding(null)} onSave={async (t) => {
        await save(t); // se fallisce, il modulo resta aperto con l'errore
        setAdding(null); setTradeMsg(`Trade registrato: ${t.mk}, ${t.side} a ${String(t.q).replace(".", ",")}.`);
      }} />}
      <Agreement diffs={diffs} />
      <div class="row" style="margin-top:8px">
        <label class="row" style="gap:6px">Momento
          <select class="input" value={label} onChange={(e) => setLabel((e.target as HTMLSelectElement).value)}>
            {Object.entries(LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <button type="button" class="btn primary" onClick={saveSnap}>Salva queste quote</button>
        <button type="button" class="btn" onClick={() => { update({ ...data, draft: {} }); setVer(ver + 1); }}>Svuota</button>
        {msg && <span class="muted" role="status">{msg}</span>}
      </div>
      {data.snaps.length > 0 && (
        <div style="margin-top:10px">
          <h3>Quote salvate</h3>
          {data.snaps.map((s, i) => (
            <div class="snap" key={s.t}>
              <b>{LABELS[s.label] ?? s.label}</b>
              <span class="muted">{new Date(s.t).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })} · {EX_NAME[s.ex] ?? s.ex}</span>
              <span>{Object.entries(s.q).filter(([, v]) => v?.b || v?.l).map(([k, v]) => `${k} ${v.b ?? "—"}${v.l ? `/${v.l}` : ""}`).join(" · ")}</span>
              <span class="spacer" />
              <button type="button" class="mini-btn" onClick={() => { setEx(toEx(s.ex)); update({ ...data, draft: s.q }); setVer(ver + 1); }}>Ricarica</button>
              <button type="button" class="mini-btn" onClick={() => remove(i)}>Elimina</button>
            </div>
          ))}
        </div>
      )}
      <p class="note">Value: quanto guadagni in media per 1 € rischiato, secondo la stima e (sotto) secondo quante volte l'esito è uscito nelle partite simili. Per i conti vale la quota più recente, la tua o quella scaricata. «In pari»: la quota a cui la stima non vince e non perde, commissione compresa. Il value dice quanto la quota si scosta dalla stima, non quanto guadagni: {GAP_NOTE.charAt(0).toLowerCase() + GAP_NOTE.slice(1)}</p>
    </Card>
  );
}

/** Quota più recente di quella scritta (o al posto del campo vuoto): da dove viene e di che ora è. */
function Newer({ o, typed }: { o: OddNow; typed: boolean }) {
  return <small class="mkt-newer" title="Per i conti vale la quota più recente">{typed ? <>vale {fmtOdd(o.v)} · </> : null}{oddSource(o)}</small>;
}

/** Value secondo la stima e secondo le partite simili; un segno quando sono d'accordo o no. */
function ValueCell({ label, model, sim }: { label: string; model: number | null; sim: { v: number; n: number } | null }) {
  if (model === null) return <td class="m-x nil" data-l={label}>—</td>;
  const vs = [model, ...(sim ? [sim.v] : [])];
  const agree = vs.length > 1 && model > 0 ? (vs.every((x) => x > 0) ? "yes" : "no") : null;
  return (
    <td class={`m-x m-val ${model >= 0 ? "" : "neg"}`} data-l={label}>
      {ev(model)}
      {sim && <small class={`mkt-sim${sim.v >= 0 ? "" : " neg"}`} title={`Con la percentuale uscita in ${sim.n} partite simili${sim.n < MIN_N ? " (poche)" : ""}`}>simili {ev(sim.v)}</small>}
      {agree && <span class={`mkt-agree ${agree}`} title={agree === "yes" ? "Stima e partite simili danno entrambe value" : "La stima dà value, le partite simili no"}>{agree === "yes" ? "tutte e due sì" : "in disaccordo"}</span>}
    </td>
  );
}

function Reading({ v, p, c }: { v: "linea" | "back" | "lay"; p: number; c: number }) {
  if (v === "linea") return <span class="pill linea">In linea con la stima</span>;
  if (v === "back") return <span><span class="pill linea">Più probabile per la stima</span> <span class="muted">in pari a quota {fmtOdd(minBack(p, c))}</span></span>;
  return <span><span class="pill down">Più probabile per il mercato</span> <span class="muted">in pari a quota {fmtOdd(maxLay(p, c))}</span></span>;
}

function Agreement({ diffs }: { diffs: number[] }) {
  const a = agreement(diffs);
  if (!a) return <div class="agree"><span class="muted">Scrivi le quote per confrontarle con la stima.</span></div>;
  const txt = a.level === "alta" ? "Mercato in linea con la stima" : a.level === "media" ? "Mercato in linea solo in parte" : "Mercato lontano dalla stima";
  return (
    <div class="agree">
      <b class={a.level === "alta" ? "pos" : a.level === "bassa" ? "neg" : ""}>{txt}</b>
      <span class="muted">scarto medio {(a.avg * 100).toFixed(1).replace(".", ",")} punti su {diffs.length} esiti</span>
    </div>
  );
}

// Trade: Operazioni (registro), Andamento (totali, calendario, disciplina, obiettivi) e Prova del metodo. Riservato a chi ha fatto l'accesso.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { dateShort, dayToIso, todayDay } from "../../data/dates";
import { readDraft, tradePL, writeDraft } from "../../data/personal";
import { getStore, leagueName, teamName } from "../../data/store";
import {
  DEFAULT_SETTINGS, MARKET_GROUPS, NO_FILTER, NO_STRATEGY, PERIODS, activeFilters, archiveClosing, closingOf, clv, deleteTrade, enrich, filterTrades, isLiveTrade, loadTrades,
  RES_LABEL, currentBalance, fullOutcomes, marketLabel, marketOf, maxDrawdown, risk, saveGoals, saveSettings, saveTrade, strategyOf, suggestedResult, summarize, tradesCsv,
  TradeConflict, type Goals, type Trade, type TradeFilter, type TradeSettings, netError,
} from "../../data/trades";
import { cleanPlan, exitPL, hasPlan, planClosed, planLine, planProblem, planToAnswer } from "../../data/plan";
import { played } from "../../data/types";
import { getComm } from "../../data/commission";
import { brake, todayStatus } from "../../data/control";
import { IcoEdit, IcoTrash } from "../components/icons";
import { TeamBadge } from "../components/badge";
import { Legend, PALETTE, useChartWidth } from "../components/charts";
import { Card, DecimalInput, Pager, Seg, Tabs, fmtOdd, parseDecimal, usePaged, usePref } from "../components/common";
import { BalanceForm } from "../components/BalanceForm";
import { activeTrial, canJoin, fitsRule, saveTrials, trialStake, type Trial } from "../../data/trial";
import { ControlRoom } from "../sections/ControlRoom";
import { TrialFields, TrialLine, TrialRoom } from "../sections/TrialRoom";
import { Login, useOnReturn, useSession } from "../components/session";
import { go, href, useRoute } from "../router";
import { useLayer } from "../history";
import { getTrades, publishTrades } from "../../assistant/prefs";

/** Percentuale con la virgola (0.123 → "12,3%"). */
const pc = (v: number) => `${v < 0 ? "−" : ""}${Math.abs(v * 100).toFixed(1).replace(".", ",")}%`;
export const eur = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2).replace(".", ",")} €`;
const RES = RES_LABEL;

const TABS: [string, string][] = [["", "Operazioni"], ["andamento", "Andamento"], ["prova", "Prova"]];
export function TradesPage() {
  const session = useSession(), route = useRoute();
  // #/personale era l'Area personale: ora porta all'Andamento
  const q = route.q.get("tab"), tab = route.path[0] === "personale" || q === "andamento" ? "andamento" : q === "prova" ? "prova" : "";
  return (
    <>
      <div class="page-head"><h1>Trade</h1></div>
      <Tabs tabs={TABS} active={tab} link={(k) => href(["registro"], { tab: k })} />
      {session === undefined ? <Card><p class="empty">Controllo dell'accesso…</p></Card>
        : session === null ? <Login title="Accedi per vedere i tuoi trade" /> : <Register trend={tab === "andamento"} trial={tab === "prova"} />}
    </>
  );
}

type Curve = "tot" | "strat";
const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b, "it"));

function Register({ trend, trial }: { trend: boolean; trial: boolean }) {
  const [trades, setTrades] = useState<Trade[] | null>(null);
  const [set, setSet] = useState<TradeSettings>(DEFAULT_SETTINGS);
  const [goals, setGoals] = useState<Goals>({});
  const [trials, setTrials] = useState<Trial[]>([]);
  const [err, setErr] = useState("");
  const [edit, setEditTrade] = useState<Trade | null>(null);
  const [opened, setOpened] = useState(0); // ogni apertura è un modulo nuovo: non deve restare il trade di prima
  const setEdit = (t: Trade | null) => { setEditTrade(t); setOpened((n) => n + 1); };
  const [resumed, setResumed] = useState(false);
  const [showSet, setShowSet] = useState(false);
  // filtri ricordati su questo dispositivo (anche dopo la chiusura dell'app)
  const [saved, setSaved] = usePref<Partial<TradeFilter>>("trades.filters", {});
  const [curve, setCurve] = usePref<Curve>("trades.curve", "tot");
  const [fOpen, setFOpen] = useState(false);
  const f: TradeFilter = { ...NO_FILTER, ...saved };
  const setF = (p: Partial<TradeFilter>) => setSaved({ ...f, ...p });
  const store = getStore();

  const read = () => loadTrades().then((r) => { setTrades(r.trades.map(enrich)); setSet(r.settings); setGoals(r.goals); setTrials(r.trials); });
  const reload = () => read().catch((e) => setErr((e as Error).message));
  useEffect(() => { reload(); }, []);
  // Fulvio legge la giornata da qui, senza altre richieste al server
  useEffect(() => { if (trades) publishTrades(trades, set, trials); }, [trades, set, trials]);
  // link da altre pagine (es. il calendario): #/registro?giorno=2026-11-28 oppure ?lg=…&st=…&mk=…
  const route = useRoute(), qs = route.q.toString();
  useEffect(() => {
    const g = route.q.get("giorno"), p: Partial<TradeFilter> = {};
    if (g && /^\d{4}-\d{2}-\d{2}$/.test(g)) Object.assign(p, { per: "custom", from: g, to: g });
    for (const k of ["lg", "st", "mk"] as const) { const v = route.q.get(k); if (v) p[k] = v; }
    if (Object.keys(p).length) setSaved({ ...NO_FILTER, ...p });
  }, [qs]);
  /** Salva o lancia l'errore; se il trade è cambiato altrove ricarica l'elenco. */
  const store1 = async (t: Trade) => {
    try { const v = await saveTrade(t); setTrades((l) => [...(l ?? []).filter((x) => x.id !== v.id), v]); setErr(""); return v; }
    catch (e) { if (e instanceof TradeConflict) reload(); throw e; }
  };
  const persist = (t: Trade) => store1(t).catch((e) => setErr(`Non salvato: ${netError((e as Error).message)}`));
  // esito cambiato con un tocco: per qualche secondo si può tornare indietro
  const [undo, setUndo] = useState<{ now: Trade; before: Trade } | null>(null);
  useEffect(() => { if (!undo) return; const h = setTimeout(() => setUndo(null), 10000); return () => clearTimeout(h); }, [undo]);
  const quick = async (before: Trade, p: Partial<Trade>) => { const now = await persist({ ...before, kept: null, ...p }); if (now) setUndo({ now, before }); };
  const goBack = () => { if (!undo) return; const { now, before } = undo; setUndo(null); persist({ ...now, res: before.res, cl: before.cl ?? null, exitpl: before.exitpl ?? null, kept: before.kept ?? null }); };
  // tornando sull'app si rileggono i trade registrati da un altro dispositivo (non mentre si scrive)
  useOnReturn(() => { if (!edit) read().catch(() => {}); });
  const remove = async (t: Trade) => {
    if (!confirm(`Eliminare il trade ${t.m} · ${t.mk}?${t.tr ? " Fa parte della prova: sparisce anche da lì." : ""}`)) return;
    try { await deleteTrade(t.id); setTrades((l) => (l ?? []).filter((x) => x.id !== t.id)); } catch (e) { setErr((e as Error).message); }
  };

  const all = useMemo(() => [...(trades ?? [])].sort((a, b) => b.d.localeCompare(a.d) || b.id - a.id), [trades]);
  const today = dayToIso(todayDay());
  const base = filterTrades(all, f, today, false); // tutti i filtri tranne aperti/chiusi
  const shown = filterTrades(base, f, today);
  const isNew = !!edit && !all.some((t) => t.id === edit.id);
  const counts = { all: base.length, open: base.filter((t) => tradePL(t) === null).length, closed: base.filter((t) => tradePL(t) !== null).length };
  // totali: i simulati restano a parte, salvo quando si guardano solo quelli
  const tot = f.tipo === "sim" ? base : base.filter((t) => !t.sim);
  const sum = summarize(tot), sim = summarize(base.filter((t) => t.sim));
  const dd = maxDrawdown(tot);
  const nf = activeFilters(f);
  const toAnswer = all.filter(planToAnswer);
  const toClose = all.filter((t) => tradePL(t) === null && suggestedResult(t));
  const opts = { lg: uniq(all.map((t) => t.lg)), st: uniq(all.map(strategyOf)), mk: uniq(all.map(marketOf)) };
  const [size, setSize] = usePref<number>("trades.pageSize", typeof innerWidth === "number" && innerWidth <= 700 ? 5 : 20);
  const pg = usePaged(shown, size, JSON.stringify(f));
  const jump = (id: string) => setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  const openFilters = () => { setFOpen(!fOpen); if (!fOpen) jump("trade-filters"); };
  // da una riga delle tabelle ai suoi trade, nell'altra scheda
  const pick = (p: Partial<TradeFilter>) => { setF({ stato: "all", ...p }); go(["registro"]); jump("trade-list"); };
  const iso = (d: string) => d.split("-").reverse().join("/");
  const chips: [string, string, Partial<TradeFilter>][] = [];
  if (f.per !== "all") chips.push(["per", f.per === "custom" ? (f.from && f.from === f.to ? `Giorno ${iso(f.from)}` : `${f.from ? `Dal ${iso(f.from)}` : ""}${f.to ? ` al ${iso(f.to)}` : ""}` || "Date a scelta") : PERIODS.find(([v]) => v === f.per)![1], { per: "all", from: "", to: "" }]);
  if (f.res) chips.push(["res", `Esito: ${RES[f.res] ?? f.res}`, { res: "" }]);
  if (f.tipo) chips.push(["tipo", f.tipo === "sim" ? "Solo simulati" : "Solo reali", { tipo: "" }]);
  if (f.side) chips.push(["side", f.side === "lay" ? "Solo lay" : "Solo back", { side: "" }]);
  if (f.lg) chips.push(["lg", `Campionato: ${f.lg}`, { lg: "" }]);
  if (f.st) chips.push(["st", `Strategia: ${f.st}`, { st: "" }]);
  if (f.mk) chips.push(["mk", `Mercato: ${f.mk}`, { mk: "" }]);
  if (f.q) chips.push(["q", `Cerca: “${f.q}”`, { q: "" }]);
  const download = () => {
    const blob = new Blob(["\ufeff" + tradesCsv(shown)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `registro_trade_${today}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const sel = (label: string, key: "res" | "tipo" | "side" | "lg" | "st" | "mk", first: string, values: [string, string][]) => (
    <label>{label}
      <select class={`input${f[key] ? " on" : ""}`} value={f[key]} onChange={(e) => setF({ [key]: (e.target as HTMLSelectElement).value })}>
        <option value="">{first}</option>
        {values.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        {f[key] && !values.some(([v]) => v === f[key]) && <option value={f[key]}>{f[key]}</option>}
      </select>
    </label>
  );

  if (trades === null) return <Card><p class="empty">{err || "Caricamento del registro…"}</p></Card>;
  const real = all.filter((t) => !t.sim), td = todayStatus(real, set, today);
  const capNow = currentBalance(all, set);
  const QUICK: [TradeFilter["per"], string][] = [["all", "Tutto"], ["today", "Oggi"], ["yday", "Ieri"], ["7", "7 giorni"], ["30", "30 giorni"], ["month", "Mese"], ["year", "Anno"], ["custom", "Date…"]];
  const more = nf - (f.per !== "all" ? 1 : 0); // filtri attivi oltre al periodo
  const filters = (
    <Card id="trade-filters" title={trend ? "Periodo" : "Filtri"} right={nf > 0 ? <button class="btn" type="button" onClick={() => setSaved({ stato: f.stato })}>Azzera ({nf})</button> : undefined}>
        <div class="period-chips" role="group" aria-label="Periodo">
          {QUICK.map(([v, l]) => <button key={v} type="button" class={`chip${f.per === v ? " on" : ""}`} aria-pressed={f.per === v} onClick={() => setF({ per: v })}>{l}</button>)}
        </div>
        {f.per === "custom" && <div class="filters" style="margin-top:10px">
          <label>Dal<input class="input" type="date" value={f.from} onInput={(e) => setF({ from: (e.target as HTMLInputElement).value })} /></label>
          <label>Al<input class="input" type="date" value={f.to} onInput={(e) => setF({ to: (e.target as HTMLInputElement).value })} /></label>
        </div>}
        {(fOpen || !trend) && <div class="filters" style="margin-top:10px">
          {sel("Campionato", "lg", "Tutti i campionati", opts.lg.map((x) => [x, x]))}
          {sel("Strategia", "st", "Tutte le strategie", opts.st.map((x) => [x, x]))}
          {sel("Mercato", "mk", "Tutti i mercati", opts.mk.map((x) => [x, x]))}
          {sel("Esito", "res", "Tutti", Object.entries(RES).filter(([k]) => k !== "open"))}
          {sel("Lato", "side", "Back e lay", [["back", "Solo back"], ["lay", "Solo lay"]])}
          {sel("Tipo", "tipo", "Reali e simulati", [["real", "Solo reali"], ["sim", "Solo simulati"]])}
          <label>Cerca<input class={`input${f.q ? " on" : ""}`} type="search" placeholder="Squadra, nota…" value={f.q} onInput={(e) => setF({ q: (e.target as HTMLInputElement).value })} /></label>
        </div>}
        {trend && <div class="row" style="margin-top:8px">
          <button type="button" class="link-btn" aria-expanded={fOpen} onClick={() => setFOpen(!fOpen)}>{fOpen ? "Meno filtri ▴" : `Campionato, strategia, mercato e altri ▾${more > 0 ? ` (${more} attivi)` : ""}`}</button>
        </div>}
      </Card>
  );
  if (trial) return (
    <>
      {err && <div class="banner err">{err}</div>}
      <TrialRoom list={all} trials={trials} set={set} today={today} onChange={async (f) => setTrials(await saveTrials(f))}
        onTrade={(x) => { setResumed(false); setEdit(newTrade(set, { tr: x.id, side: x.rule.side, mkey: x.rule.mkey, mk: x.rule.mkey ? marketLabel(x.rule.mkey) : "", s: trialStake(x.risk, x.rule.side, 0) ?? 0 })); go(["registro"]); }} />
    </>
  );
  if (trend) return (
    <>
      {err && <div class="banner err">{err}</div>}
      {filters}
      <div class="tiles kpis-reg">
        <div class="tile"><b class={sum.pl >= 0 ? "pos" : "neg"}>{eur(sum.pl)}</b><span>profitto netto{nf ? " (con i filtri)" : ""}{f.tipo === "sim" ? " · simulati" : ""}</span></div>
        <div class="tile"><b>{sum.risk ? pc(sum.pl / sum.risk) : "—"}</b><span>rendimento sul rischio</span></div>
        <div class="tile"><b>{sum.closed ? `${Math.round((sum.won / sum.closed) * 100)}%` : "—"}</b><span>trade vinti ({sum.won} su {sum.closed})</span></div>
        <div class="tile"><b class={sum.clvAvg === null ? "" : sum.clvAvg >= 0 ? "pos" : "neg"}>{sum.clvAvg === null ? "—" : `${sum.clvAvg >= 0 ? "+" : ""}${pc(sum.clvAvg)}`}</b><span>CLV medio ({sum.clvN} trade di prima del via)</span></div>
        <div class="tile"><b class={dd > 0 ? "neg" : ""}>{dd > 0 ? eur(-dd) : "—"}</b><span>calo massimo dal punto più alto</span></div>
      </div>
      {f.tipo === "" && sim.n > 0 && <p class="muted" style="margin-top:-6px">Simulati (esclusi dai totali): {sim.n} trade, {eur(sim.pl)}.</p>}

      <Card title="Profitto cumulato" right={<Seg<Curve> label="Curva" value={curve} onChange={setCurve} options={[["tot", "Totale"], ["strat", "Per strategia"]]} />}>
        <PLChart list={tot} mode={curve} />
      </Card>
      {tot.length > 0 && <details class="more-sec">
        <summary>Per strategia, mercato, campionato</summary>
        <p class="section-hint">Tocca una riga per vedere solo quei trade.</p>
        <Breakdown list={tot} f={f} onPick={pick} />
      </details>}
      {real.length
        ? <ControlRoom list={real} set={set} goals={goals} onSettings={async (v) => { await saveSettings(v); setSet(v); }} onGoals={async (g) => { await saveGoals(g); setGoals(g); }} />
        : <Card><p class="empty">Calendario e disciplina compaiono con i primi trade.</p></Card>}
    </>
  );
  return (
    <>
      {err && <div class="banner err">{err}</div>}
      <div class="reg-actions">
        <button class="btn primary" type="button" onClick={() => { const d = readDraft(today); setResumed(!!d); setEdit(d ? { ...d, id: Date.now() } : newTrade(set, {}, capNow)); }}>＋ Nuovo trade</button>
        <button class="btn" type="button" aria-expanded={showSet} onClick={() => setShowSet(!showSet)}>Saldo e limiti</button>
      </div>
      <div class={`today-strip ${td.light}`} role="status">
        <i class="light-dot" aria-hidden="true" />
        <b>Oggi {eur(td.pl)}</b>
        <span>{td.n} trade{td.open ? ` · ${td.open} ${td.open === 1 ? "aperto" : "aperti"}` : ""}</span>
        <span class="ts-limit">{td.light === "stop" ? "Limite di perdita raggiunto: fermati per oggi" : `Al limite di oggi mancano ${td.left.toFixed(2).replace(".", ",")} € (limite ${set.dl}%)`}</span>
        <span class="spacer" />
        <button type="button" class="link-btn" title="Cambia il saldo di partenza" onClick={() => setShowSet(true)}>Saldo {capNow.toFixed(2).replace(".", ",")} € · stake {((capNow * set.pct) / 100).toFixed(2).replace(".", ",")} € <IcoEdit size={15} /></button>
      </div>
      <TrialLine trials={trials} list={all} />
      {td.lastLoss && td.light !== "stop" && <p class="pause"><b>Ultimo trade di oggi in perdita.</b> Pausa di 30 minuti. Poi: partendo da zero, faresti questo trade con questo stake?</p>}
      {td.afterLossToday > 0 && <p class="muted">Oggi {td.afterLossToday === 1 ? "un trade è stato aperto" : `${td.afterLossToday} trade sono stati aperti`} subito dopo una perdita.</p>}
      {showSet && <BalanceForm value={set} onCancel={() => setShowSet(false)} onSave={async (v) => { await saveSettings(v); setSet(v); setShowSet(false); }} />}
      {edit && <TradeForm key={opened} value={edit} isNew={isNew} resumed={isNew && resumed} strategies={opts.st.filter((x) => x !== NO_STRATEGY)}
        onDraft={isNew ? (t) => writeDraft(today, t) : undefined} onBack={() => setEdit(null)}
        onCancel={() => { if (isNew) writeDraft(today, null); setEdit(null); }}
        onSave={async (t) => { await store1(t); if (isNew) writeDraft(today, null); setEdit(null); }} />}

      {toClose.length > 0 && (
        <Card title={`Da chiudere: ${toClose.length} partite finite`}>
          {toClose.map((t) => {
            const r = suggestedResult(t)!, m = store.byId.get(t.mid!)!;
            return (
              <div class="snap" key={t.id}>
                <b>{t.m}</b><span class="muted">{marketLabel(t.mkey, t.mk)} · {t.side} {fmtOdd(t.q)} · finale {m.fh}–{m.fa}{m.hh !== null ? ` (1T ${m.hh}–${m.ha})` : ""}</span>
                <span class="spacer" />
                <button type="button" class={`btn ${r === "won" ? "primary" : ""}`} onClick={() => quick(t, { res: r, cl: t.cl ?? archiveClosing(t) })}>Chiudi come {r === "won" ? "vinto" : "perso"} ({eur(tradePL({ ...t, res: r })!)})</button>
                <button type="button" class="btn" onClick={() => setEdit({ ...t, res: "exit", exitpl: null, cl: t.cl ?? archiveClosing(t) })}>Parziale…</button>
              </div>
            );
          })}
          <p class="note">L'esito arriva dal risultato finale. Sei uscito prima (cash out)? Tocca «Parziale…» e scrivi quanto hai incassato.</p>
        </Card>
      )}

      {toAnswer.length > 0 && (
        <Card title="Hai seguito il piano?">
          {toAnswer.slice(0, 5).map((t) => (
            <div class="snap ask" key={t.id}>
              <b>{t.m}</b><span class="muted">{[marketLabel(t.mkey, t.mk), planLine(t.plan!)].filter(Boolean).join(" · ")} · chiuso a <span class="nowrap">{eur(tradePL(t)!)}</span></span>
              <span class="spacer" />
              <button type="button" class="btn" onClick={() => persist({ ...t, kept: 1 })}>Sì, seguito</button>
              <button type="button" class="btn" onClick={() => persist({ ...t, kept: 0 })}>No</button>
            </div>
          ))}
          <p class="note">Conta quello che hai fatto, non com'è finita: uno stop rispettato è un «sì» anche se hai perso.{toAnswer.length > 5 ? ` Ne restano altri ${toAnswer.length - 5}.` : ""}</p>
        </Card>
      )}

      {fOpen && filters}
      <Card id="trade-list" flush title={`Operazioni (${shown.length})`} right={<Seg<TradeFilter["stato"]> label="Stato" value={f.stato} onChange={(v) => setF({ stato: v })}
        options={[["open", `Aperti ${counts.open}`], ["closed", `Chiusi ${counts.closed}`], ["all", `Tutti ${counts.all}`]]} />}>
        <div class="fchips">
          {chips.map(([k, label, clear]) => <button key={k} type="button" class="chip on" onClick={() => setF(clear)} aria-label={`Togli il filtro ${label}`}>{label} <span aria-hidden="true">×</span></button>)}
          {chips.length > 1 && <button type="button" class="chip" onClick={() => setSaved({ stato: f.stato })}>Azzera</button>}
          <button type="button" class="chip add" aria-expanded={fOpen} onClick={openFilters}>{fOpen ? "Chiudi i filtri" : "＋ Filtri"}</button>
        </div>
        {shown.length ? <><div class="tw"><table class="t trades">
          <thead><tr><th class="l">Data</th><th class="l">Partita</th><th class="l">Mercato</th><th class="l">Lato</th><th>Quota</th><th>Stake</th><th>Chiusura</th><th>CLV</th><th class="l">Esito</th><th>P/L</th><th></th></tr></thead>
          <tbody>{pg.slice.map((t) => {
            const p = tradePL(t), c = clv(t), m = t.mid ? store.byId.get(t.mid) : undefined;
            return (
              <tr key={t.id} class={`${t.sim ? "sim" : ""} ${p === null ? "open" : p >= 0 ? "won" : "lost"}`}>
                <td class="l d-only">{t.d.split("-").reverse().join("/")}</td>
                <td class="l c-match">{m ? <a class="team-link" href={href(["partita", m.id])}><TeamBadge id={m.h} size={16} /><TeamBadge id={m.a} size={16} /><span>{teamName(m.h)} – {teamName(m.a)}</span></a> : t.m}
                  <div class="muted" style="font-size:12px"><span class="m-only-i">{t.d.split("-").reverse().join("/")} · </span>{m ? leagueName(m.lg) : t.lg}{t.sim ? " · simulato" : ""}{t.tr ? " · prova" : ""}{t.st ? ` · ${t.st}` : ""}{t.n ? ` · ${t.n}` : ""}</div>
                  {hasPlan(t) && <div class="t-plan">{p === null ? planLine(t.plan!) : t.kept === 1 ? "piano seguito" : t.kept === 0 ? "piano non seguito" : planLine(t.plan!)}</div>}
                  <div class="m-only m-meta">{marketLabel(t.mkey, t.mk)} · <span class={`pill ${t.side === "lay" ? "lay" : "back"}`}>{t.side}</span> {fmtOdd(t.q)} · {Number(t.s).toFixed(2).replace(".", ",")} €{c !== null ? ` · CLV ${c >= 0 ? "+" : ""}${pc(c)}` : ""}</div></td>
                <td class="l d-only">{marketLabel(t.mkey, t.mk)}</td>
                <td class="l d-only"><span class={`pill ${t.side === "lay" ? "lay" : "back"}`}>{t.side}</span></td>
                <td class="d-only">{fmtOdd(t.q)}</td><td class="d-only">{Number(t.s).toFixed(2).replace(".", ",")}</td><td class="d-only">{fmtOdd(closingOf(t))}</td>
                <td class={`d-only ${c === null ? "" : c >= 0 ? "pos" : "neg"}`}>{c === null ? "—" : `${c >= 0 ? "+" : ""}${pc(c)}`}</td>
                <td class="l c-res">
                  <select class="input slim" value={t.res} aria-label="Esito" onChange={(e) => {
                    const v = (e.target as HTMLSelectElement).value;
                    if (v === "exit") { (e.target as HTMLSelectElement).value = t.res; setEdit({ ...t, res: "exit", exitpl: t.res === "exit" ? t.exitpl : null }); }
                    else quick(t, { res: v });
                  }}>
                    {Object.entries(RES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </td>
                <td class={`c-pl ${p === null ? "muted" : p >= 0 ? "pos" : "neg"}`}>{p === null && t.res === "exit"
                  ? <button type="button" class="mini-btn" onClick={() => setEdit(t)}>scrivi importo</button>
                  : <b>{p === null ? "aperto" : eur(p)}</b>}</td>
                <td class="nowrap c-act"><button class="mini-btn" type="button" onClick={() => setEdit(t)} aria-label="Modifica"><IcoEdit size={16} /></button> <button class="mini-btn" type="button" onClick={() => remove(t)} aria-label="Elimina"><IcoTrash size={16} /></button></td>
              </tr>
            );
          })}</tbody>
        </table></div>
        <Pager page={pg.page} pages={pg.pages} total={shown.length} size={size} onPage={(p) => { pg.setPage(p); jump("trade-list"); }} onSize={setSize} label="trade" /></>
        : <p class="empty">{!all.length ? "Nessun trade: aggiungine uno con “Nuovo trade” o dall'analisi di una partita."
          : f.stato === "open" && counts.closed ? "Nessun trade aperto con questi filtri: guarda “Chiusi” o “Tutti”." : "Nessun trade con questi filtri."}</p>}
      </Card>
      {shown.length > 0 && <p class="csv-row"><button class="link-btn" type="button" onClick={download} title="Scarica le operazioni visibili (con i filtri attivi)">Esporta CSV ({shown.length})</button></p>}
      {undo && <div class="hide-toast" role="status"><span><b>{undo.now.m}</b>: {(RES[undo.now.res] ?? undo.now.res).toLowerCase()}{tradePL(undo.now) !== null ? ` (${eur(tradePL(undo.now)!)})` : ""}</span><button type="button" class="btn" onClick={goBack}>Annulla</button></div>}
    </>
  );
}

/** Nuovo trade con lo stake consigliato (% del saldo attuale, o di quello di partenza se non è noto). */
export function newTrade(set: TradeSettings, base: Partial<Trade> = {}, balance = set.cap): Trade {
  return { id: Date.now(), d: dayToIso(todayDay()), lg: "", m: "", mk: "", side: "back", q: 0, s: Math.round(balance * set.pct) / 100, comm: getComm(), res: "open", exitpl: null, cl: null, ...base };
}

/** Modulo nuovo trade / modifica. Si può collegare una partita dell'archivio. */
/** prices: quote back e lay scritte nel confronto con il mercato (se il trade nasce da lì): cambiando lato si usa quella giusta. */
/** onBack: il tasto Indietro chiude il modulo; onDraft: quello che si scrive, per ritrovarlo se il modulo si chiude prima di salvare. */
/** quick: dalla diretta mercato e partita si sanno già, in vista restano quota, stake, piano e prova. */
export function TradeForm({ value, onSave, onCancel, isNew, strategies = [], prices, quick, resumed, onDraft, onBack }: {
  value: Trade; onSave: (t: Trade) => void | Promise<void>; onCancel: () => void; isNew?: boolean; strategies?: string[];
  prices?: { back?: number | null; lay?: number | null }; quick?: boolean;
  resumed?: boolean; onDraft?: (t: Trade) => void; onBack?: () => void;
}) {
  const [t, setT] = useState<Trade>(() => (isLiveTrade(value) ? value : { ...value, cl: closingOf(value) }));
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  // un trade nuovo, vero e aperto, dopo una perdita: prima si risponde a una domanda
  const fresh = isNew ?? !value.m, [thought, setThought] = useState(false), snap = getTrades();
  const stop = fresh && !t.sim && t.res === "open" && snap ? brake(snap.list, snap.settings, dayToIso(todayDay()), Date.now(), t) : null;
  const needs = !!stop && (stop.k !== "loss" || !!stop.up), held = needs && !thought;
  // prova del metodo: un trade entra (o resta fuori) prima che si sappia il risultato
  const room = !snap ? null : value.tr ? snap.trials.find((x) => x.id === value.tr) ?? null : activeTrial(snap.trials, snap.list), [pick, setPick] = useState<boolean | null>(null);
  const locked = !fresh && value.res !== "open", joins = !!room && !t.sim && (locked ? !!value.tr : pick ?? (!!value.tr || (fresh && fitsRule(room, t)))) && canJoin(room, snap!.list, t);
  const trialBox = room && !t.sim && <TrialFields room={room} t={t} on={joins} locked={locked} list={snap!.list} upd={(p) => upd(p)} onPick={setPick} />;
  const store = getStore();
  const m = t.mid ? store.byId.get(t.mid) : undefined;
  const upd = (p: Partial<Trade>) => { const n = { ...t, ...p }; setT(n); onDraft?.(n); };
  useLayer(true, onBack ?? onCancel);
  const hits = useMemo(() => {
    const n = search.trim().toLowerCase();
    if (n.length < 3) return [];
    const from = todayDay() - 21, to = todayDay() + 21;
    return store.matches.filter((x) => x.d >= from && x.d <= to && `${teamName(x.h)} ${teamName(x.a)}`.toLowerCase().includes(n)).slice(0, 8);
  }, [search]);
  const link = (id: number) => {
    const x = store.byId.get(id)!;
    upd({ mid: x.id, p: undefined, d: dayToIso(x.d), lg: leagueName(x.lg), m: `${teamName(x.h)} – ${teamName(x.a)}` });
    setSearch("");
  };
  const pl = tradePL(t);
  const match = <>
        <label class="span2">Partita
          {m ? <div class="row"><span class="team-link"><TeamBadge id={m.h} /><TeamBadge id={m.a} /><b>{teamName(m.h)} – {teamName(m.a)}</b></span><span class="muted">{dateShort(m.d)} · {leagueName(m.lg)}{played(m) ? ` · ${m.fh}–${m.fa}` : ""}</span><button type="button" class="mini-btn" onClick={() => upd({ mid: undefined })}>cambia</button></div>
            : <div class="search" style="max-width:none">
              <input class="input" placeholder="Cerca la partita (es. Inter) oppure scrivi il nome qui sotto" value={search} onInput={(e) => setSearch((e.target as HTMLInputElement).value)} />
              {hits.length > 0 && <ul>{hits.map((x) => <li key={x.id}><a href="#" onClick={(e) => { e.preventDefault(); link(x.id); }}><span>{teamName(x.h)} – {teamName(x.a)}</span><span class="muted">{dateShort(x.d)} · {leagueName(x.lg)}</span></a></li>)}</ul>}
              <input class="input" style="margin-top:6px" placeholder="Partita (testo libero)" value={t.m} onInput={(e) => upd({ m: (e.target as HTMLInputElement).value })} />
            </div>}
        </label>
        <label>Data<input class="input" type="date" value={t.d} onInput={(e) => upd({ d: (e.target as HTMLInputElement).value })} /></label>
        <label>Campionato<input class="input" value={t.lg} onInput={(e) => upd({ lg: (e.target as HTMLInputElement).value })} /></label>
        <label>Mercato
          <select class="input" value={t.mkey ?? ""} onChange={(e) => { const k = (e.target as HTMLSelectElement).value; upd({ mkey: k || undefined, p: undefined, mk: k ? marketLabel(k) : t.mk }); }}>
            <option value="">Altro (scrivi sotto)</option>{MARKET_GROUPS.map((g) => <optgroup key={g.k} label={g.label}>{g.keys.map((k) => <option key={k} value={k}>{marketLabel(k)}</option>)}</optgroup>)}
          </select>
          {!t.mkey && <input class="input" style="margin-top:6px" placeholder="Descrizione mercato" value={t.mk} onInput={(e) => upd({ mk: (e.target as HTMLInputElement).value })} />}
        </label>
        <label>Lato<Seg<"back" | "lay"> label="Lato" value={t.side} onChange={(v) => { const p = prices?.[v]; upd(p && p > 1 ? { side: v, q: p } : { side: v }); }} options={[["back", "Back (punta)"], ["lay", "Lay (banca)"]]} /></label>
  </>, money = <>
        <label>Quota{prices && !(prices[t.side] && prices[t.side]! > 1) && <small class="muted"> · quota {t.side} non scritta nel confronto: inserisci quella a cui {t.side === "lay" ? "banchi" : "punti"}</small>}<DecimalInput class="input" placeholder="es. 2,50" value={t.q || null} onValue={(n) => upd({ q: n ?? 0 })} /></label>
        <label>Stake (€){t.side === "lay" && <small class="muted"> · rischio {(risk(t) || 0).toFixed(2).replace(".", ",")} €</small>}<DecimalInput class="input" placeholder="es. 10" money value={t.s} onValue={(n) => upd({ s: n ?? 0 })} /></label>
  </>, comm = (
        <label>Commissione %<DecimalInput class="input" value={t.comm} onValue={(n) => upd({ comm: Math.max(0, Math.min(100, n ?? 0)) })} /></label>
  ), plan = (
    t.res === "open" && <PlanFields t={t} upd={upd} />
  ), rest = <>
        <label>Esito<select class="input" value={t.res} onChange={(e) => upd({ res: (e.target as HTMLSelectElement).value })}>{Object.entries(RES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        {t.res === "exit" && <Partial t={t} onChange={(v) => upd({ exitpl: v })} />}
        {t.res !== "open" && (hasPlan(value) || hasPlan(t)) && <PlanFields t={t} upd={upd} />}
        {!isLiveTrade(t) && <label>Quota di chiusura<DecimalInput class="input" placeholder="per il CLV" value={t.cl} onValue={(n) => upd({ cl: n || null })} /></label>}
        <label>Strategia<input class="input" list="ta-strategies" placeholder="es. Over 1° tempo" value={t.st ?? ""} onInput={(e) => upd({ st: (e.target as HTMLInputElement).value })} />
          <datalist id="ta-strategies">{strategies.map((x) => <option key={x} value={x} />)}</datalist></label>
        <label>Note<input class="input" value={t.n ?? ""} onInput={(e) => upd({ n: (e.target as HTMLInputElement).value })} /></label>
  </>, sim = (
        <label class="check"><input type="checkbox" checked={!!t.sim} onChange={(e) => upd({ sim: (e.target as HTMLInputElement).checked ? 1 : 0 })} /> Trade simulato (escluso dai totali)</label>
  );
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, []);
  return (
    <div ref={box} class="form-anchor">
    <Card title={fresh ? "Nuovo trade" : value.res === "exit" && tradePL(value) === null ? `Chiusura parziale · ${value.m}` : "Modifica trade"}>
      {resumed && <p class="muted">Riprendi da dove avevi lasciato. «Annulla» cancella tutto.</p>}
      {quick
        ? <>
            <p class="tf-what"><b>{t.side === "lay" ? "Lay" : "Back"} {marketLabel(t.mkey, t.mk)}</b> <span class="muted">{t.m}</span></p>
            <div class="form-grid tf-quick">{money}{plan}{trialBox}{sim}</div>
            <details class="tf-more"><summary>Altri campi</summary><div class="form-grid">{match}{comm}{rest}</div></details>
          </>
        : <div class="form-grid">{match}{money}{comm}{plan}{rest}{trialBox}{sim}</div>}
      {stop && <div class={`brake ${stop.k}`} role="alert">
        <b>{stop.k === "limit" ? "Fermati per oggi" : stop.k === "pause" ? "Pausa" : "Un attimo"}</b>
        <p>{stop.text}{stop.up ? ` ${stop.up}` : ""}</p>
        {!needs ? <p>Partendo da zero, faresti questo trade con questo stake?</p> : <label class="check"><input type="checkbox" checked={thought} onChange={(e) => setThought((e.target as HTMLInputElement).checked)} /> Partendo da zero farei questo trade con questo stake (o l'ho già fatto e lo sto solo registrando)</label>}
      </div>}
      <div class="row" style="margin-top:12px">
        <button class="btn primary" type="button" disabled={busy || held || !t.m || !/^\d{4}-\d{2}-\d{2}$/.test(t.d) || !(t.q > 1) || !(t.s > 0)} onClick={async () => {
          setBusy(true); setErr("");
          try { const plan = cleanPlan(t.plan), v = { ...t, plan, mk: t.mk || marketLabel(t.mkey), tr: joins ? room!.id : room || t.sim ? undefined : t.tr, late: !joins ? undefined : fresh && t.res !== "open" ? 1 as const : value.late }; await onSave({ ...v, kept: planClosed(v) ? v.kept : null }); } catch (e) { setErr(netError((e as Error).message)); } finally { setBusy(false); }
        }}>Salva</button>
        <button class="btn" type="button" onClick={onCancel}>Annulla</button>
        {pl !== null && <span class={pl >= 0 ? "pos" : "neg"}>Risultato: {eur(pl)}</span>}
        {!busy && (!t.m || !t.d || !(t.q > 1) || !(t.s > 0)) && <span class="muted">Per salvare servono: {[!t.m && "partita", !t.d && "data", !(t.q > 1) && "quota sopra 1", !(t.s > 0) && "stake"].filter(Boolean).join(", ")}.</span>}
      </div>
      {err && <p class="form-err" role="alert">Non salvato: {err} I dati scritti sono ancora qui.</p>}
    </Card>
    </div>
  );
}

/** Piano di uscita: due quote e un minuto, con gli euro accanto. A trade chiuso chiede se è stato seguito. */
function PlanFields({ t, upd }: { t: Trade; upd: (p: Partial<Trade>) => void }) {
  const p = t.plan ?? {}, set = (x: typeof p) => upd({ plan: { ...p, ...x } });
  const bad = planProblem(t), up = exitPL(t, p.t), down = exitPL(t, p.s);
  return (
    <div class="partial plan">
      <span class="lbl">Piano di uscita{t.res === "open" ? " · scrivilo prima di entrare" : ""}</span>
      <div class="plan-in">
        <label>Obiettivo, quota<DecimalInput class="input" placeholder={t.side === "lay" ? "più alta" : "più bassa"} value={p.t} onValue={(n) => set({ t: n })} /></label>
        <label>Stop, quota<DecimalInput class="input" placeholder={t.side === "lay" ? "più bassa" : "più alta"} value={p.s} onValue={(n) => set({ s: n })} /></label>
        <label>Minuto massimo<DecimalInput class="input" placeholder="es. 70" value={p.m} onValue={(n) => set({ m: n === null ? null : Math.max(0, Math.min(120, Math.round(n))) })} /></label>
      </div>
      {bad ? <small class="neg" role="alert">{bad}</small>
        : up !== null || down !== null ? <small>{up !== null && <>All'obiettivo circa <b class="pos">{eur(up)}</b>. </>}{down !== null && <>Allo stop circa <b class="neg">{eur(down)}</b>, invece di {eur(fullOutcomes(t).loss)} se perde del tutto.</>}</small>
        : <small class="muted">Le quote a cui chiudi tutto, in guadagno o in perdita. Minuto 0 = esci prima del via.</small>}
      {planClosed(t) && <div class="plan-q"><span class="lbl">Hai seguito il piano?</span><Seg<"1" | "0" | ""> label="Hai seguito il piano?" value={t.kept === 1 ? "1" : t.kept === 0 ? "0" : ""} onChange={(v) => upd({ kept: v === "1" ? 1 : 0 })} options={[["1", "Sì"], ["0", "No"]]} /></div>}
    </div>
  );
}

/** Chiusura parziale (cash out): vincita o perdita e importo netto in euro. */
function Partial({ t, onChange }: { t: Trade; onChange: (v: number | null) => void }) {
  const cur = t.exitpl === null || t.exitpl === undefined || String(t.exitpl) === "" ? null : Number(t.exitpl);
  const [sign, setSign] = useState<1 | -1>(cur !== null && cur < 0 ? -1 : 1);
  const [txt, setTxt] = useState(cur === null ? "" : String(Math.abs(cur)).replace(".", ","));
  const full = fullOutcomes(t);
  const apply = (sg: 1 | -1, s: string) => {
    const n = parseDecimal(s.replace(/[^0-9.,]/g, ""), true); // "3,20 €" e "€ 3,20" valgono 3,20
    onChange(n === null ? null : Math.round(sg * n * 100) / 100);
  };
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <div class="partial span2">
      <span class="lbl">Chiusura parziale</span>
      <div class="row">
        <Seg<"1" | "-1"> label="Vincita o perdita" value={sign === 1 ? "1" : "-1"} onChange={(v) => { const sg = v === "1" ? 1 : -1; setSign(sg); apply(sg, txt); }}
          options={[["1", "Vincita"], ["-1", "Perdita"]]} />
        <label class="amount"><span class="sr">Importo netto in euro</span>
          <input ref={ref} class="input" inputMode="decimal" placeholder="importo, es. 3,20" value={txt}
            onInput={(e) => { 
              // il segno scritto a mano vale quanto il pulsante: "-3,20" è una perdita
              const raw = (e.target as HTMLInputElement).value, neg = /^[\s€]*[-−–]/.test(raw), v = raw.replace(/^[\s€]*[-−–+]\s*/, ""), sg = neg ? -1 : sign;
              if (neg) setSign(-1);
              setTxt(v); apply(sg, v); }} />
          <span class="eur">€</span>
        </label>
      </div>
      {txt.trim() !== "" && cur === null && <small class="neg" role="alert">Importo non leggibile: scrivi solo il numero, es. 3,20. </small>}
      <small class="muted">Netto, già tolta la commissione. Per confronto: vincita piena {eur(full.win)}, perdita piena {eur(full.loss)}.</small>
    </div>
  );
}

function PLChart({ list, mode }: { list: Trade[]; mode: Curve }) {
  const [box, W] = useChartWidth(1200);
  const closed = list.filter((t) => tradePL(t) !== null).sort((a, b) => a.d.localeCompare(b.d) || a.id - b.id);
  if (closed.length < 2) return <p class="muted">Il grafico compare dopo almeno due trade chiusi{list.length ? " con questi filtri" : ""}.</p>;
  // una serie per il totale, oppure una per strategia (le 6 con più trade)
  const groups: [string, Trade[]][] = mode === "strat"
    ? [...closed.reduce((g, t) => g.set(strategyOf(t), [...(g.get(strategyOf(t)) ?? []), t]), new Map<string, Trade[]>())].sort((a, b) => b[1].length - a[1].length).slice(0, 6)
    : [["Totale", closed]];
  const pos = new Map(closed.map((t, i) => [t, i]));
  const series = groups.map(([name, l], k) => {
    let acc = 0;
    return { name, color: mode === "strat" ? PALETTE[k % PALETTE.length] : "", pts: l.map((t) => [pos.get(t)!, (acc += tradePL(t)!)] as const) };
  });
  const vals = series.flatMap((x) => x.pts.map((p) => p[1]));
  const H = 200, m = { l: 58, r: 12, t: 10, b: 24 }, iw = W - m.l - m.r, ih = H - m.t - m.b;
  const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals), span = hi - lo || 1;
  const X = (i: number) => m.l + (iw * i) / (closed.length - 1), Y = (v: number) => m.t + ((hi - v) / span) * ih;
  const tot = series[0], last = tot.pts[tot.pts.length - 1][1];
  const line = (pts: readonly (readonly [number, number])[]) => pts.map(([i, v]) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
  return (
    <div ref={box} class="chart-box">
      {mode === "strat" && <Legend items={series.map((x) => ({ name: `${x.name} (${eur(x.pts[x.pts.length - 1][1])})`, color: x.color }))} />}
      <svg class="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Profitto cumulato ${eur(last)}`}>
        {[hi, (hi + lo) / 2, lo].map((v, i) => <g key={i}><line x1={m.l} x2={W - m.r} y1={Y(v)} y2={Y(v)} class="grid" /><text x={m.l - 6} y={Y(v) + 4} text-anchor="end" class="tick">{(Math.abs(v) < 0.005 ? 0 : v).toFixed(span < 20 ? 2 : 0).replace(".", ",")} €</text></g>)}
        <line x1={m.l} x2={W - m.r} y1={Y(0)} y2={Y(0)} class="axis" />
        {mode === "tot" ? <>
          <polygon points={`${X(0)},${Y(0)} ${line(tot.pts)} ${X(closed.length - 1)},${Y(0)}`} class={`pl-area ${last >= 0 ? "up" : "down"}`} />
          <polyline points={line(tot.pts)} class={`line pl-line ${last >= 0 ? "up" : "down"}`} />
        </> : series.map((x) => (
          <g key={x.name} style={`color:${x.color}`}>
            {x.pts.length > 1 ? <polyline points={line(x.pts)} class="line" /> : <circle cx={X(x.pts[0][0])} cy={Y(x.pts[0][1])} r={3.5} class="dot" />}
          </g>
        ))}
        {/* punti invisibili: danno data e valore al tocco (al massimo circa 300 per serie) */}
        {series.map((x) => x.pts.filter((_, k) => k % Math.ceil(x.pts.length / 300) === 0 || k === x.pts.length - 1).map(([i, v]) => (
          <circle key={`${x.name}${i}`} cx={X(i)} cy={Y(v)} r={5} class="hit"><title>{`${x.name === "Totale" ? "" : `${x.name} · `}${closed[i].d.split("-").reverse().join("/")} · ${eur(v)}`}</title></circle>
        )))}
        <text x={X(0)} y={H - 6} class="tick">{closed[0].d.split("-").reverse().join("/")}</text>
        <text x={X(closed.length - 1)} y={H - 6} text-anchor="end" class="tick">{closed[closed.length - 1].d.split("-").reverse().join("/")}</text>
      </svg>
    </div>
  );
}

type PickKey = "st" | "mk" | "lg" | "side";
/** Tabelle di riepilogo: toccando una riga l'elenco mostra solo quei trade (tocca di nuovo per togliere il filtro). */
function Breakdown({ list, f, onPick }: { list: Trade[]; f: TradeFilter; onPick: (p: Partial<TradeFilter>) => void }) {
  const group = (key: (t: Trade) => string) => {
    const g = new Map<string, Trade[]>();
    for (const t of list) { const k = key(t); (g.get(k) ?? g.set(k, []).get(k)!).push(t); }
    return [...g.entries()].map(([k, l]) => ({ k, s: summarize(l) })).sort((a, b) => b.s.pl - a.s.pl);
  };
  const T = ({ title, fk, label = (k: string) => k || "—", rows }: { title: string; fk: PickKey; label?: (k: string) => string; rows: { k: string; s: ReturnType<typeof summarize> }[] }) => {
    const maxAbs = Math.max(0.01, ...rows.map((r) => Math.abs(r.s.pl)));
    return (
    <Card flush title={title}><div class="tw"><table class="t pickable">
      <thead><tr><th class="l">{title.replace("Per ", "").replace(/^./, (c) => c.toUpperCase())}</th><th>Trade</th><th>Vinti</th><th>P/L</th><th>Rendimento</th></tr></thead>
      <tbody>{rows.map(({ k, s }) => {
        const on = f[fk] === k, can = k !== "";
        const act = () => can && onPick({ [fk]: on ? "" : k } as Partial<TradeFilter>);
        return (
          <tr key={k} class={`${can ? "pick" : ""}${on ? " on" : ""}`} tabIndex={can ? 0 : undefined} aria-pressed={can ? on : undefined}
            title={can ? (on ? "Togli il filtro" : "Mostra solo questi trade") : undefined} onClick={act} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); act(); } }}>
            <td class="l">{on ? "✓ " : ""}{label(k)}</td><td>{s.n}</td><td>{s.closed ? `${Math.round((s.won / s.closed) * 100)}%` : "—"}</td><td class={s.pl >= 0 ? "pos" : "neg"}>{eur(s.pl)}<span class="plbar" aria-hidden="true"><i class={s.pl >= 0 ? "up" : "down"} style={`width:${Math.max(3, (100 * Math.abs(s.pl)) / maxAbs)}%`} /></span></td><td>{s.risk ? pc(s.pl / s.risk) : "—"}</td>
          </tr>
        );
      })}</tbody>
    </table></div></Card>
    );
  };
  return (
    <div class="grid2">
      <T title="Per strategia" fk="st" rows={group(strategyOf)} />
      <T title="Per mercato" fk="mk" rows={group(marketOf)} />
      <T title="Per campionato" fk="lg" rows={group((t) => t.lg)} />
      <T title="Per lato" fk="side" label={(k) => (k === "lay" ? "Lay (banca)" : "Back (punta)")} rows={group((t) => t.side)} />
    </div>
  );
}

// Area creatore: abbonati, incassi, nuovi e persi, prove, pagamenti da recuperare, conti e clienti.
// Visibile solo al creatore (vedi CreatorGate). Oggi mostra dati di prova; con Stripe gli stessi calcoli useranno i clienti veri.
import { useMemo, useState } from "preact/hooks";
import { demoData } from "../../admin/demo";
import {
  addDays, breakEven, channels, customerRows, dueList, freeToPaid, monthReport, monthsOf, monthStart, planMix, shiftMonth, trend, trialsEnding,
  type CustomerRow, type MonthReport, type Status, type TaxSettings,
} from "../../admin/metrics";
import { CHANNELS, type CreatorData } from "../../admin/types";
import { dayToIso, todayDay } from "../../data/dates";
import { useChartWidth } from "../components/charts";
import { Card, Pager, Seg, usePaged, usePref } from "../components/common";
import "../creator.css";

const nf2 = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const eur = (v: number) => `${v < 0 ? "−" : ""}${nf2.format(Math.abs(v))} €`;
const eurS = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${nf2.format(Math.abs(v))} €`;
const pct = (v: number | null, d = 0) => (v === null ? "—" : `${(v * 100).toFixed(d).replace(".", ",")}%`);
const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}`;
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const fmtMonth = new Intl.DateTimeFormat("it-IT", { month: "long", year: "numeric", timeZone: "UTC" });
const fmtMon = new Intl.DateTimeFormat("it-IT", { month: "short", timeZone: "UTC" });
const monthLabel = (m: string) => { const s = fmtMonth.format(new Date(`${monthStart(m)}T12:00:00Z`)); return s[0].toUpperCase() + s.slice(1); };
const monShort = (m: string) => fmtMon.format(new Date(`${monthStart(m)}T12:00:00Z`)).replace(".", "");
const CH = new Map(CHANNELS);

/** Dati della pagina: oggi quelli di prova (Stripe in seguito). */
function useCreatorData(): CreatorData {
  return useMemo(() => demoData(dayToIso(todayDay())), []);
}

export function Creator() {
  const data = useCreatorData();
  const months = useMemo(() => monthsOf(data).reverse(), [data]);
  const [month, setMonth] = useState(months[0]);
  const [taxP, setTax] = usePref<TaxSettings>("creator.tax", { rate: 5, coef: 67, inps: 0 });
  const tax = { rate: taxP.rate ?? 5, coef: taxP.coef ?? 67, inps: taxP.inps ?? 0 };
  const r = useMemo(() => monthReport(data, month, tax), [data, month, tax.rate, tax.coef, tax.inps]);
  const current = month === months[0];
  return (
    <>
      <div class="page-head"><h1>Area creatore</h1><span class="sub">Abbonati, incassi, nuovi e persi. Visibile solo a te.</span></div>
      {data.source === "demo" && <div class="banner cr-demo" role="note"><b>Dati di prova.</b> Clienti e pagamenti inventati per provare la pagina. Quando arriveranno i pagamenti veri, qui compariranno i tuoi clienti.</div>}
      <div class="cr-bar">
        <label class="cr-month">Mese
          <select class="input" value={month} onChange={(e) => setMonth((e.target as HTMLSelectElement).value)}>
            {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
        </label>
        <span class="muted">{current ? `Dati al ${dmy(r.end)}` : `Mese chiuso il ${dmy(r.end)}`}</span>
      </div>
      <Overview data={data} r={r} tax={tax} />
      {current && <ToDo data={data} day={r.end} />}
      <Trend data={data} month={month} tax={tax} />
      <div class="grid2">
        <Accounts r={r} tax={tax} onTax={setTax} />
        <Plans data={data} day={r.end} />
      </div>
      <Channels data={data} day={r.end} />
      <Customers data={data} day={r.end} />
    </>
  );
}

function Overview({ data, r, tax }: { data: CreatorData; r: MonthReport; tax: TaxSettings }) {
  const be = breakEven(data, r, tax);
  const f2p = freeToPaid(data, r.end);
  const dMrr = r.mrr - r.mrrPrev;
  return (
    <Card title={`${monthLabel(r.month)} in numeri`}>
      <div class="tiles cr-tiles">
        <div class="tile accent"><b>{r.endPaying}</b><span>abbonati paganti · <span class="pos">+{r.newPaying}</span> nuovi, {r.lost ? <span class="neg">−{r.lost}</span> : "0"} persi</span></div>
        <div class="tile"><b>{eur(r.mrr)}</b><span>incasso mensile ricorrente · <span class={dMrr >= 0 ? "pos" : "neg"}>{eurS(dMrr)}</span> sul mese prima</span></div>
        <div class="tile"><b class={r.churn !== null && r.churn > 0.08 ? "neg" : ""}>{pct(r.churn, 1)}</b><span>disdette del mese · {r.lost} su {r.startPaying} a inizio mese</span></div>
        <div class="tile"><b>{r.trialsNow}</b><span>prove in corso · {r.trialsEnded ? `${pct(r.trialConv)} diventano paganti (${r.trialsConverted} su ${r.trialsEnded})` : "nessuna prova finita nel mese"}</span></div>
        <div class="tile"><b>{pct(f2p.rate, 1)}</b><span>da gratuito a pagante · {f2p.paying} su {f2p.joined} iscritti negli ultimi 3 mesi</span></div>
        <div class="tile"><b class={r.net >= 0 ? "pos" : "neg"}>{eur(r.net)}</b><span>netto del mese · incassi meno commissioni e costi, prima delle tasse</span></div>
      </div>
      {be !== null && <BreakEven n={r.endPaying} need={be} />}
    </Card>
  );
}

function BreakEven({ n, need }: { n: number; need: number }) {
  const ok = n >= need, w = need ? Math.min(100, (100 * n) / need) : 100;
  return (
    <div class={`cr-be${ok ? " ok" : ""}`}>
      <div class="cr-be-text"><b>{need === 0 ? "Pareggio" : `Pareggio a ${need} abbonati`}</b><span>{need === 0 ? "nessun costo registrato nel mese" : ok ? `ne hai ${n}: ${n - need} oltre quelli che pagano i costi` : `ne hai ${n}: ne mancano ${need - n} per pagare i costi`}</span></div>
      <div class="cr-be-track" role="progressbar" aria-label="Abbonati rispetto al pareggio" aria-valuemin={0} aria-valuemax={need} aria-valuenow={Math.min(n, need)}><i style={`width:${w}%`} /></div>
    </div>
  );
}

function ToDo({ data, day }: { data: CreatorData; day: string }) {
  const due = dueList(data, day), trials = trialsEnding(data, day, 7);
  const label = new Map(data.plans.map((p) => [p.id, p.label]));
  return (
    <div class="grid2">
      <Card title={`Pagamenti da recuperare (${due.length})`}>
        {due.length ? <ul class="cr-list">{due.map((x) => (
          <li key={x.sub.id}><div><b>{x.c.name}</b><span class="muted">{label.get(x.sub.plan)} {x.sub.interval === "year" ? "annuale" : "mensile"} · non riuscito il {dm(x.since)}, {x.attempts === 1 ? "1 tentativo" : `${x.attempts} tentativi`}</span></div><b class="neg">{eur(x.amount)}</b></li>
        ))}</ul> : <p class="muted cr-empty">Nessun pagamento da recuperare.</p>}
        <p class="note">Il sistema di pagamento riprova da solo. Se dopo 15 giorni non riesce, l'abbonamento si chiude.</p>
      </Card>
      <Card title={`Prove che finiscono entro 7 giorni (${trials.length})`}>
        {trials.length ? <ul class="cr-list">{trials.map((x) => (
          <li key={x.sub.id}><div><b>{x.c.name}</b><span class="muted">{label.get(x.sub.plan)} · finisce il {dm(x.ends)}</span></div><span class="cr-pill">{x.daysLeft === 0 ? "oggi" : x.daysLeft === 1 ? "domani" : `tra ${x.daysLeft} giorni`}</span></li>
        ))}</ul> : <p class="muted cr-empty">Nessuna prova in scadenza.</p>}
        <p class="note">Il momento giusto per un messaggio di benvenuto o una guida rapida.</p>
      </Card>
    </div>
  );
}

type View = "paganti" | "incasso" | "flussi";
function Trend({ data, month, tax }: { data: CreatorData; month: string; tax: TaxSettings }) {
  const [view, setView] = usePref<View>("creator.trend", "paganti");
  const rows = useMemo(() => trend(data, month, 12, tax), [data, month, tax.rate, tax.coef, tax.inps]);
  const first = monthsOf(data)[0];
  const shown = rows.filter((x) => x.month >= first);
  return (
    <Card title="Andamento" right={<Seg<View> label="Cosa vedere" value={view} onChange={setView} options={[["paganti", "Abbonati"], ["incasso", "Incasso"], ["flussi", "Nuovi e persi"]]} />}>
      <MonthBars rows={shown} view={view} />
      <details class="cr-more">
        <summary>I numeri mese per mese</summary>
        <div class="tw"><table class="t">
          <thead><tr><th class="l">Mese</th><th>Paganti</th><th>Nuovi</th><th>Persi</th><th>Disdette</th><th>Incasso ricorrente</th><th>Incassato</th><th>Netto</th></tr></thead>
          <tbody>{[...shown].reverse().map((x) => (
            <tr key={x.month}><td class="l">{monthLabel(x.month)}</td><td>{x.endPaying}</td><td class="pos">+{x.newPaying}</td><td class={x.lost ? "neg" : ""}>{x.lost ? `−${x.lost}` : "0"}</td><td>{pct(x.churn, 1)}</td><td>{eur(x.mrr)}</td><td>{eur(x.cashIn - x.refunds)}</td><td class={x.net >= 0 ? "pos" : "neg"}>{eur(x.net)}</td></tr>
          ))}</tbody>
        </table></div>
      </details>
    </Card>
  );
}

function MonthBars({ rows, view }: { rows: MonthReport[]; view: View }) {
  const [box, W] = useChartWidth(1100);
  const H = 200, m = { l: 46, r: 8, t: 16, b: 24 }, iw = W - m.l - m.r, ih = H - m.t - m.b;
  const up = rows.map((x) => (view === "paganti" ? x.endPaying : view === "incasso" ? x.mrr : x.newPaying));
  const down = rows.map((x) => (view === "flussi" ? x.lost : 0));
  const hi = Math.max(1, ...up), lo = Math.max(0, ...down), span = hi + lo;
  const Y = (v: number) => m.t + ((hi - v) / span) * ih, bw = iw / Math.max(1, rows.length);
  const fmt = (v: number) => (view === "incasso" ? `${Math.round(v)} €` : String(v));
  const what = view === "paganti" ? "Abbonati paganti a fine mese" : view === "incasso" ? "Incasso mensile ricorrente a fine mese" : "Nuovi abbonati (sopra) e persi (sotto) per mese";
  return (
    <div ref={box} class="chart-box">
      <svg class="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={what}>
        <line x1={m.l} x2={W - m.r} y1={Y(hi)} y2={Y(hi)} class="grid" />
        <text x={m.l - 6} y={Y(hi) + 4} text-anchor="end" class="tick">{fmt(hi)}</text>
        {lo > 0 && <><line x1={m.l} x2={W - m.r} y1={Y(-lo)} y2={Y(-lo)} class="grid" /><text x={m.l - 6} y={Y(-lo) + 4} text-anchor="end" class="tick">−{lo}</text></>}
        <line x1={m.l} x2={W - m.r} y1={Y(0)} y2={Y(0)} class="axis" />
        <text x={m.l - 6} y={Y(0) + 4} text-anchor="end" class="tick">0</text>
        {rows.map((x, i) => {
          const cx = m.l + i * bw, w = Math.max(2, bw * 0.62), x0 = cx + (bw - w) / 2;
          return (
            <g key={x.month}>
              <rect x={x0} width={w} y={Y(up[i])} height={Math.max(up[i] ? 1 : 0, Y(0) - Y(up[i]))} rx={Math.min(3, w * 0.2)} class={`cr-bar-up${view === "flussi" ? " pos" : ""}`}>
                <title>{`${monthLabel(x.month)}: ${view === "flussi" ? `+${x.newPaying} nuovi, −${x.lost} persi` : fmt(up[i])}`}</title>
              </rect>
              {view === "flussi" && down[i] > 0 && <rect x={x0} width={w} y={Y(0)} height={Y(-down[i]) - Y(0)} rx={Math.min(3, w * 0.2)} class="cr-bar-down"><title>{`${monthLabel(x.month)}: −${x.lost} persi`}</title></rect>}
              {(bw >= 34 || i % 2 === rows.length % 2 || i === rows.length - 1) && <text x={cx + bw / 2} y={H - 6} text-anchor="middle" class="tick">{monShort(x.month)}</text>}
            </g>
          );
        })}
        {rows.length > 0 && <text x={m.l + (rows.length - 0.5) * bw} y={Y(up[rows.length - 1]) - 5} text-anchor="middle" class="cr-end">{view === "flussi" ? `+${up[rows.length - 1]}` : fmt(up[rows.length - 1])}</text>}
      </svg>
      <p class="note" style="margin:4px 0 0">{what}. In estate di solito calano: campionati fermi.</p>
    </div>
  );
}

const INPS: [number, string][] = [[0, "Nessuno"], [24, "Gestione Separata 24%"], [26.07, "Gestione Separata 26,07%"]];
function Accounts({ r, tax, onTax }: { r: MonthReport; tax: TaxSettings; onTax: (t: TaxSettings) => void }) {
  return (
    <Card title="Conti del mese">
      <div class="cr-rows">
        <div class="cr-row"><span>Incassato</span><b>{eur(r.cashIn)}</b></div>
        {r.refunds > 0 && <div class="cr-row"><span>Rimborsi (recesso)</span><b class="neg">−{nf2.format(r.refunds)} €</b></div>}
        <div class="cr-row"><span>Commissioni dei pagamenti</span><b class="neg">−{nf2.format(r.fees)} €</b></div>
        <div class="cr-row"><span>Costi fissi</span><b class="neg">−{nf2.format(r.costs)} €</b></div>
        <div class="cr-row tot"><span>Netto prima delle tasse</span><b class={r.net >= 0 ? "pos" : "neg"}>{eur(r.net)}</b></div>
        {tax.inps > 0 && <div class="cr-row"><span>Contributi stimati</span><b class="neg">−{nf2.format(r.inps)} €</b></div>}
        <div class="cr-row"><span>Tasse stimate (forfettario {String(tax.rate).replace(".", ",")}%)</span><b class="neg">−{nf2.format(r.tax)} €</b></div>
        <div class="cr-row tot"><span>Netto stimato</span><b class={r.netAfterTax >= 0 ? "pos" : "neg"}>{eur(r.netAfterTax)}</b></div>
      </div>
      <div class="cr-taxset">
        <label>Tasse<select class="input" value={String(tax.rate)} onChange={(e) => onTax({ ...tax, rate: Number((e.target as HTMLSelectElement).value) })}>
          <option value="5">5% (primi 5 anni)</option><option value="15">15%</option></select></label>
        <label>Contributi<select class="input" value={String(tax.inps)} onChange={(e) => onTax({ ...tax, inps: Number((e.target as HTMLSelectElement).value) })}>
          {INPS.map(([v, l]) => <option key={v} value={String(v)}>{l}</option>)}</select></label>
      </div>
      <p class="note">Stima sul {tax.coef}% degli incassi (coefficiente del forfettario). I conti esatti li fa il commercialista.</p>
    </Card>
  );
}

function Plans({ data, day }: { data: CreatorData; day: string }) {
  const rows = planMix(data, day), tot = rows.reduce((a, x) => a + x.mrr, 0);
  return (
    <Card title="Pacchetti">
      <div class="tw"><table class="t">
        <thead><tr><th class="l">Pacchetto</th><th>Abbonati</th><th>Incasso ricorrente</th><th>Quota</th></tr></thead>
        <tbody>{rows.map((x) => (
          <tr key={`${x.plan}-${x.interval}`}><td class="l">{x.label} {x.interval === "year" ? "annuale" : "mensile"}</td><td>{x.n}</td><td>{eur(x.mrr)}</td><td>{tot ? pct(x.mrr / tot) : "—"}</td></tr>
        ))}</tbody>
      </table></div>
      <p class="note">Prezzi: {data.plans.map((p) => `${p.label} ${nf2.format(p.month)} € al mese o ${nf2.format(p.year)} € all'anno`).join(" · ")}. Gli annuali contano un dodicesimo al mese.</p>
    </Card>
  );
}

function Channels({ data, day }: { data: CreatorData; day: string }) {
  const from = monthStart(shiftMonth(day.slice(0, 7), -2));
  const rows = channels(data, from, day);
  const max = Math.max(1, ...rows.map((x) => x.joined));
  return (
    <Card title="Da dove arrivano">
      <p class="muted cr-sub">Iscritti dal {dmy(from)} e quanti di loro pagano.</p>
      {rows.length ? <ul class="cr-ch">{rows.map((x) => (
        <li key={x.channel}>
          <span class="cr-ch-name">{CH.get(x.channel)}</span>
          <span class="cr-ch-bar"><i style={`width:${(100 * x.joined) / max}%`} /><i class="paid" style={`width:${(100 * x.paying) / max}%`} /></span>
          <span class="cr-ch-num"><b>{x.paying}</b> su {x.joined} · {pct(x.conv, 1)}</span>
        </li>
      ))}</ul> : <p class="muted">Nessun iscritto nel periodo.</p>}
      <p class="note">Barra chiara: iscritti. Barra piena: quanti pagano. Serve a capire quali canali portano clienti veri.</p>
    </Card>
  );
}

const FILTERS: [Status | "tutti" | "attivi", string][] = [
  ["attivi", "Paganti"], ["in prova", "In prova"], ["da recuperare", "Da recuperare"], ["disdetto", "Disdetti"], ["gratuito", "Gratuiti"], ["tutti", "Tutti"],
];
const ACTIVE: Status[] = ["pagante", "in pausa", "da recuperare"];
function Customers({ data, day }: { data: CreatorData; day: string }) {
  const all = useMemo(() => customerRows(data, day).sort((a, b) => b.since.localeCompare(a.since)), [data, day]);
  const [f, setF] = useState<(typeof FILTERS)[number][0]>("attivi");
  const [q, setQ] = useState(""), [open, setOpen] = useState<string | null>(null);
  const match = (x: CustomerRow) => f === "tutti" || (f === "attivi" ? ACTIVE.includes(x.status) : f === "disdetto" ? x.status === "disdetto" || x.status === "prova scaduta" : x.status === f);
  const count = (k: (typeof FILTERS)[number][0]) => all.filter((x) => k === "tutti" || (k === "attivi" ? ACTIVE.includes(x.status) : k === "disdetto" ? x.status === "disdetto" || x.status === "prova scaduta" : x.status === k)).length;
  const n = q.trim().toLowerCase();
  const list = all.filter((x) => match(x) && (!n || x.c.name.toLowerCase().includes(n) || x.c.email.toLowerCase().includes(n)));
  const pg = usePaged(list, 20, `${f}|${n}`);
  return (
    <Card title="Clienti" id="cr-clienti">
      <div class="cr-filters">
        <input class="input" type="search" placeholder="Cerca nome o email" aria-label="Cerca cliente" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        <div class="cr-chips" role="group" aria-label="Filtra i clienti">
          {FILTERS.map(([k, l]) => <button key={k} type="button" class={f === k ? "on" : ""} aria-pressed={f === k} onClick={() => setF(k)}>{l} <small>{count(k)}</small></button>)}
        </div>
      </div>
      {list.length ? <ul class="cr-cust">{pg.slice.map((x) => (
        <li key={x.c.id} class={open === x.c.id ? "open" : ""}>
          <button type="button" class="cr-cust-row" aria-expanded={open === x.c.id} onClick={() => setOpen(open === x.c.id ? null : x.c.id)}>
            <span class="cr-cust-main"><b>{x.c.name}</b><span class="muted">{x.planLabel !== "—" ? x.planLabel : "account gratuito"} · dal {dmy(x.since)}</span></span>
            <span class="cr-cust-side"><span class={`cr-st st-${x.status.replace(/\s/g, "-")}`}>{x.status}</span>{x.paid > 0 && <span class="muted">pagato {eur(x.paid)}</span>}</span>
          </button>
          {open === x.c.id && <CustomerCard x={x} data={data} />}
        </li>
      ))}</ul> : <p class="muted cr-empty">{n ? `Nessun cliente trovato per «${q.trim()}».` : "Nessun cliente in questo gruppo."}</p>}
      <Pager page={pg.page} pages={pg.pages} total={list.length} size={20} onPage={pg.setPage} label="clienti" />
    </Card>
  );
}

function CustomerCard({ x, data }: { x: CustomerRow; data: CreatorData }) {
  const s = x.sub;
  const label = s ? data.plans.find((p) => p.id === s.plan)?.label ?? s.plan : null;
  return (
    <div class="cr-card">
      <div class="cr-facts">
        <span><small>Email</small>{x.c.email}</span>
        <span><small>Iscritto</small>{dmy(x.c.joined)}</span>
        <span><small>Arrivato da</small>{CH.get(x.c.channel)}{x.c.code ? ` (codice ${x.c.code})` : ""}</span>
        {s && <span><small>Pacchetto</small>{label} {s.interval === "year" ? "annuale" : "mensile"}, {nf2.format(s.price)} €</span>}
        {s?.trialEnd && <span><small>Prova</small>dal {dmy(s.start)} al {dmy(s.trialEnd)}</span>}
        {s?.endedAt && <span><small>Chiuso</small>{dmy(s.endedAt)}{s.endReason ? ` · ${s.endReason === "prova" ? "prova non convertita" : s.endReason === "pagamento" ? "pagamenti non riusciti" : "disdetta"}` : ""}</span>}
        {s?.pause && <span><small>Pausa</small>dal {dmy(s.pause.from)} al {dmy(addDays(s.pause.to, -1))}</span>}
        <span><small>Pagato in tutto</small>{eur(x.paid)}</span>
      </div>
      {x.payments.length > 0 && <>
        <h4>Pagamenti</h4>
        <ul class="cr-pay">{x.payments.slice(0, 12).map((p) => (
          <li key={p.id}><span>{dmy(p.date)}</span><span class={p.status === "paid" ? "" : "neg"}>{p.status === "paid" ? "riuscito" : p.status === "failed" ? `non riuscito${p.reason ? ` (${p.reason})` : ""}` : "rimborsato"}</span><b class={p.status === "paid" ? "" : "neg"}>{p.status === "refunded" ? "−" : ""}{nf2.format(p.amount)} €</b></li>
        ))}</ul>
        {x.payments.length > 12 && <p class="note">Ultimi 12 di {x.payments.length}.</p>}
      </>}
    </div>
  );
}

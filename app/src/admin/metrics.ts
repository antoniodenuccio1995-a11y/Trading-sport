// Calcoli dell'area creatore. Tutte le date sono "AAAA-MM-GG" (si confrontano come testo), i mesi "AAAA-MM".
// Regole (le stesse nei test):
// - pagante nel giorno d: primo pagamento ≤ d e abbonamento non ancora finito (fine > d), anche se in pausa o con un pagamento da recuperare;
// - nuovo nel mese: primo pagamento nel mese; perso nel mese: era pagante e l'abbonamento finisce nel mese;
//   così paganti a inizio mese + nuovi − persi = paganti a fine mese;
// - incasso mensile ricorrente (MRR): somma dei paganti non in pausa, il piano annuale vale prezzo ÷ 12;
// - disdette % del mese: persi ÷ paganti a inizio mese.
import type { Channel, CreatorData, Customer, Payment, Sub } from "./types";

const DAY = 86400000;
const toMs = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const fromMs = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) => fromMs(toMs(iso) + n * DAY);
export const daysBetween = (a: string, b: string) => Math.round((toMs(b) - toMs(a)) / DAY);
/** Stesso giorno n mesi dopo (fermato all'ultimo giorno del mese). */
export function addMonths(iso: string, n: number): string {
  const y = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1 + n, d = +iso.slice(8, 10);
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return fromMs(Date.UTC(y, m, Math.min(d, last)));
}
export const monthOf = (iso: string) => iso.slice(0, 7);
export const monthStart = (m: string) => `${m}-01`;
export const monthEnd = (m: string) => fromMs(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0));
export const shiftMonth = (m: string, n: number) => addMonths(monthStart(m), n).slice(0, 7);
const r2 = (v: number) => Math.round(v * 100) / 100;

export const monthly = (s: Sub) => (s.interval === "year" ? s.price / 12 : s.price);
export const isPaying = (s: Sub, d: string) => !!s.paidFrom && s.paidFrom <= d && (!s.endedAt || s.endedAt > d);
export const isPaused = (s: Sub, d: string) => !!s.pause && s.pause.from <= d && d < s.pause.to;
export const isPastDue = (s: Sub, d: string) => isPaying(s, d) && !!s.pastDueFrom && s.pastDueFrom <= d;
export const inTrial = (s: Sub, d: string) =>
  !!s.trialEnd && s.start <= d && d < s.trialEnd && (!s.endedAt || d < s.endedAt) && (!s.paidFrom || d < s.paidFrom);
/** Ha pagato almeno un giorno (primo pagamento prima della fine). */
const everPaid = (s: Sub) => !!s.paidFrom && (!s.endedAt || s.endedAt > s.paidFrom);

export function mrrAt(subs: Sub[], d: string): number {
  let v = 0;
  for (const s of subs) if (isPaying(s, d) && !isPaused(s, d)) v += monthly(s);
  return r2(v);
}

/** Fine effettiva del mese: l'ultimo giorno, o il giorno dei dati se il mese è in corso. */
export const effEnd = (m: string, asOf: string) => (monthEnd(m) < asOf ? monthEnd(m) : asOf);

export interface TaxSettings { rate: number; coef: number; inps: number }
export const DEFAULT_TAX: TaxSettings = { rate: 5, coef: 67, inps: 0 };

export interface MonthReport {
  month: string; end: string;
  startPaying: number; newPaying: number; lost: number; endPaying: number;
  churn: number | null;
  mrr: number; mrrPrev: number;
  paused: number; pastDue: number;
  trialsNow: number; trialsEnded: number; trialsConverted: number; trialConv: number | null;
  cashIn: number; refunds: number; fees: number; costs: number; net: number;
  inps: number; tax: number; netAfterTax: number;
}

export function monthReport(data: CreatorData, m: string, tax: TaxSettings = DEFAULT_TAX): MonthReport {
  const ms = monthStart(m), e = effEnd(m, data.asOf), prevEnd = addDays(ms, -1);
  let startPaying = 0, newPaying = 0, lost = 0, endPaying = 0, paused = 0, pastDue = 0, trialsNow = 0, trialsEnded = 0, trialsConverted = 0;
  for (const s of data.subs) {
    if (everPaid(s) && s.paidFrom! < ms && (!s.endedAt || s.endedAt >= ms)) startPaying++;
    if (everPaid(s) && s.paidFrom! >= ms && s.paidFrom! <= e) newPaying++;
    if (everPaid(s) && s.endedAt && s.endedAt >= ms && s.endedAt <= e) lost++;
    if (isPaying(s, e)) { endPaying++; if (isPaused(s, e)) paused++; if (isPastDue(s, e)) pastDue++; }
    if (inTrial(s, e)) trialsNow++;
    if (s.trialEnd && s.trialEnd >= ms && s.trialEnd <= e) { trialsEnded++; if (s.paidFrom && s.paidFrom <= e) trialsConverted++; }
  }
  let cashIn = 0, refunds = 0, fees = 0;
  for (const p of data.payments) {
    if (p.date < ms || p.date > e) continue;
    if (p.status === "paid") { cashIn += p.amount; fees += p.fee; } else if (p.status === "refunded") refunds += p.amount;
  }
  const costs = data.costs.filter((c) => c.month === m).reduce((a, c) => a + c.amount, 0);
  const net = cashIn - refunds - fees - costs;
  const taxable = (tax.coef / 100) * Math.max(0, cashIn - refunds);
  const inps = (tax.inps / 100) * taxable;
  const t = (tax.rate / 100) * Math.max(0, taxable - inps);
  return {
    month: m, end: e, startPaying, newPaying, lost, endPaying,
    churn: startPaying ? lost / startPaying : null,
    mrr: mrrAt(data.subs, e), mrrPrev: mrrAt(data.subs, prevEnd),
    paused, pastDue, trialsNow, trialsEnded, trialsConverted, trialConv: trialsEnded ? trialsConverted / trialsEnded : null,
    cashIn: r2(cashIn), refunds: r2(refunds), fees: r2(fees), costs: r2(costs), net: r2(net),
    inps: r2(inps), tax: r2(t), netAfterTax: r2(net - inps - t),
  };
}

/** Mesi con dati, dal primo all'ultimo (quello del giorno dei dati). */
export function monthsOf(data: CreatorData): string[] {
  const dates = [...data.customers.map((c) => c.joined), ...data.payments.map((p) => p.date), ...data.costs.map((c) => monthStart(c.month))];
  const last = monthOf(data.asOf);
  if (!dates.length) return [last];
  let m = monthOf(dates.reduce((a, b) => (a < b ? a : b)));
  const out: string[] = [];
  while (m <= last && out.length < 240) { out.push(m); m = shiftMonth(m, 1); }
  return out;
}

export function trend(data: CreatorData, last: string, n = 12, tax: TaxSettings = DEFAULT_TAX): MonthReport[] {
  const out: MonthReport[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(monthReport(data, shiftMonth(last, -i), tax));
  return out;
}

/**
 * Abbonati che servono per pagare i costi del mese: costi ÷ guadagno medio di un abbonato
 * (incasso ricorrente medio meno commissioni e tasse stimate). null se non calcolabile.
 */
export function breakEven(data: CreatorData, r: MonthReport, tax: TaxSettings = DEFAULT_TAX): number | null {
  if (!r.endPaying || r.mrr <= 0) return null;
  // costi: quelli del mese, altrimenti l'ultimo mese che ne ha
  let costs = r.costs;
  if (!costs) { const prev = [...data.costs].filter((c) => c.month <= r.month).sort((a, b) => b.month.localeCompare(a.month))[0]; if (prev) costs = data.costs.filter((c) => c.month === prev.month).reduce((a, c) => a + c.amount, 0); }
  if (!costs) return 0;
  // peso delle commissioni sugli incassi degli ultimi 90 giorni
  const from = addDays(r.end, -89);
  let amt = 0, fee = 0;
  for (const p of data.payments) if (p.status === "paid" && p.date >= from && p.date <= r.end) { amt += p.amount; fee += p.fee; }
  const feeShare = amt ? fee / amt : 0;
  const taxShare = (tax.coef / 100) * (tax.inps / 100 + (tax.rate / 100) * (1 - tax.inps / 100));
  const margin = (r.mrr / r.endPaying) * (1 - feeShare - taxShare);
  return margin > 0 ? Math.ceil(costs / margin - 1e-9) : null;
}

export interface PlanRow { plan: string; label: string; interval: "month" | "year"; n: number; mrr: number }
export function planMix(data: CreatorData, d: string): PlanRow[] {
  const out: PlanRow[] = [];
  for (const p of data.plans) for (const interval of ["month", "year"] as const) {
    const list = data.subs.filter((s) => s.plan === p.id && s.interval === interval && isPaying(s, d));
    out.push({ plan: p.id, label: p.label, interval, n: list.length, mrr: r2(list.filter((s) => !isPaused(s, d)).reduce((a, s) => a + monthly(s), 0)) });
  }
  return out;
}

export interface ChannelRow { channel: Channel; joined: number; paying: number; conv: number | null }
/** Iscritti per canale in un periodo e quanti di loro pagano (primo pagamento entro il giorno `paidBy`). */
export function channels(data: CreatorData, from: string, to: string, paidBy = to): ChannelRow[] {
  const byCust = new Map<string, Sub[]>();
  for (const s of data.subs) (byCust.get(s.customer) ?? byCust.set(s.customer, []).get(s.customer)!).push(s);
  const rows = new Map<Channel, ChannelRow>();
  for (const c of data.customers) {
    if (c.joined < from || c.joined > to) continue;
    const r = rows.get(c.channel) ?? rows.set(c.channel, { channel: c.channel, joined: 0, paying: 0, conv: null }).get(c.channel)!;
    r.joined++;
    if ((byCust.get(c.id) ?? []).some((s) => everPaid(s) && s.paidFrom! <= paidBy)) r.paying++;
  }
  return [...rows.values()].map((r) => ({ ...r, conv: r.joined ? r.paying / r.joined : null })).sort((a, b) => b.paying - a.paying || b.joined - a.joined);
}

/** Da gratuito a pagante: iscritti da 14 a 103 giorni prima (90 giorni, almeno due settimane per provare). */
export function freeToPaid(data: CreatorData, d: string): { joined: number; paying: number; rate: number | null } {
  const rows = channels(data, addDays(d, -103), addDays(d, -14), d);
  const joined = rows.reduce((a, r) => a + r.joined, 0), paying = rows.reduce((a, r) => a + r.paying, 0);
  return { joined, paying, rate: joined ? paying / joined : null };
}

export type Status = "pagante" | "in pausa" | "da recuperare" | "in prova" | "prova scaduta" | "disdetto" | "gratuito";
export interface CustomerRow {
  c: Customer; sub: Sub | null; status: Status; planLabel: string;
  since: string; paid: number; lastPayment: string | null; payments: Payment[];
}
export function customerRows(data: CreatorData, d: string): CustomerRow[] {
  const subs = new Map<string, Sub>(), pays = new Map<string, Payment[]>();
  for (const s of data.subs) { if (s.start > d) continue; const o = subs.get(s.customer); if (!o || s.start > o.start) subs.set(s.customer, s); }
  for (const p of data.payments) if (p.date <= d) (pays.get(p.customer) ?? pays.set(p.customer, []).get(p.customer)!).push(p);
  const label = new Map(data.plans.map((p) => [p.id, p.label]));
  return data.customers.filter((c) => c.joined <= d).map((c) => {
    const s = subs.get(c.id) ?? null, ps = (pays.get(c.id) ?? []).sort((a, b) => b.date.localeCompare(a.date));
    let status: Status = "gratuito";
    if (s) {
      if (isPastDue(s, d)) status = "da recuperare";
      else if (isPaying(s, d)) status = isPaused(s, d) ? "in pausa" : "pagante";
      else if (inTrial(s, d)) status = "in prova";
      else if (s.start <= d) status = s.paidFrom && s.paidFrom <= d ? "disdetto" : "prova scaduta";
    }
    const paid = ps.reduce((a, p) => a + (p.status === "paid" ? p.amount : p.status === "refunded" ? -p.amount : 0), 0);
    const lastPaid = ps.find((p) => p.status === "paid");
    return {
      c, sub: s, status, planLabel: s ? `${label.get(s.plan) ?? s.plan} ${s.interval === "year" ? "annuale" : "mensile"}` : "—",
      since: s?.paidFrom && s.paidFrom <= d ? s.paidFrom : c.joined, paid: r2(paid), lastPayment: lastPaid?.date ?? null, payments: ps,
    };
  });
}

export interface DueRow { c: Customer; sub: Sub; amount: number; since: string; days: number; attempts: number }
/** Pagamenti da recuperare nel giorno d, dal più vecchio. */
export function dueList(data: CreatorData, d: string): DueRow[] {
  const cust = new Map(data.customers.map((c) => [c.id, c]));
  return data.subs.filter((s) => isPastDue(s, d)).map((s) => ({
    c: cust.get(s.customer)!, sub: s, amount: s.price, since: s.pastDueFrom!, days: daysBetween(s.pastDueFrom!, d),
    attempts: data.payments.filter((p) => p.sub === s.id && p.status === "failed" && p.date >= s.pastDueFrom! && p.date <= d).length,
  })).sort((a, b) => a.since.localeCompare(b.since));
}

export interface TrialRow { c: Customer; sub: Sub; ends: string; daysLeft: number }
/** Prove che finiscono entro `within` giorni. */
export function trialsEnding(data: CreatorData, d: string, within = 7): TrialRow[] {
  const cust = new Map(data.customers.map((c) => [c.id, c])), lim = addDays(d, within);
  return data.subs.filter((s) => inTrial(s, d) && s.trialEnd! <= lim)
    .map((s) => ({ c: cust.get(s.customer)!, sub: s, ends: s.trialEnd!, daysLeft: daysBetween(d, s.trialEnd!) }))
    .sort((a, b) => a.ends.localeCompare(b.ends));
}

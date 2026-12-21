// Obiettivi: dove sei rispetto ai traguardi che ti sei dato (risultato, protezione, qualità, disciplina).
// Solo trade reali (i simulati sono esclusi). Le % si calcolano sul saldo all'inizio del periodo.
import { capital, chaseFlags, dailyRows, insertedAt, type TimeOf } from "./control";
import { tradePL } from "./personal";
import { balanceTrades, clv, currentBalance, risk, type GoalAmt, type Goals, type Trade, type TradeSettings } from "./trades";

export type GoalState = "done" | "ok" | "warn" | "bad" | "few";
export type GoalGroup = "Risultato" | "Protezione" | "Qualità del mese" | "Disciplina del mese";
export interface GoalRow {
  key: keyof Goals; group: GoalGroup; label: string;
  /** testo del valore attuale e dell'obiettivo, già formattati */
  now: string; target: string;
  /** avanzamento 0–1 per la barra (per i limiti: quanto è già usato) */
  progress: number; kind: "reach" | "limit";
  state: GoalState; note: string;
}

const eur = (v: number) => `${v < 0 ? "−" : v > 0 ? "+" : ""}${Math.abs(v).toFixed(2).replace(".", ",")} €`;
const money = (v: number) => `${v < 0 ? "−" : ""}${Math.abs(v).toFixed(2).replace(".", ",")} €`;
const pc = (v: number) => `${v < 0 ? "−" : ""}${Math.abs(v).toFixed(1).replace(".", ",")}%`;
const cents = (v: number) => Math.round(v * 100) / 100 + 0;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const toEur = (g: GoalAmt, base: number) => (g.unit === "eur" ? g.v : cents((g.v / 100) * base));
const amt = (g: GoalAmt, base: number) => (g.unit === "eur" ? money(g.v) : `${String(g.v).replace(".", ",")}% (${money(toEur(g, base))})`);

export function evaluateGoals(all: Trade[], set: TradeSettings, goals: Goals, today: string, timeOf: TimeOf = insertedAt): GoalRow[] {
  const real = all.filter((t) => !t.sim);
  const pl = (l: Trade[]) => cents(l.reduce((s, t) => s + (tradePL(t) ?? 0), 0));
  const balance = cents(currentBalance(all, set));
  // saldo all'inizio del periodo: si tolgono solo i trade che contano per il saldo (dal giorno di partenza in poi)
  const baseOf = (l: Trade[]) => cents(balance - pl(balanceTrades(l, set)));
  const dt = new Date(`${today}T12:00:00Z`);
  const monday = new Date(dt.getTime() - ((dt.getUTCDay() + 6) % 7) * 86400000).toISOString().slice(0, 10);
  const month = today.slice(0, 7);
  const wk = real.filter((t) => t.d >= monday && t.d <= today), mo = real.filter((t) => t.d.slice(0, 7) === month && t.d <= today);
  const wkPL = pl(wk), moPL = pl(mo);
  const out: GoalRow[] = [];

  // --- risultato ---
  const reach = (key: "week" | "month", label: string, g: GoalAmt, list: Trade[], got: number, extra = "") => {
    const base = baseOf(list), target = toEur(g, base);
    const p = target > 0 ? got / target : 0, done = target > 0 && got >= target;
    out.push({
      key, group: "Risultato", label, now: eur(got), target: amt(g, base), progress: clamp(p), kind: "reach",
      state: done ? "done" : got < 0 ? "bad" : "ok",
      note: target <= 0 ? "Il saldo all'inizio del periodo è zero: scrivi un importo in euro o aggiorna il saldo di partenza." : done ? "Obiettivo raggiunto: proteggi il risultato, non serve forzare." : `Mancano ${money(Math.max(0, target - got))}.${extra}`,
    });
  };
  if (goals.week && goals.week.v > 0) reach("week", "Questa settimana", goals.week, wk, wkPL);
  if (goals.month && goals.month.v > 0) {
    const days = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate(), elapsed = dt.getUTCDate();
    const proj = mo.length ? (moPL / elapsed) * days : 0;
    reach("month", "Questo mese", goals.month, mo, moPL, mo.length ? ` Al ritmo attuale a fine mese: ${eur(proj)}.` : "");
  }
  if (goals.balance && goals.balance > set.cap) {
    const p = (balance - set.cap) / (goals.balance - set.cap);
    out.push({
      key: "balance", group: "Risultato", label: "Traguardo di saldo", now: money(balance), target: money(goals.balance), progress: clamp(p), kind: "reach",
      state: balance >= goals.balance ? "done" : balance < set.cap ? "bad" : "ok",
      note: balance >= goals.balance ? "Traguardo raggiunto." : `Mancano ${money(goals.balance - balance)} (partenza ${money(set.cap)}).`,
    });
  }

  // --- protezione ---
  if (goals.monthStop && goals.monthStop.v > 0) {
    const base = baseOf(mo), lim = toEur(goals.monthStop, base), loss = Math.max(0, -moPL), u = lim > 0 ? loss / lim : 0;
    out.push({
      key: "monthStop", group: "Protezione", label: "Perdita massima del mese", now: loss ? `−${money(loss)}` : "nessuna perdita", target: amt(goals.monthStop, base),
      progress: clamp(u), kind: "limit", state: u >= 1 ? "bad" : u >= 0.7 ? "warn" : "ok",
      note: u >= 1 ? "Limite del mese raggiunto: fermati fino al mese prossimo." : `Al limite del mese mancano ${money(Math.max(0, lim - loss))}.`,
    });
  }
  if (goals.maxDD && goals.maxDD > 0) {
    const c = capital(real, set), dd = c.peak > 0 ? (-c.fromPeak / c.peak) * 100 : 0, u = dd / goals.maxDD;
    out.push({
      key: "maxDD", group: "Protezione", label: "Calo dal punto più alto", now: dd > 0 ? `−${pc(dd)} (${eur(c.fromPeak)})` : "al massimo", target: `massimo ${String(goals.maxDD).replace(".", ",")}%`,
      progress: clamp(u), kind: "limit", state: u >= 1 ? "bad" : u >= 0.7 ? "warn" : "ok",
      note: u >= 1 ? "Calo oltre il massimo che ti sei dato: riduci lo stake o fermati e rivedi il metodo." : `Saldo massimo raggiunto ${money(c.peak)}.`,
    });
  }

  // --- qualità del mese (servono almeno 5 trade chiusi) ---
  const closed = mo.filter((t) => tradePL(t) !== null), n = closed.length;
  const q = (key: "winRate" | "roi" | "clv", label: string, target: number, val: number | null, fmt: (v: number) => string, have = n, what = "trade chiusi") => {
    const few = have < 5;
    out.push({
      key, group: "Qualità del mese", label, now: val === null ? "—" : fmt(val), target: `almeno ${fmt(target)}`,
      progress: val === null ? 0 : clamp(target > 0 ? val / target : val >= target ? 1 : 0.5), kind: "reach",
      state: few || val === null ? "few" : val >= target ? "done" : "warn",
      note: few ? `Pochi ${what} questo mese (${have}): il dato non è ancora affidabile.` : `Su ${have} ${what} questo mese.`,
    });
  };
  if (goals.winRate !== undefined) q("winRate", "Trade vinti", goals.winRate, n ? (100 * closed.filter((t) => tradePL(t)! > 0).length) / n : null, (v) => `${Math.round(v)}%`);
  if (goals.roi !== undefined) { const r = closed.reduce((s, t) => s + risk(t), 0); q("roi", "Rendimento sul rischio", goals.roi, r ? (100 * pl(closed)) / r : null, pc); }
  if (goals.clv !== undefined) { const cs = mo.map(clv).filter((x): x is number => x !== null); q("clv", "CLV medio", goals.clv, cs.length ? (100 * cs.reduce((a, b) => a + b, 0)) / cs.length : null, pc, cs.length, "trade con quota di chiusura"); }

  // --- disciplina del mese ---
  const days = dailyRows(mo, set, timeOf);
  if (goals.maxTradesDay && goals.maxTradesDay > 0) {
    const over = days.filter((d) => d.n > goals.maxTradesDay!);
    out.push({
      key: "maxTradesDay", group: "Disciplina del mese", label: `Al massimo ${goals.maxTradesDay} trade al giorno`, now: over.length ? `${over.length} ${over.length === 1 ? "giorno" : "giorni"} oltre` : "rispettato",
      target: "0 giorni oltre", progress: over.length ? 1 : 0, kind: "limit", state: over.length ? "bad" : "ok",
      note: over.length ? `Giorni oltre: ${over.map((d) => d.d.slice(8, 10) + "/" + d.d.slice(5, 7)).join(", ")} (risultato ${eur(over.reduce((s, d) => s + d.pl, 0))}).` : `Giorni di trading nel mese: ${days.length}.`,
    });
  }
  if (goals.noChase) {
    const f = chaseFlags(mo, timeOf), ch = mo.filter((t) => f.get(t.id)?.afterLoss);
    out.push({
      key: "noChase", group: "Disciplina del mese", label: "Nessun trade subito dopo una perdita", now: ch.length ? `${ch.length} trade` : "rispettato", target: "0 trade",
      progress: ch.length ? 1 : 0, kind: "limit", state: ch.length ? (ch.length > 2 ? "bad" : "warn") : "ok",
      note: ch.length ? `Risultato di quei trade: ${eur(pl(ch))}. Dopo una perdita: pausa e la domanda "lo farei se fossi a zero?".` : "Nessun revenge trade questo mese.",
    });
  }
  if (goals.noOverLimit) {
    const o = days.filter((d) => d.overLimit);
    out.push({
      key: "noOverLimit", group: "Disciplina del mese", label: "Mai oltre il limite giornaliero", now: o.length ? `${o.length} ${o.length === 1 ? "giorno" : "giorni"}` : "rispettato", target: "0 giorni",
      progress: o.length ? 1 : 0, kind: "limit", state: o.length ? "bad" : "ok",
      note: o.length ? `Perdita in quei giorni: ${eur(o.reduce((s, d) => s + d.pl, 0))}.` : `Limite giornaliero: ${set.dl}% del saldo di partenza.`,
    });
  }
  return out;
}

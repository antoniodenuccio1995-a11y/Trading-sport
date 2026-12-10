// Dati di prova dell'area creatore: 15 mesi di iscritti, prove, abbonamenti e pagamenti inventati.
// Sempre uguali a parità di giorno (generatore con seme fisso). Pacchetti e prezzi sono di esempio,
// non quelli decisi per la vendita; le email usano il dominio riservato example.com.
import { addDays, addMonths, monthOf, shiftMonth } from "./metrics";
import type { Channel, CreatorData, Customer, Interval, Payment, PlanDef, Sub, Cost } from "./types";

export const DEMO_PLANS: PlanDef[] = [
  { id: "base", label: "Base", month: 5, year: 50 },
  { id: "completo", label: "Completo", month: 9, year: 90 },
];
const DEMO_COSTS: [string, number][] = [["Database", 25], ["Dati con licenza", 20], ["Commercialista", 35], ["Dominio e privacy", 5]];

const FIRST = ["Marco", "Luca", "Andrea", "Giuseppe", "Francesco", "Alessandro", "Matteo", "Davide", "Simone", "Federico", "Lorenzo", "Stefano",
  "Roberto", "Paolo", "Giovanni", "Antonio", "Fabio", "Riccardo", "Daniele", "Michele", "Giulia", "Sara", "Martina", "Chiara", "Elena",
  "Valentina", "Alessia", "Francesca", "Nicola", "Emanuele", "Gabriele", "Tommaso", "Salvatore", "Vincenzo", "Claudio", "Mattia", "Pietro",
  "Filippo", "Diego", "Enrico"];
const INITIALS = "ABCDEFGLMNOPRSTVZ";
const CODES = ["CALCIO10", "STATS", "BOMBER", "TATTICA"];

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const fee = (amount: number) => Math.round((0.25 + 0.022 * amount) * 100) / 100;
const summer = (iso: string) => { const m = +iso.slice(5, 7); return m === 6 || m === 7; };

export function demoData(asOf: string, seed = 20261210): CreatorData {
  const rnd = mulberry32(seed);
  const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  const first = shiftMonth(monthOf(asOf), -14);
  const customers: Customer[] = [], subs: Sub[] = [], payments: Payment[] = [], costs: Cost[] = [];
  let nc = 0, ns = 0, np = 0;
  const pay = (s: Sub, date: string, status: Payment["status"], reason?: string) => {
    payments.push({ id: `p${++np}`, customer: s.customer, sub: s.id, date, amount: s.price, fee: status === "paid" ? fee(s.price) : 0, status, reason });
  };

  for (let k = 0; k < 15; k++) {
    const m = shiftMonth(first, k), mm = +m.slice(5, 7);
    for (const [label, amount] of DEMO_COSTS) costs.push({ month: m, label, amount });
    let regs = (40 + 110 * Math.pow(k / 14, 1.3)) * (0.85 + rnd() * 0.3);
    if (mm === 6 || mm === 7) regs *= 0.6; else if (mm === 8 || mm === 9) regs *= 1.3;
    const w: [Channel, number][] = [
      ["amici", 0.28], ["google", 0.05 + 0.25 * (k / 14)], ["social", 0.22],
      ["creator", k >= 4 ? 0.12 : 0], ["annunci", k >= 9 ? 0.1 : 0], ["diretto", 0.15],
    ];
    const tot = w.reduce((a, [, x]) => a + x, 0);
    const days = new Date(Date.UTC(+m.slice(0, 4), mm, 0)).getUTCDate();
    for (let i = 0; i < Math.round(regs); i++) {
      const joined = `${m}-${String(1 + Math.floor(rnd() * days)).padStart(2, "0")}`;
      if (joined > asOf) continue;
      let r = rnd() * tot, channel: Channel = "diretto";
      for (const [c, x] of w) { if ((r -= x) < 0) { channel = c; break; } }
      const name = pick(FIRST), ini = INITIALS[Math.floor(rnd() * INITIALS.length)];
      const c: Customer = { id: `c${++nc}`, name: `${name} ${ini}.`, email: `${name.toLowerCase()}.${ini.toLowerCase()}${nc}@example.com`, joined, channel };
      if (channel === "creator") c.code = pick(CODES);
      customers.push(c);

      // prova di 14 giorni (o acquisto diretto) per una parte degli iscritti
      const trialP = channel === "amici" ? 0.16 : channel === "creator" ? 0.14 : channel === "annunci" ? 0.09 : 0.11;
      const direct = rnd() < 0.03, trial = !direct && rnd() < trialP;
      if (!direct && !trial) continue;
      const start = addDays(joined, Math.floor(rnd() * 10));
      if (start > asOf) continue;
      const plan = rnd() < 0.3 ? DEMO_PLANS[1] : DEMO_PLANS[0];
      const mStart = +start.slice(5, 7);
      const interval: Interval = rnd() < (mStart === 8 || mStart === 9 ? 0.45 : 0.3) ? "year" : "month";
      const s: Sub = {
        id: `s${++ns}`, customer: c.id, plan: plan.id, interval, price: interval === "year" ? plan.year : plan.month,
        start, trialEnd: trial ? addDays(start, 14) : null, paidFrom: null, endedAt: null, pastDueFrom: null, pause: null,
      };
      subs.push(s);
      if (trial) {
        if (s.trialEnd! > asOf) continue; // prova in corso
        const conv = channel === "amici" ? 0.5 : channel === "annunci" ? 0.25 : 0.38;
        if (rnd() >= conv) { s.endedAt = s.trialEnd; s.endReason = "prova"; continue; }
      }
      // addebiti: il primo alla fine della prova, poi ogni mese o anno
      const bill0 = s.trialEnd ?? s.start;
      for (let n = 0; ; n++) {
        const d = addMonths(bill0, s.interval === "year" ? 12 * n : n);
        if (d > asOf) break;
        if (n > 0) {
          if (s.pause && d < s.pause.to) continue;
          const churn = s.interval === "year" ? 0.3 : summer(d) ? 0.17 : channel === "amici" ? 0.05 : 0.07;
          if (rnd() < churn) { s.endedAt = d; s.endReason = "disdetta"; break; }
          if (s.interval === "month" && summer(d) && !s.pause && rnd() < 0.08) { s.pause = { from: d, to: addMonths(d, 2) }; continue; }
        }
        // rinnovo: a volte il pagamento non riesce, poi due nuovi tentativi e stop dopo 15 giorni
        if (n > 0 && rnd() < 0.04) {
          pay(s, d, "failed", "carta rifiutata");
          const r1 = addDays(d, 3), r2 = addDays(d, 8), stop = addDays(d, 15);
          if (r1 > asOf) { s.pastDueFrom = d; break; }
          if (rnd() < 0.6) { pay(s, r1, "paid"); continue; }
          pay(s, r1, "failed", "fondi insufficienti");
          if (r2 > asOf) { s.pastDueFrom = d; break; }
          if (rnd() < 0.5) { pay(s, r2, "paid"); continue; }
          pay(s, r2, "failed", "carta scaduta");
          if (stop > asOf) { s.pastDueFrom = d; break; }
          s.endedAt = stop; s.endReason = "pagamento"; break;
        }
        pay(s, d, "paid");
        s.paidFrom ??= d;
        // recesso nei primi 14 giorni: rimborso
        if (n === 0 && rnd() < 0.02) {
          const back = addDays(d, 3);
          if (back <= asOf) { payments.push({ id: `p${++np}`, customer: c.id, sub: s.id, date: back, amount: s.price, fee: 0, status: "refunded", reason: "recesso" }); s.endedAt = back; s.endReason = "disdetta"; }
          break;
        }
      }
    }
  }
  // per mostrare la sezione: gli ultimi due rinnovi degli ultimi 9 giorni diventano pagamenti da recuperare
  const recent = payments.filter((p) => p.status === "paid" && p.date >= addDays(asOf, -9));
  let shown = 0;
  for (const p of recent.reverse()) {
    const s = subs.find((x) => x.id === p.sub)!;
    if (shown >= 2 || s.interval !== "month" || s.paidFrom === p.date || s.endedAt || s.pastDueFrom || s.pause) continue;
    p.status = "failed"; p.fee = 0; p.reason = "carta scaduta";
    s.pastDueFrom = p.date;
    shown++;
  }
  return { source: "demo", asOf, plans: DEMO_PLANS, customers, subs, payments, costs };
}

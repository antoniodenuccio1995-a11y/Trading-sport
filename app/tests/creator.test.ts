import { describe, expect, it } from "vitest";
import { demoData } from "../src/admin/demo";
import {
  addDays, addMonths, breakEven, channels, customerRows, dueList, effEnd, freeToPaid, isPastDue, isPaused, isPaying,
  monthEnd, monthReport, monthsOf, planMix, shiftMonth, trend, trialsEnding,
} from "../src/admin/metrics";
import type { CreatorData, Sub } from "../src/admin/types";

const sub = (x: Partial<Sub> & { id: string; customer: string }): Sub => ({
  plan: "a", interval: "month", price: 10, start: x.paidFrom ?? "2026-01-01", trialEnd: null, paidFrom: null, endedAt: null, pastDueFrom: null, pause: null, ...x,
});

// Caso costruito a mano: i numeri attesi sono contati qui sotto, riga per riga.
const DATA: CreatorData = {
  source: "demo", asOf: "2026-03-15",
  plans: [{ id: "a", label: "A", month: 10, year: 120 }],
  customers: [
    { id: "c1", name: "Uno", email: "1@example.com", joined: "2026-01-02", channel: "amici" },
    { id: "c2", name: "Due", email: "2@example.com", joined: "2026-01-05", channel: "google" },
    { id: "c3", name: "Tre", email: "3@example.com", joined: "2026-01-03", channel: "amici" },
    { id: "c4", name: "Quattro", email: "4@example.com", joined: "2026-01-20", channel: "social" },
    { id: "c5", name: "Cinque", email: "5@example.com", joined: "2026-01-10", channel: "google" },
    { id: "c6", name: "Sei", email: "6@example.com", joined: "2026-01-08", channel: "creator" },
    { id: "c7", name: "Sette", email: "7@example.com", joined: "2026-02-20", channel: "social" },
    { id: "c8", name: "Otto", email: "8@example.com", joined: "2026-02-21", channel: "diretto" },
  ],
  subs: [
    sub({ id: "s1", customer: "c1", start: "2026-01-05", trialEnd: "2026-01-19", paidFrom: "2026-01-19" }),
    sub({ id: "s2", customer: "c2", interval: "year", price: 120, paidFrom: "2026-02-10" }),
    sub({ id: "s3", customer: "c3", paidFrom: "2026-01-03", endedAt: "2026-02-03", endReason: "disdetta" }),
    sub({ id: "s4", customer: "c4", start: "2026-02-01", trialEnd: "2026-02-15", endedAt: "2026-02-15", endReason: "prova" }),
    sub({ id: "s5", customer: "c5", paidFrom: "2026-01-20", pastDueFrom: "2026-02-20" }),
    sub({ id: "s6", customer: "c6", paidFrom: "2026-01-10", pause: { from: "2026-02-10", to: "2026-04-10" } }),
    sub({ id: "s7", customer: "c7", start: "2026-02-25", trialEnd: "2026-03-11" }),
  ],
  payments: [
    { id: "p1", customer: "c3", sub: "s3", date: "2026-01-03", amount: 10, fee: 0.47, status: "paid" },
    { id: "p2", customer: "c1", sub: "s1", date: "2026-01-19", amount: 10, fee: 0.47, status: "paid" },
    { id: "p3", customer: "c5", sub: "s5", date: "2026-01-20", amount: 10, fee: 0.47, status: "paid" },
    { id: "p4", customer: "c6", sub: "s6", date: "2026-01-10", amount: 10, fee: 0.47, status: "paid" },
    { id: "p5", customer: "c3", sub: "s3", date: "2026-02-05", amount: 10, fee: 0, status: "refunded" },
    { id: "p6", customer: "c2", sub: "s2", date: "2026-02-10", amount: 120, fee: 2.89, status: "paid" },
    { id: "p7", customer: "c1", sub: "s1", date: "2026-02-19", amount: 10, fee: 0.47, status: "paid" },
    { id: "p8", customer: "c5", sub: "s5", date: "2026-02-20", amount: 10, fee: 0, status: "failed" },
    { id: "p9", customer: "c5", sub: "s5", date: "2026-02-23", amount: 10, fee: 0, status: "failed" },
  ],
  costs: [{ month: "2026-02", label: "Database", amount: 50 }, { month: "2026-02", label: "Dati", amount: 30 }],
};

describe("area creatore · date", () => {
  it("mesi e giorni", () => {
    expect(monthEnd("2026-02")).toBe("2026-02-28");
    expect(monthEnd("2028-02")).toBe("2028-02-29");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-11-15", 2)).toBe("2027-01-15");
    expect(addDays("2026-02-27", 3)).toBe("2026-03-02");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(effEnd("2026-03", "2026-03-15")).toBe("2026-03-15");
    expect(effEnd("2026-02", "2026-03-15")).toBe("2026-02-28");
  });
});

describe("area creatore · mese costruito a mano (febbraio 2026)", () => {
  const r = monthReport(DATA, "2026-02");
  it("paganti: inizio 4 (s1, s3, s5, s6), nuovi 1 (s2), persi 1 (s3), fine 4", () => {
    expect([r.startPaying, r.newPaying, r.lost, r.endPaying]).toEqual([4, 1, 1, 4]);
    expect(r.churn).toBe(0.25);
  });
  it("incasso ricorrente: annuale ÷ 12, la pausa non conta, il pagamento da recuperare sì", () => {
    expect(r.mrr).toBe(30); // s1 10 + s2 120/12 + s5 10 (s6 in pausa)
    expect(r.mrrPrev).toBe(40); // al 31 gennaio: s1, s3, s5, s6
    expect([r.paused, r.pastDue]).toEqual([1, 1]);
  });
  it("prove: una in corso (s7), una finita senza pagare (s4)", () => {
    expect([r.trialsNow, r.trialsEnded, r.trialsConverted, r.trialConv]).toEqual([1, 1, 0, 0]);
  });
  it("conti: incassato 130, rimborsi 10, commissioni 3,36, costi 80", () => {
    expect([r.cashIn, r.refunds, r.fees, r.costs, r.net]).toEqual([130, 10, 3.36, 80, 36.64]);
    // forfettario 5% sul 67% di (130 − 10), senza contributi
    expect(r.tax).toBe(4.02);
    expect(r.netAfterTax).toBe(32.62);
    // con Gestione Separata 24%: contributi 19,30, tasse 5% sul resto
    const g = monthReport(DATA, "2026-02", { rate: 5, coef: 67, inps: 24 });
    expect([g.inps, g.tax, g.netAfterTax]).toEqual([19.3, 3.06, 14.29]);
  });
  it("pareggio: costi ÷ guadagno medio di un abbonato", () => {
    const share = (0.47 * 5 + 2.89) / 170; // commissioni ÷ incassi degli ultimi 90 giorni
    const margin = 7.5 * (1 - share - 0.67 * 0.05);
    expect(breakEven(DATA, r)).toBe(Math.ceil(80 / margin));
    expect(breakEven(DATA, r)).toBe(12);
  });
  it("pagamenti da recuperare e prove in scadenza", () => {
    const due = dueList(DATA, "2026-02-28");
    expect(due.map((x) => [x.c.id, x.days, x.attempts, x.amount])).toEqual([["c5", 8, 2, 10]]);
    expect(trialsEnding(DATA, "2026-02-28", 7)).toEqual([]);
    expect(trialsEnding(DATA, "2026-02-28", 14).map((x) => [x.c.id, x.daysLeft])).toEqual([["c7", 11]]);
  });
  it("stato di ogni cliente", () => {
    const st = Object.fromEntries(customerRows(DATA, "2026-02-28").map((x) => [x.c.id, x.status]));
    expect(st).toEqual({ c1: "pagante", c2: "pagante", c3: "disdetto", c4: "prova scaduta", c5: "da recuperare", c6: "in pausa", c7: "in prova", c8: "gratuito" });
    const c3 = customerRows(DATA, "2026-02-28").find((x) => x.c.id === "c3")!;
    expect(c3.paid).toBe(0); // 10 pagati e 10 rimborsati
  });
  it("in un giorno passato non compaiono abbonamenti presi dopo", () => {
    // al 22 febbraio c7 è iscritto ma la prova parte il 25: è ancora gratuito, senza pacchetto
    const c7 = customerRows(DATA, "2026-02-22").find((x) => x.c.id === "c7")!;
    expect([c7.status, c7.planLabel, c7.sub]).toEqual(["gratuito", "—", null]);
    // al 31 gennaio c2 (paga dal 10 febbraio) è gratuito
    expect(customerRows(DATA, "2026-01-31").find((x) => x.c.id === "c2")!.status).toBe("gratuito");
  });
  it("pacchetti e canali", () => {
    expect(planMix(DATA, "2026-02-28").map((p) => [p.interval, p.n, p.mrr])).toEqual([["month", 3, 20], ["year", 1, 10]]);
    const ch = Object.fromEntries(channels(DATA, "2026-01-01", "2026-02-28").map((x) => [x.channel, [x.joined, x.paying]]));
    expect(ch).toEqual({ amici: [2, 2], google: [2, 2], social: [2, 0], creator: [1, 1], diretto: [1, 0] });
  });
  it("da gratuito a pagante: iscritti da 14 a 103 giorni prima", () => {
    // al 15 marzo: iscritti dal 2 dicembre al 1° marzo = tutti e 8; pagano c1, c2, c3, c5, c6
    expect(freeToPaid(DATA, "2026-03-15")).toEqual({ joined: 8, paying: 5, rate: 5 / 8 });
  });
  it("mesi con dati", () => {
    expect(monthsOf(DATA)).toEqual(["2026-01", "2026-02", "2026-03"]);
  });
});

describe("area creatore · dati di prova", () => {
  const asOf = "2026-12-10";
  const d = demoData(asOf);
  it("sono sempre uguali e non vanno oltre il giorno dei dati", () => {
    expect(demoData(asOf)).toEqual(d);
    expect(d.customers.every((c) => c.joined <= asOf && c.email.endsWith("@example.com"))).toBe(true);
    expect(d.payments.every((p) => p.date <= asOf)).toBe(true);
    expect(d.subs.every((s) => !s.endedAt || s.endedAt <= asOf)).toBe(true);
  });
  it("ogni mese: paganti a inizio + nuovi − persi = paganti a fine", () => {
    for (const r of trend(d, "2026-12", 15)) expect(r.startPaying + r.newPaying - r.lost).toBe(r.endPaying);
  });
  it("ricalcolo indipendente dei paganti e dell'incasso ricorrente", () => {
    const e = "2026-11-30";
    let n = 0, mrr = 0;
    for (const s of d.subs) {
      const ended = s.endedAt !== null && s.endedAt <= e;
      if (s.paidFrom === null || s.paidFrom > e || ended) continue;
      n++;
      const paused = s.pause !== null && s.pause.from <= e && e < s.pause.to;
      if (!paused) mrr += s.interval === "year" ? s.price / 12 : s.price;
    }
    const r = monthReport(d, "2026-11");
    expect(r.endPaying).toBe(n);
    expect(r.mrr).toBeCloseTo(mrr, 2);
  });
  it("chi paga regolarmente ha un pagamento riuscito nell'ultimo periodo", () => {
    for (const s of d.subs) {
      if (!isPaying(s, asOf) || isPaused(s, asOf) || isPastDue(s, asOf) || s.pause) continue;
      const days = s.interval === "year" ? 366 : 31;
      const ok = d.payments.some((p) => p.sub === s.id && p.status === "paid" && p.date > addDays(asOf, -days) && p.date <= asOf);
      expect(ok, s.id).toBe(true);
    }
  });
  it("numeri credibili per una prova", () => {
    const r = monthReport(d, "2026-12");
    expect(r.endPaying).toBeGreaterThan(30);
    expect(r.endPaying).toBeLessThan(400);
    expect(trend(d, "2026-12").length).toBe(12);
    expect(d.subs.some((s) => isPastDue(s, asOf)) || d.subs.some((s) => s.pastDueFrom)).toBe(true);
  });
});

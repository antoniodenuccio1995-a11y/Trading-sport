import { describe, expect, it } from "vitest";
import { evaluateGoals } from "../src/data/goals";
import type { Trade } from "../src/data/trades";

let seq = 0;
const t = (d: string, res: string, s = 10, q = 2, extra: Partial<Trade> = {}): Trade =>
  ({ id: 1_800_000_000_000 + ++seq * 60000, d, lg: "Serie A", m: `P${seq}`, mk: "1", side: "back", q, s, comm: 0, res, exitpl: null, ...extra });
const set = { cap: 100, pct: 2, dl: 10 };
const today = "2026-11-30"; // lunedì

describe("obiettivi", () => {
  it("risultato: mese in % del saldo a inizio mese, settimana in euro, traguardo di saldo", () => {
    seq = 0;
    // ottobre +10 (saldo 110 a inizio novembre); novembre +20, di cui oggi +10
    const l = [t("2026-10-10", "won"), t("2026-11-10", "won"), t("2026-11-30", "won")];
    const r = evaluateGoals(l, set, { month: { v: 10, unit: "pct" }, week: { v: 20, unit: "eur" }, balance: 200 }, today);
    const by = Object.fromEntries(r.map((x) => [x.key, x]));
    expect(by.month.state).toBe("done"); // +20 su un obiettivo di 11 € (10% di 110)
    expect(by.month.target).toContain("11,00 €");
    expect(by.week.progress).toBeCloseTo(0.5, 6);
    expect(by.balance.progress).toBeCloseTo(30 / 100, 6);
  });
  it("protezione: limite del mese usato e calo dal massimo", () => {
    seq = 0;
    const l = [t("2026-10-05", "won", 20), t("2026-11-03", "lost", 12), t("2026-11-04", "lost", 3)];
    const r = evaluateGoals(l, set, { monthStop: { v: 15, unit: "eur" }, maxDD: 10 }, today);
    const by = Object.fromEntries(r.map((x) => [x.key, x]));
    expect(by.monthStop.progress).toBe(1);
    expect(by.monthStop.state).toBe("bad");
    // massimo 120, ora 105: calo del 12,5% oltre il 10%
    expect(by.maxDD.state).toBe("bad");
  });
  it("qualità con pochi dati e disciplina del mese", () => {
    seq = 0;
    const l = [t("2026-11-10", "lost"), t("2026-11-10", "won", 20), t("2026-11-10", "won"), t("2026-11-10", "lost"), t("2026-11-11", "won")];
    const r = evaluateGoals(l, set, { winRate: 50, maxTradesDay: 3, noChase: true, noOverLimit: true }, today);
    const by = Object.fromEntries(r.map((x) => [x.key, x]));
    expect(by.winRate.state).toBe("done"); // 3 vinti su 5
    expect(by.maxTradesDay.state).toBe("bad"); // 4 trade il 10/11
    expect(by.noChase.now).toBe("1 trade"); // il secondo trade del 10/11 dopo la perdita
    expect(by.noOverLimit.state).toBe("ok");
    expect(evaluateGoals(l.slice(0, 3), set, { winRate: 50 }, today)[0].state).toBe("few");
  });
  it("nessun obiettivo, nessuna riga; i simulati non contano", () => {
    seq = 0;
    expect(evaluateGoals([t("2026-11-10", "won")], set, {}, today)).toEqual([]);
    const r = evaluateGoals([t("2026-11-10", "won", 10, 2, { sim: 1 })], set, { week: { v: 5, unit: "eur" }, month: { v: 5, unit: "eur" } }, today);
    expect(r.find((x) => x.key === "month")!.now).toBe("0,00 €");
  });
});

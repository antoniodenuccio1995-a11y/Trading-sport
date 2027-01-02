import { describe, expect, it } from "vitest";
import { discipline } from "../src/data/control";
import { tradePL, type Trade } from "../src/data/personal";
import { cleanPlan, exitPL, hasPlan, planClosed, planLine, planProblem, planToAnswer } from "../src/data/plan";
import { DEFAULT_SETTINGS, tradesCsv } from "../src/data/trades";

const t = (o: Partial<Trade> = {}): Trade => ({ id: 1, d: "2026-12-01", lg: "Serie A", m: "A – B", mk: "Over 2,5", side: "back", q: 2.5, s: 10, comm: 5, res: "open", exitpl: null, ...o });

describe("piano di uscita", () => {
  it("euro all'uscita: ricalcolo con le due scommesse, esito per esito", () => {
    for (const [side, q, out] of [["back", 2.5, 1.8], ["back", 2.5, 3.4], ["lay", 2.5, 3.4], ["lay", 2.5, 1.8]] as const) {
      const s = 10, hedge = (s * q) / out;
      // back: punto s a q, banco `hedge` a `out`; lay: banco s a q, punto `hedge` a `out`
      const sign = side === "back" ? 1 : -1;
      const wins = sign * (s * (q - 1) - hedge * (out - 1)), loses = sign * (hedge - s);
      expect(wins).toBeCloseTo(loses, 10); // stesso risultato comunque vada
      expect(exitPL(t({ side, q, s }), out)).toBeCloseTo(wins > 0 ? wins * 0.95 : wins, 10);
    }
  });
  it("lo stop costa meno della perdita piena, l'obiettivo rende", () => {
    const x = t();
    expect(exitPL(x, 1.8)!).toBeGreaterThan(0);
    expect(exitPL(x, 3.4)!).toBeGreaterThan(tradePL({ ...x, res: "lost" })!);
    expect(exitPL(x, 2.5)).toBe(0); expect(exitPL(x, null)).toBeNull(); expect(exitPL(t({ q: 0 }), 2)).toBeNull();
  });
  it("avvisa se obiettivo o stop sono dalla parte sbagliata", () => {
    expect(planProblem(t({ plan: { t: 1.8, s: 3.4 } }))).toBeNull();
    expect(planProblem(t({ plan: { t: 3 } }))).toContain("sotto 2,50"); expect(planProblem(t({ plan: { s: 2 } }))).toContain("sopra 2,50");
    expect(planProblem(t({ side: "lay", plan: { t: 3.4, s: 1.8 } }))).toBeNull();
    expect(planProblem(t({ side: "lay", plan: { t: 1.8 } }))).toContain("sopra 2,50"); expect(planProblem(t({ side: "lay", plan: { s: 3 } }))).toContain("sotto 2,50");
  });
  it("testo breve e pulizia dei campi vuoti", () => {
    expect(planLine({ t: 1.8, s: 3.4, m: 70 })).toBe("obiettivo 1,80 · stop 3,40 · fuori entro il 70'");
    expect(planLine({ m: 80 })).toBe("fuori entro l'80'"); expect(planLine({ m: 0 })).toBe("fuori prima del via");
    expect(cleanPlan({ t: null, s: 0, m: null })).toBeUndefined(); expect(cleanPlan({ t: 1.8, s: null, m: 0 })).toEqual({ t: 1.8, m: 0 });
    expect(hasPlan(t())).toBe(false); expect(hasPlan(t({ plan: { m: 0 } }))).toBe(true);
  });
  it("la domanda arriva solo a trade chiuso, una volta, mai sui rimborsi", () => {
    const plan = { t: 1.8 };
    expect(planToAnswer(t({ plan }))).toBe(false); expect(planToAnswer(t({ plan, res: "won" }))).toBe(true);
    expect(planToAnswer(t({ plan, res: "exit" }))).toBe(false); expect(planToAnswer(t({ plan, res: "exit", exitpl: -3 }))).toBe(true);
    expect(planToAnswer(t({ plan, res: "won", kept: 0 }))).toBe(false); expect(planClosed(t({ plan, res: "void" }))).toBe(false); expect(planToAnswer(t({ res: "won" }))).toBe(false);
  });
  it("confronto nella Disciplina: ogni trade in un gruppo solo", () => {
    const plan = { s: 3.4 };
    const l = [t({ id: 1, plan, kept: 1, res: "won" }), t({ id: 2, plan, kept: 1, res: "exit", exitpl: -2 }), t({ id: 3, plan, kept: 0, res: "lost" }), t({ id: 4, res: "lost" }), t({ id: 5, plan, res: "won" }), t({ id: 6, res: "void" }), t({ id: 7, plan })];
    const d = discipline(l, DEFAULT_SETTINGS);
    expect([d.planKept.closed, d.planBroken.closed, d.noPlan.closed]).toEqual([2, 1, 1]);
    expect(d.planKept.pl).toBeCloseTo(10 * 1.5 * 0.95 - 2, 10); expect(d.planBroken.pl).toBe(-10); expect(d.noPlan.pl).toBe(-10);
  });
  it("esportazione: le colonne del piano", () => {
    const [head, a, b] = tradesCsv([t({ plan: { t: 1.8, m: 70 }, kept: 1, res: "won" }), t({ id: 2 })]).split("\r\n").map((r) => r.split(";"));
    expect(head.slice(-7, -3)).toEqual(['"piano_obiettivo"', '"piano_stop"', '"piano_minuto"', '"piano_seguito"']);
    expect(a.slice(-7, -3)).toEqual(['"1,8"', '""', '"70"', '"sì"']); expect(b.slice(-7, -3)).toEqual(['""', '""', '""', '""']); expect(a).toHaveLength(head.length);
  });
});

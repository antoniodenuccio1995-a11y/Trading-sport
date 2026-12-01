import { describe, expect, it } from "vitest";
import { byWeekday, capital, chaseFlags, dailyRows, discipline, periods, todayStatus } from "../src/data/control";
import type { Trade } from "../src/data/trades";

let seq = 0;
// t(giorno, risultato, stake, quota, lato): id crescente = ordine di inserimento (1 minuto l'uno dall'altro)
const t = (d: string, res: string, s = 10, q = 2, side: "back" | "lay" = "back"): Trade =>
  ({ id: 1_800_000_000_000 + ++seq * 60000, d, lg: "Serie A", m: `P${seq}`, mk: "1", side, q, s, comm: 0, res, exitpl: null });
const set = { cap: 100, pct: 2, dl: 10 };

describe("control room", () => {
  it("segnala i trade aperti subito dopo una perdita e con più rischio", () => {
    seq = 0;
    const l = [t("2026-11-28", "lost"), t("2026-11-28", "won", 20), t("2026-11-28", "won"), t("2026-11-29", "won")];
    const f = chaseFlags(l);
    expect(l.map((x) => f.get(x.id))).toEqual([
      { afterLoss: false, up: false }, { afterLoss: true, up: true }, { afterLoss: false, up: false }, { afterLoss: false, up: false },
    ]);
  });
  it("giorni: risultato, cumulato, limite superato", () => {
    seq = 0;
    const l = [t("2026-11-27", "lost", 6), t("2026-11-27", "lost", 6), t("2026-11-28", "won", 10, 1.5), t("2026-11-28", "open")];
    const d = dailyRows(l, set);
    expect(d.map((x) => [x.d, x.n, x.closed, x.won, x.lost, x.pl, x.cum, x.overLimit, x.afterLoss])).toEqual([
      ["2026-11-27", 2, 2, 0, 2, -12, -12, true, 1], ["2026-11-28", 2, 1, 1, 0, 5, -7, false, 0],
    ]);
  });
  it("disciplina: serie, giorni oltre il limite, trade dopo una perdita a confronto con gli altri", () => {
    seq = 0;
    const l = [t("2026-11-27", "lost"), t("2026-11-27", "lost", 15), t("2026-11-27", "won"), t("2026-11-28", "won"), t("2026-11-28", "lost")];
    const x = discipline(l, set);
    expect([x.afterLoss.n, x.afterLoss.pl, x.afterLossUp.n, x.others.n, x.others.pl]).toEqual([2, -5, 1, 3, -10]);
    expect([x.overLimitDays, x.overLimitPL]).toEqual([1, -15]);
    expect(x.streakNow).toEqual({ kind: "lost", n: 1 });
    expect([x.maxLoseStreak, x.maxWinStreak]).toEqual([2, 2]);
  });
  it("oggi: semaforo del limite giornaliero e pausa dopo una perdita", () => {
    seq = 0;
    expect(todayStatus([t("2026-11-30", "lost", 7)], set, "2026-11-30")).toMatchObject({ pl: -7, left: 3, light: "warn", lastLoss: true });
    expect(todayStatus([t("2026-11-30", "lost", 7), t("2026-11-30", "lost", 3)], set, "2026-11-30").light).toBe("stop");
    expect(todayStatus([t("2026-11-30", "won")], set, "2026-11-30")).toMatchObject({ light: "ok", lastLoss: false, left: 10 });
  });
  it("settimana, mese, giorni della settimana e capitale", () => {
    seq = 0;
    // 30/11/2026 è lunedì
    const l = [t("2026-11-29", "won"), t("2026-11-30", "lost"), t("2026-10-05", "won")];
    const p = periods(l, "2026-11-30");
    expect([p.week.pl, p.month.pl, p.year.pl]).toEqual([-10, 0, 10]);
    const w = byWeekday(l);
    expect([w[0].n, w[0].pl, w[6].pl]).toEqual([2, 0, 10]);
    expect(capital(l, set)).toEqual({ now: 110, peak: 120, fromPeak: -10 });
  });
});

describe("saldo di partenza", () => {
  it("conta solo i trade reali dal giorno scelto; senza data tutti", async () => {
    const { currentBalance, balanceTrades } = await import("../src/data/trades");
    seq = 0;
    const l = [t("2026-11-01", "won"), t("2026-11-10", "lost"), { ...t("2026-11-12", "won"), sim: 1 }, t("2026-11-20", "won", 5)];
    expect(currentBalance(l, { cap: 100, pct: 2, dl: 10 })).toBe(105);
    expect(currentBalance(l, { cap: 250, pct: 2, dl: 10, from: "2026-11-10" })).toBe(245);
    expect(balanceTrades(l, { cap: 250, pct: 2, dl: 10, from: "2026-11-10" }).length).toBe(2);
    expect(capital(l.filter((x) => !x.sim), { cap: 250, pct: 2, dl: 10, from: "2026-11-10" })).toEqual({ now: 245, peak: 250, fromPeak: -5 });
  });
});

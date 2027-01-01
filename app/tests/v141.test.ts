// 1.41: un mercato scelto a partita in corso (stima prima e adesso, da qui in poi, pro e contro) e i mercati dei due tempi.
import { describe, expect, it } from "vitest";
import { MARKETS, MARKET_GROUPS, selectionWon } from "../src/data/trades";
import type { Match } from "../src/data/types";
import { FACTOR } from "../src/stats/factors";
import { halfProbabilities, liveProbabilities } from "../src/stats/live";
import { ahead, chancesAt, chancesBefore, decided, liveProCon, tableKey } from "../src/stats/liveMarkets";
import { LIVE_TABLES } from "../src/stats/liveTables";

const g = { lh: 1.6, la: 1.1 };
const at = (min: number, h: number, a: number, second: number | null = 0) => ({ min, h, a, second });

describe("mercati divisi come sull'exchange", () => {
  it("ogni mercato sta in un gruppo solo", () => {
    const all = MARKET_GROUPS.flatMap((x) => x.keys);
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual(MARKETS.map((m) => m.key).sort());
  });
  it("esito dei mercati del 1° tempo", () => {
    const m = { fh: 2, fa: 2, hh: 2, ha: 1 } as Match;
    expect(["1h1", "Xh1", "2h1", "o25h1", "u25h1", "u15h1", "u05", "o05h2"].map((k) => selectionWon(k, m))).toEqual([true, false, false, true, false, false, false, true]);
    expect(selectionWon("1h1", { ...m, hh: null, ha: null } as Match)).toBe(null);
  });
});

describe("stima nei due tempi", () => {
  it("ogni mercato e il suo contrario fanno 100%, e gli esiti anche", () => {
    for (const st of [at(1, 1, 0), at(20, 0, 0), at(33, 1, 1)]) {
      const p = chancesAt(g, st);
      for (const k of ["05", "15", "25", "35", "45"]) expect(p(`o${k}`)! + p(`u${k}`)!).toBeCloseTo(1, 9);
      for (const k of ["05", "15", "25"]) expect(p(`o${k}h1`)! + p(`u${k}h1`)!).toBeCloseTo(1, 9);
      expect(p("o05h2")! + p("u05h2")!).toBeCloseTo(1, 9);
      expect(p("1h1")! + p("Xh1")! + p("2h1")!).toBeCloseTo(1, 6);
    }
  });
  it("gol al 1': Under 1,5 del 1° tempo scende, e più passa il tempo più risale", () => {
    const before = chancesBefore(g)("u15h1")!, now = chancesAt(g, at(1, 1, 0))("u15h1")!;
    expect(now).toBeLessThan(before);
    const later = [10, 20, 30, 40].map((m) => chancesAt(g, at(m, 1, 0))("u15h1")!);
    expect(later).toEqual([...later].sort((a, b) => a - b));
    expect(chancesAt(g, at(5, 2, 0))("u15h1")).toBeCloseTo(0, 9);
  });
  it("il 1° tempo non supera mai la partita intera, e dal 45' non c'è più", () => {
    const st = at(12, 0, 0), h = halfProbabilities(g.lh, g.la, st), f = liveProbabilities(g.lh, g.la, st);
    for (const k of [0, 1, 2]) expect(h.ht!.over[k]).toBeLessThan(f.over[k]);
    for (const k of ["o15h1", "u15h1", "1h1"]) expect(chancesAt(g, at(45, 1, 0))(k)).toBe(null);
  });
  it("2° tempo: segnato è sicuro, e senza i minuti dei gol non si dice", () => {
    expect(chancesAt(g, at(60, 1, 0, 1))("o05h2")).toBe(1);
    expect(chancesAt(g, at(60, 1, 0, 0))("o05h2")).toBeCloseTo(liveProbabilities(g.lh, g.la, at(60, 1, 0)).more, 2);
    expect(chancesAt(g, at(60, 1, 0, null))("o05h2")).toBe(null);
  });
  it("deciso solo quando non c'è più niente da dire", () => {
    expect([0, 0.004, 0.006, 0.994, 0.996, 1].map(decided)).toEqual([true, true, false, false, true, true]);
  });
});

describe("da qui in poi", () => {
  it("sul punteggio fermo usa i minuti davanti, e il gol cambia il punteggio", () => {
    const a = ahead("u25", g, at(50, 1, 0));
    expect(a.stay.map((s) => s.t)).toEqual([60, 75, 85]);
    expect(a.stay.map((s) => s.p)).toEqual([...a.stay.map((s) => s.p)].sort((x, y) => x - y));
    expect(a.goal.map((x) => [x.h, x.a])).toEqual([[2, 0], [1, 1]]);
    for (const x of a.goal) expect(x.p).toBeCloseTo(chancesAt(g, at(50, x.h, x.a))("u25")!, 9);
  });
});

describe("pro e contro con il punteggio di adesso", () => {
  it("sceglie la misura giusta per mercato, punteggio e minuto", () => {
    expect(tableKey("u15h1", at(1, 1, 0))).toEqual({ k: "h11", at: 10, neg: true });
    expect(tableKey("o25", at(67, 1, 1))).toEqual({ k: "g21", at: 60, neg: false });
    expect(tableKey("2", at(50, 0, 1))).toEqual({ k: "2m", at: 45, neg: false });
    expect(tableKey("gg", at(30, 0, 1))).toEqual({ k: "bh", at: 25, neg: false });
    for (const [k, st] of [["o15", at(30, 1, 1)], ["gg", at(30, 1, 1)], ["u15h1", at(45, 1, 0)], ["1", at(30, 3, 0)]] as const) expect(tableKey(k, st)).toBe(null);
  });
  it("le tabelle hanno numeri in ordine e statistiche con un nome", () => {
    expect(Object.keys(LIVE_TABLES).length).toBeGreaterThan(150);
    for (const [k, [n, avg, rows]] of Object.entries(LIVE_TABLES)) {
      expect(n, k).toBeGreaterThanOrEqual(1500); expect(avg).toBeGreaterThan(4.9); expect(avg).toBeLessThan(95.1);
      if (rows) for (const r of rows.split(";")) {
        const [f, lo, hi, pLo, pHi] = r.split(" ");
        expect(FACTOR, `${k} ${f}`).toHaveProperty(f); expect(Number(lo)).toBeLessThan(Number(hi)); expect(Math.abs(Number(pHi) - Number(pLo))).toBeGreaterThanOrEqual(2.9);
      }
    }
  });
  it("un pro riesce sempre più della media e un contro meno: con la X conta solo la favorita forte, non quella debole", () => {
    const low = liveProCon("X", "back", at(10, 0, 0), { m1: 0.1 })!, high = liveProCon("X", "back", at(10, 0, 0), { m1: 0.9 })!;
    expect([low.pro.length, low.con.length, low.mid.map((f) => f.k)]).toEqual([0, 0, ["m1"]]);
    expect(high.con.map((f) => f.k)).toEqual(["m1"]);
    for (const [key, [, avg, rows]] of Object.entries(LIVE_TABLES)) for (const r of rows ? rows.split(";") : []) for (const i of [1, 2]) {
      const c = r.split(" "), v = { [c[0]]: Number(c[i]) }, [mk, st] = key[0] === "X" && !key.startsWith("Xh") ? ["X", at(Number(key.split("@")[1]), key[1] === "p" ? 1 : 0, key[1] === "m" ? 1 : 0)] as const : ["", null] as const;
      if (!st) continue;
      const p = liveProCon(mk, "back", st, v)!;
      for (const f of p.pro) expect(f.p!).toBeGreaterThan(avg);
      for (const f of p.con) expect(f.p!).toBeLessThan(avg);
    }
  });
  it("il contrario scambia pro e contro: Over e Under, back e lay", () => {
    const st = at(1, 1, 0), v = { mo25: 0.7, sot: 12, gt: 3.6, lgGt: 3.1 };
    const o = liveProCon("o15h1", "back", st, v)!, u = liveProCon("u15h1", "back", st, v)!, lay = liveProCon("u15h1", "lay", st, v)!;
    expect(o.pro.length).toBeGreaterThan(0);
    expect(u.con.map((f) => f.k)).toEqual(o.pro.map((f) => f.k));
    expect(lay.pro.map((f) => [f.k, f.p])).toEqual(o.pro.map((f) => [f.k, f.p]));
    expect(o.avg + u.avg).toBeCloseTo(100, 6);
    expect(o.pro[0].p! + u.con[0].p!).toBeCloseTo(100, 6);
  });
});

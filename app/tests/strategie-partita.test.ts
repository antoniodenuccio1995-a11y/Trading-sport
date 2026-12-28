import { describe, expect, it } from "vitest";
import type { Match } from "../src/data/types";
import { fitOf, matchStrategies } from "../src/stats/matchStrategies";
import { ruleDef, STRATS, type Rule } from "../src/stats/strategies";

let id = 0;
const m = (fh: number | null, fa: number | null, o: Partial<Match> = {}): Match => ({
  i: 0, id: ++id, lg: "I1", s: "2024/25", d: id, ko: null, h: 1, a: 2, fh, fa, hh: null, ha: null,
  shh: null, sha: null, soh: null, soa: null, coh: null, coa: null, yeh: null, yea: null, reh: null, rea: null,
  oh: null, od: null, oa: null, oo: null, ou: null, ch: null, cd: null, ca: null, co: null, cu: null, bh: null, bd: null, ba: null, gm: null, ...o,
});

// ricalcolo indipendente, a mano, del rendimento del back Over 2,5 su una lista
const overRoi = (l: Match[]) => {
  const xs = l.filter((x) => x.fh !== null && x.co && x.co > 1).map((x) => (x.fh! + x.fa! >= 3 ? x.co! - 1 : -1));
  return { n: xs.length, roi: (100 * xs.reduce((a, b) => a + b, 0)) / xs.length };
};

describe("strategie su una partita", () => {
  // archivio: squadra 1 in casa, squadra 2 in trasferta, altre squadre; quote 1 e 2 diverse per la fascia
  const past = [
    m(2, 1, { h: 1, a: 3, ch: 1.4, ca: 6, co: 1.8 }),   // casa 1, simile (fav casa ≤1,49)
    m(0, 0, { h: 1, a: 4, ch: 2.1, ca: 3.4, co: 2 }),   // casa 1, non simile (fascia 2,00–2,49)
    m(3, 2, { h: 5, a: 2, ch: 1.3, ca: 9, co: 1.6 }),   // trasferta 2, simile
    m(1, 0, { h: 6, a: 7, ch: 1.45, ca: 7, co: 1.9 }),  // simile, altre squadre
    m(1, 1, { h: 6, a: 7, ch: 1.45, ca: 7, co: 1.9, lg: "E0" }), // altro campionato: fuori dai simili
    m(2, 2, { h: 2, a: 1, ch: 1.4, ca: 6, co: 1.7 }),   // 2 in casa e 1 fuori: né casa di 1 né trasferta di 2
  ];
  const today = m(null, null, { h: 1, a: 2, oh: 1.42, oa: 7.5, od: 4.2, oo: 1.75, ou: 2.1 });
  const later = m(4, 0, { h: 1, a: 2, ch: 1.4, ca: 7, co: 1.5, d: today.d + 10 }); // dopo: mai contata
  const all = [...past, today, later];
  const r = matchStrategies(today, all, { commission: 5 });
  const over = r.list.find((x) => x.def.id === "over25")!;

  it("gruppi: simili, squadra di casa in casa, ospite in trasferta, solo partite prima", () => {
    expect(r.nSim).toBe(4);   // 1ª, 3ª, 4ª, 6ª (stesso campionato e fascia)
    expect(r.nHome).toBe(2);
    expect(r.nAway).toBe(1);
  });
  it("Over 2,5: numeri uguali al ricalcolo a mano", () => {
    const sim = [past[0], past[2], past[3], past[5]], home = [past[0], past[1]], away = [past[2]];
    for (const [got, l] of [[over.sim, sim], [over.home, home], [over.away, away]] as const) {
      const e = overRoi(l);
      expect(got.n).toBe(e.n);
      expect(got.roi).toBeCloseTo(e.roi, 9);
    }
    // simili: +0,8, +0,6, −1, +0,7 = +1,1 su 4
    expect(over.sim.roi).toBeCloseTo(27.5, 9);
  });
  it("quota di oggi: vincita con 1 di rischio e rendimento atteso con la % delle simili", () => {
    expect(over.fit).toBe("yes");
    expect(over.nowOdds).toBe(1.75);
    expect(over.ifWin).toBeCloseTo(0.75);
    // vincente 3 su 4 alla quota 1,75: 0,75·0,75 − 0,25 = +0,3125
    expect(over.ev).toBeCloseTo(31.25, 9);
    expect(over.evMargin).toBeCloseTo(100 * 1.75 * 1.96 * Math.sqrt((0.75 * 0.25) / 4), 9);
  });
  it("chi si applica e chi no", () => {
    const by = (k: string) => r.list.find((x) => x.def.id === k)!;
    expect(by("homeFav").fit).toBe("yes");                 // quota 1 1,42
    expect(by("drawEven").fit).toBe("no");                  // c'è una favorita
    expect(by("layDrawLive").fit).toBe("live");
    expect(r.list.map((x) => x.fit)).toEqual([...r.list.map((x) => x.fit)].sort((a, b) => ["yes", "live", "no"].indexOf(a) - ["yes", "live", "no"].indexOf(b)));
    // lay del pareggio: senza Betfair usa la quota media del pareggio
    expect(by("layDrawPre").nowOdds).toBe(4.2);
    expect(by("layDrawPre").ifWin).toBeCloseTo(0.95 / 3.2);
  });
  it("strategie tue: campionato e fascia della favorita", () => {
    const base: Rule = { id: "x", name: "Mia", when: "pre", minute: 65, score: "any", favSide: "any", favMin: null, favMax: null, league: "all", side: "back", market: "fav", line: 2.5 };
    expect(fitOf(ruleDef(base), today).fit).toBe("yes");
    expect(fitOf(ruleDef({ ...base, league: "E0" }), today).fit).toBe("no");
    expect(fitOf(ruleDef({ ...base, favMin: 1.5 }), today).why).toContain("sotto 1,50");
    expect(fitOf(ruleDef({ ...base, favSide: "a" }), today).fit).toBe("no");
    expect(fitOf(ruleDef({ ...base, when: "live", minute: 70, market: "more" }), today).fit).toBe("live");
    const mine = matchStrategies(today, all, { commission: 5, rules: [base] }).list.find((x) => x.def.id === "mia-x")!;
    expect(mine.nowOdds).toBe(1.42);
    // simili, back della favorita (casa): 2-1 vince a 1,4, 3-2 vince a 1,3, 1-0 vince a 1,45, 2-2 perde
    expect(mine.sim.roi).toBeCloseTo((100 * (0.4 + 0.3 + 0.45 - 1)) / 4, 9);
  });
  it("Over 2,5 di una tua strategia con un'altra linea: nessuna quota di oggi", () => {
    const r2: Rule = { id: "y", name: "", when: "pre", minute: 65, score: "any", favSide: "any", favMin: null, favMax: null, league: "all", side: "back", market: "over", line: 1.5 };
    const x = matchStrategies(today, all, { commission: 5, rules: [r2] }).list.find((y) => y.def.id === "mia-y")!;
    expect(x.nowOdds).toBeNull();
  });
  it("le strategie pronte ci sono tutte", () => {
    expect(STRATS.every((d) => r.list.some((x) => x.def.id === d.id))).toBe(true);
  });
});

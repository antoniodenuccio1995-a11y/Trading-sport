import { describe, expect, it } from "vitest";
import type { Match } from "../src/data/types";
import { breakEven, entry, roiAt, runStrategy, STRATS, unitProfit, type Filters, type StratId } from "../src/stats/strategies";

let id = 0;
const m = (fh: number, fa: number, o: Partial<Match> = {}): Match => ({
  i: 0, id: ++id, lg: "I1", s: "2024/25", d: id, ko: null, h: 1, a: 2, fh, fa, hh: null, ha: null,
  shh: null, sha: null, soh: null, soa: null, coh: null, coa: null, yeh: null, yea: null, reh: null, rea: null,
  oh: null, od: null, oa: null, oo: null, ou: null, ch: null, cd: null, ca: null, co: null, cu: null, bh: null, bd: null, ba: null, gm: null, ...o,
});
const F: Filters = { league: "all", fav: "all", minute: 65, onlyNil: false, commission: 5 };
const def = (x: StratId) => STRATS.find((s) => s.id === x)!;

describe("conti di base", () => {
  it("profitto con 1 di rischio", () => {
    expect(unitProfit("back", 2, true, 0)).toBeCloseTo(1);
    expect(unitProfit("back", 2, true, 5)).toBeCloseTo(0.95);
    expect(unitProfit("back", 2, false, 5)).toBe(-1);
    // lay a 3,00 con 1 di responsabilità: puntata 0,50, vincita 0,50 meno il 5%
    expect(unitProfit("lay", 3, true, 5)).toBeCloseTo(0.475);
    expect(unitProfit("lay", 3, false, 5)).toBe(-1);
  });
  it("quota di pareggio: a quella quota il rendimento è zero", () => {
    for (const p of [0.3, 0.5, 0.72]) for (const side of ["back", "lay"] as const) {
      const q = breakEven(side, p, 5)!;
      expect(roiAt(side, q, p, 5)).toBeCloseTo(0, 9);
    }
    // lay vincente nel 50% con il 5%: si va in pari bancando a 1,95
    expect(breakEven("lay", 0.5, 5)).toBeCloseTo(1.95);
    // back vincente nel 50% senza commissione: serve quota 2,00
    expect(breakEven("back", 0.5, 0)).toBeCloseTo(2);
  });
});

describe("prima della partita", () => {
  it("Over 2,5: rendimento, calo massimo e stagioni contati a mano", () => {
    const l = [m(2, 1, { co: 2 }), m(0, 0, { co: 2 }), m(1, 0, { co: 2 }), m(3, 1, { co: 1.5, s: "2025/26" }), m(1, 1, { co: null })];
    const r = runStrategy(def("over25"), l, F);
    // +1, −1, −1, +0,5 (bookmaker: nessuna commissione) = −0,5 su 4
    expect(r.n).toBe(4);
    expect(r.units).toBeCloseTo(-0.5);
    expect(r.roi).toBeCloseTo(-12.5);
    expect(r.maxDD).toBeCloseTo(2);
    expect(r.lossRun).toBe(2);
    expect(r.seasons.map((s) => [s.season, s.n, s.roi])).toEqual([["2024/25", 3, -100 / 3], ["2025/26", 1, 50]]);
    expect(r.trust).toBe("few");
    expect(r.avgOdds).toBeCloseTo(1.875);
  });
  it("lay del pareggio con la commissione dell'exchange", () => {
    const l = [m(1, 0, { bd: 3 }), m(1, 1, { bd: 3 })];
    const r = runStrategy(def("layDrawPre"), l, F);
    expect(r.units).toBeCloseTo(0.475 - 1);
  });
  it("filtri: favorita in casa fino a 1,80 e fascia della favorita", () => {
    expect(entry(def("homeFav"), m(1, 0, { ch: 1.8, ca: 4 }), F)?.win).toBe(true);
    expect(entry(def("homeFav"), m(1, 0, { ch: 1.81, ca: 4 }), F)).toBeNull();
    expect(entry(def("over25"), m(3, 0, { co: 1.9, ch: 1.5, ca: 6 }), { ...F, fav: "strong" })).not.toBeNull();
    expect(entry(def("over25"), m(3, 0, { co: 1.9, ch: 2.5, ca: 2.8 }), { ...F, fav: "strong" })).toBeNull();
    expect(entry(def("over25"), m(3, 0, { co: 1.9 }), { ...F, league: "E0" })).toBeNull();
  });
});

describe("in diretta (dai minuti dei gol)", () => {
  it("lay del pareggio al 65': parità al 65' e risultato finale", () => {
    const L = def("layDrawLive");
    // 1-1 al 65', poi gol all'80': vincente
    expect(entry(L, m(2, 1, { hh: 1, ha: 1, gm: "10h,30a,80h" }), F)?.win).toBe(true);
    // 1-1 al 65' e resta così: perdente
    expect(entry(L, m(1, 1, { hh: 1, ha: 0, gm: "10h,50a" }), F)?.win).toBe(false);
    // 1-0 al 65': non si entra
    expect(entry(L, m(1, 1, { hh: 1, ha: 0, gm: "10h,70a" }), F)).toBeNull();
    // 0-0: si entra, e con "solo 0-0" il 1-1 resta fuori
    expect(entry(L, m(0, 0, { hh: 0, ha: 0, gm: "" }), F)?.win).toBe(false);
    expect(entry(L, m(2, 1, { hh: 1, ha: 1, gm: "10h,30a,80h" }), { ...F, onlyNil: true })).toBeNull();
    // gol al 45+2 (scritto 47) nel primo tempo: conta prima dell'entrata anche al 46'
    expect(entry(L, m(1, 0, { hh: 1, ha: 0, gm: "47h" }), { ...F, minute: 46 })).toBeNull();
    // senza minuti: fuori
    expect(entry(L, m(1, 0, { gm: null }), F)).toBeNull();
  });
  it("percentuale, quota di pareggio e gol dopo l'entrata", () => {
    const l = [m(2, 1, { hh: 1, ha: 1, gm: "10h,30a,80h" }), m(1, 1, { hh: 1, ha: 0, gm: "10h,50a" }), m(0, 0, { hh: 0, ha: 0, gm: "" }), m(1, 0, { hh: 0, ha: 0, gm: "90h" })];
    const r = runStrategy(def("layDrawLive"), l, F);
    expect(r.n).toBe(4);
    expect(r.p).toBeCloseTo(0.5);
    expect(r.be).toBeCloseTo(1.95);
    expect(r.goalAfter).toBeCloseTo(0.5);
    expect(r.beLow! <= r.be! && r.be! <= r.beHigh!).toBe(true);
  });
  it("gol sullo 0-0 e nessun altro gol", () => {
    const G = def("goalAt00"), N = def("noMoreGoals"), f = { ...F, minute: 60 };
    expect(entry(G, m(1, 0, { hh: 0, ha: 0, gm: "75h" }), f)?.win).toBe(true);
    expect(entry(G, m(1, 0, { hh: 0, ha: 0, gm: "55h" }), f)).toBeNull();
    expect(entry(G, m(0, 0, { hh: 0, ha: 0, gm: "" }), f)?.win).toBe(false);
    expect(entry(N, m(2, 1, { hh: 1, ha: 1, gm: "10,20,85" }), { ...F, minute: 70 })?.win).toBe(false);
    expect(entry(N, m(2, 1, { hh: 1, ha: 1, gm: "10,20,65" }), { ...F, minute: 70 })?.win).toBe(true);
  });
});

import { groupOf, similar } from "../src/stats/similar";
describe("partite simili", () => {
  const g = (fh: number, fa: number, ch: number, ca: number, d: number, o: Partial<Match> = {}) => m(fh, fa, { ch, ca, cd: 3.4, d, ...o });
  it("fascia della favorita", () => {
    expect(groupOf(g(0, 0, 1.3, 9, 1))).toEqual({ fav: "h", band: 0 });
    expect(groupOf(g(0, 0, 3.2, 2.1, 1))).toEqual({ fav: "a", band: 2 });
    expect(groupOf(g(0, 0, 2.6, 2.7, 1))).toEqual({ fav: "h", band: 3 });
  });
  it("solo partite prima, stessa fascia; percentuali e rendimento contati a mano", () => {
    const now = g(0, 0, 1.4, 7, 100, { fh: null, fa: null, oh: 1.3 });
    const past = [g(2, 0, 1.4, 7, 1), g(1, 1, 1.45, 6, 2), g(0, 1, 1.35, 8, 3), g(3, 0, 1.2, 12, 4), g(2, 0, 1.6, 5, 5), g(1, 0, 1.4, 7, 200)];
    const r = similar(now, [now, ...past], null, 5)!;
    expect(r.n).toBe(4); // fuori: fascia diversa (1,60) e partita dopo
    const one = r.rows.find((x) => x.k === "1")!;
    expect(one.p).toBeCloseTo(0.5);
    // back a 1,40 vinto, 1,45 perso, 1,35 perso, 1,20 vinto: +0,4 −1 −1 +0,2 = −1,4 su 4
    expect(one.back!.roi).toBeCloseTo(-35);
    expect(one.back!.be).toBeCloseTo(2);
    expect(one.nowBack).toBe(1.4);
  });
});

import { ruleDef, type Rule } from "../src/stats/strategies";
describe("strategie scritte da chi gioca", () => {
  const R = (p: Partial<Rule>): Rule => ({ id: "t", name: "t", when: "pre", minute: 65, score: "any", favSide: "any", favMin: null, favMax: null, league: "all", side: "back", market: "1", line: 2.5, ...p });
  // archivio misto: quote, minuti, Betfair
  const arch = (): Match[] => {
    const l: Match[] = [];
    const res: [number, number, string, number, number][] = [[2, 1, "10h,30a,80h", 1, 1], [1, 1, "10h,50a", 1, 0], [0, 0, "", 0, 0], [1, 0, "90h", 0, 0], [3, 2, "5h,20a,40h,60a,70h", 2, 1], [0, 2, "12a,88a", 0, 1], [1, 2, "50h,60a,85a", 0, 0], [2, 2, "3h,4a,47h,89a", 1, 1]];
    res.forEach(([fh, fa, gm, hh, ha], i) => l.push(m(fh, fa, { gm, hh, ha, ch: [1.5, 1.7, 2.4, 3.1, 1.9, 2.8, 1.3, 2.2][i], ca: [6, 4.8, 3.1, 2.3, 4, 2.6, 9, 3.3][i], cd: 3.5, co: 1.9, cu: 1.95, bd: 3.6, bh: 1.6, ba: 5 })));
    return l;
  };
  const same = (rule: Rule, id: StratId, f: Partial<Filters> = {}) => {
    const a = runStrategy(ruleDef(rule), arch(), { ...F, ...f }), b = runStrategy(def(id), arch(), { ...F, ...f });
    expect([a.n, a.wins, a.units?.toFixed(6) ?? null]).toEqual([b.n, b.wins, b.units?.toFixed(6) ?? null]);
    expect(a.n).toBeGreaterThan(0);
  };
  it("le strategie pronte riscritte come regole danno gli stessi numeri", () => {
    same(R({ market: "over", line: 2.5 }), "over25");
    same(R({ market: "under", line: 2.5 }), "under25");
    same(R({ side: "lay", market: "X" }), "layDrawPre");
    same(R({ favSide: "h", favMax: 1.8, market: "1" }), "homeFav");
    same(R({ favMin: 2.3, market: "X" }), "drawEven");
    same(R({ when: "live", minute: 65, score: "level", side: "lay", market: "X" }), "layDrawLive");
    same(R({ when: "live", minute: 60, score: "nil", market: "more" }), "goalAt00", { minute: 60 });
    same(R({ when: "live", minute: 70, market: "none" }), "noMoreGoals", { minute: 70 });
  });
  it("favorita in svantaggio al 60' e back della favorita", () => {
    const r = runStrategy(ruleDef(R({ when: "live", minute: 60, score: "favBehind", market: "fav" })), arch(), F);
    // ch 2,4 ca 3,1 (0-0) no; 0-2 con favorita ospite 2,6: ospite avanti, no; 1-2 favorita casa 1,3 al 60': 1-1, no
    // 3,1 / 2,3: favorita ospite, 1-0 al 90 → al 60' 0-0, no. Nessuna partita: favorita sotto al 60' qui non c'è
    expect(r.n).toBe(0);
    const g = runStrategy(ruleDef(R({ when: "live", minute: 55, score: "favLead", market: "fav" })), arch(), F);
    // 3-2 (fav casa 1,9): al 55' 2-1 → vincente; 0-2 (fav ospite 2,6): al 55' 0-1 → vincente; 1-2 (fav casa 1,3): 1-0 al 55' → perdente; 2-2 (fav casa 2,2): 2-1 al 55' → perdente; 2-1 (1,5): 1-1 no
    expect([g.n, g.wins]).toEqual([4, 2]);
  });
  it("quota della favorita da–a e campionato", () => {
    expect(runStrategy(ruleDef(R({ favMin: 1.4, favMax: 1.6 })), arch(), F).n).toBe(1);
    expect(runStrategy(ruleDef(R({ league: "E0" })), arch(), F).n).toBe(0);
  });
});

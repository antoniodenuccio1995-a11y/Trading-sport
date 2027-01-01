// 1.39: pro e contro per strategia. Statistiche viste prima della partita, soglie, verso, quota in pari sullo 0-0.
import { describe, expect, it } from "vitest";
import type { Match } from "../src/data/types";
import { FACTOR, PLAYS, chance00, drawAfterGoal, factorValue, factorValues, playJudge, proCon, tableOf, type PlayId } from "../src/stats/factors";
import { estimates } from "../src/stats/highlights";
import { STRATS } from "../src/stats/strategies";

let nid = 0;
const mk = (p: Partial<Match> = {}): Match => ({
  i: 0, id: ++nid, lg: "I1", s: "2026/27", d: 20100, ko: null, h: 1, a: 2, fh: null, fa: null, hh: null, ha: null, shh: null, sha: null, soh: null, soa: null,
  coh: null, coa: null, yeh: null, yea: null, reh: null, rea: null, oh: null, od: null, oa: null, oo: null, ou: null, ch: null, cd: null, ca: null, co: null, cu: null, bh: null, bd: null, ba: null, ...p,
} as Match);
const g = (d: number, h: number, a: number, fh: number, fa: number, p: Partial<Match> = {}) => mk({ d, h, a, fh, fa, hh: Math.min(fh, 1), ha: 0, soh: fh + 3, soa: fa + 2, coh: 6, coa: 4, ...p });

/** Squadra 1: 3 vittorie, 2 pareggi, 1 sconfitta. Squadra 2: 1 vittoria, 3 pareggi, 2 sconfitte (avversari diversi). */
const season = [
  g(20001, 1, 11, 2, 0), g(20002, 12, 1, 1, 1), g(20003, 1, 13, 3, 1), g(20004, 14, 1, 2, 0), g(20005, 1, 15, 0, 0), g(20006, 16, 1, 1, 2),
  g(20001, 2, 21, 1, 1), g(20002, 22, 2, 2, 0), g(20003, 2, 23, 0, 0), g(20004, 24, 2, 0, 1), g(20005, 2, 25, 2, 2), g(20006, 26, 2, 3, 1),
];
const match = mk({ ch: 1.8, cd: 3.6, ca: 4.75, co: 1.9, cu: 1.95 });

describe("statistiche prima della partita", () => {
  const v = factorValues(match, season, []);
  it("sono la media delle due squadre, come nel ricalcolo a mano", () => {
    expect(v.dr).toBeCloseTo((2 / 6 + 3 / 6) / 2, 10);
    expect(v.nil).toBeCloseTo((1 / 6 + 1 / 6) / 2, 10);
    expect(v.gt).toBeCloseTo((13 / 6 + 13 / 6) / 2, 10);     // gol 2+2+4+2+0+3 e 2+2+0+1+4+4
    expect(v.gf).toBeCloseTo((8 / 6 + 5 / 6) / 2, 10);
    expect(v.o25).toBeCloseTo((2 / 6 + 2 / 6) / 2, 10);
    expect(v.gg).toBeCloseTo((3 / 6 + 3 / 6) / 2, 10);
    expect(v.fts).toBeCloseTo((2 / 6 + 2 / 6) / 2, 10);
    expect(v.gap).toBeCloseTo(11 / 6 - 6 / 6, 10);
    expect(v.gapH).toBeCloseTo(v.gap!, 10);
    expect(v.dr5).toBeCloseTo((2 / 5 + 2 / 5) / 2, 10);      // la prima delle sei resta fuori
    expect(v.noX).toBe(1 + 1);                                // il pareggio era la penultima per entrambe
  });
  it("le quote sono senza margine e la favorita è la più probabile", () => {
    const s = 1 / 1.8 + 1 / 3.6 + 1 / 4.75;
    expect(v.fav).toBeCloseTo(1 / 1.8 / s, 10); expect(v.m1).toBe(v.fav); expect(v.mx).toBeCloseTo(1 / 3.6 / s, 10);
    expect(v.mo25).toBeCloseTo(1 / 1.9 / (1 / 1.9 + 1 / 1.95), 10);
  });
  it("non guardano mai la partita stessa né quelle dopo, né altre stagioni o campionati", () => {
    const extra = [g(20100, 1, 3, 9, 9), g(20200, 1, 3, 9, 9), g(20003, 1, 3, 9, 9, { s: "2025/26" }), g(20003, 1, 3, 9, 9, { lg: "E0" })];
    expect(factorValues(match, [...season, ...extra], [])).toEqual(v);
  });
  it("con meno di sei gare a squadra restano solo le quote; il campionato serve dalla quarantesima partita", () => {
    expect(Object.keys(factorValues(match, season.slice(1), [])).sort()).toEqual(["fav", "m1", "m2", "mo25", "mx"]);
    expect(v.lgGt).toBeUndefined();
  });
  it("scontri diretti: almeno tre, al massimo gli ultimi sei", () => {
    const meet = [[1, 1], [2, 1], [0, 0], [3, 0], [2, 2], [1, 0], [5, 5]].map(([a, b], i) => g(19000 - i, 1, 2, a, b));
    expect(factorValues(match, season, meet.slice(0, 2)).h2hX).toBeUndefined();
    const x = factorValues(match, season, meet);
    expect(x.h2hX).toBeCloseTo(3 / 6, 10); expect(x.h2hO25).toBeCloseTo(3 / 6, 10); expect(x.h2hGg).toBeCloseTo(3 / 6, 10);
  });
  it("senza tiri in porta quella statistica manca, non vale zero", () => {
    const x = factorValues(match, season.map((m) => ({ ...m, soh: null, soa: null })), []);
    expect(x.sot).toBeUndefined(); expect(x.sotGap).toBeUndefined(); expect(x.gt).toBeDefined();
  });
});

describe("pro, contro, nella media", () => {
  it("lay the draw: favorita netta e tanti gol pro, tanti pareggi negli scontri diretti contro", () => {
    const r = proCon("layDrawPre", { fav: 0.7, mo25: 0.5, h2hX: 0.5, gap: 0.158, gg: 0.9 });
    expect(r.pro.map((f) => f.k)).toEqual(["fav"]); expect(r.pro[0].p).toBe(81.9);
    expect(r.con.map((f) => f.k)).toEqual(["gap", "h2hX"]);   // prima quella che sposta di più
    expect(r.mid.map((f) => f.k)).toEqual(["mo25"]); expect(r.mid[0].p).toBeNull();
    expect(r.weak.map((f) => f.k)).toEqual(["gg"]);
  });
  it("Under 2,5 è lo specchio dell'Over 2,5", () => {
    const v = { mo25: 0.65, sot: 3, gt: 2.6 }, o = proCon("over25", v), u = proCon("under25", v);
    expect(u.con.map((f) => f.k)).toEqual(o.pro.map((f) => f.k)); expect(u.pro.map((f) => f.k)).toEqual(o.con.map((f) => f.k));
    expect(o.pro[0].p! + u.con[0].p!).toBeCloseTo(100, 6); expect(o.avg + u.avg).toBeCloseTo(100, 6);
  });
  it("ogni statistica che conta sposta almeno 3 punti e la media sta tra basso e alto", () => {
    for (const p of PLAYS) {
      const t = tableOf(p.id), keys = [...t.yes, ...t.weak].map((r) => r[0]);
      expect(new Set(keys).size).toBe(keys.length);
      for (const [k, lo, hi, a, b] of t.yes) {
        expect(FACTOR[k], k).toBeTruthy(); expect(lo).toBeLessThan(hi); expect(Math.abs(a - b)).toBeGreaterThanOrEqual(3);
        expect(Math.min(a, b)).toBeLessThan(t.avg); expect(Math.max(a, b)).toBeGreaterThan(t.avg);
      }
      for (const [k, lo, hi, a, b] of t.weak) { expect(FACTOR[k], k).toBeTruthy(); expect(lo).toBeLessThan(hi); expect(Math.abs(a - b)).toBeLessThan(4); }
    }
  });
  it("la posizione sulla scala segue le soglie: 20 sulla bassa, 80 sull'alta, mai fuori", () => {
    const at = (fav: number) => proCon("layDrawPre", { fav }).pro.concat(proCon("layDrawPre", { fav }).con, proCon("layDrawPre", { fav }).mid)[0].at;
    expect(at(0.397)).toBeCloseTo(20, 6); expect(at(0.592)).toBeCloseTo(80, 6); expect(at(0.99)).toBe(98); expect(at(0.01)).toBe(2);
  });
  it("i valori si scrivono all'italiana", () => {
    expect([factorValue("dr", 0.284), factorValue("gt", 2.5), factorValue("sot", 4.25), factorValue("gapH", -0.42), factorValue("sotH", 0.7), factorValue("noX", 5)]).toEqual(["28%", "2,50", "4,3", "−0,42", "+0,7", "5"]);
  });
});

describe("quando entrare", () => {
  const G = { lh: 1.7, la: 1.1 };
  it("prima del via sono le stesse percentuali della Sintesi", () => {
    const e = estimates(G), want: [PlayId, number][] = [["layDrawPre", 1 - e.draw], ["over25", e.o25], ["under25", e.u25], ["gg", e.gg], ["ht05", e.ht05], ["drawEven", e.draw]];
    for (const [k, p] of want) expect(chance00(k, G, 0), k).toBeCloseTo(p, 10);
  });
  it("la favorita in casa ha la correzione misurata sull'archivio (63,0% → 66,2%)", () => {
    const at = (p: number) => { let lo = 0.2, hi = 6; for (let i = 0; i < 60; i++) { const x = (lo + hi) / 2; if (estimates({ lh: x, la: 1 }).home < p) lo = x; else hi = x; } return { lh: lo, la: 1 }; };
    expect(chance00("homeFav", at(0.63), 0)).toBeCloseTo(0.6631, 3);
  });
  it("al fischio d'inizio e un attimo dopo il numero non salta", () => {
    for (const p of PLAYS) if (p.kind === "pre") expect(Math.abs(chance00(p.id, G, 0) - chance00(p.id, G, 1)), p.id).toBeLessThan(0.02);
  });
  it("ogni minuto a 0-0 toglie strada a chi aspetta un gol e ne dà a chi non lo vuole", () => {
    const down = ["layDrawPre", "over25", "gg", "ht05", "homeFav", "layDrawLive", "goalAt00"];
    for (const p of PLAYS) {
      const c = p.steps.map((t) => chance00(p.id, G, t));
      for (let i = 1; i < c.length; i++) expect(down.includes(p.id) ? c[i] < c[i - 1] : c[i] > c[i - 1], `${p.id} ${p.steps[i]}`).toBe(true);
      expect(c.every((x) => x > 0 && x < 1)).toBe(true);
    }
  });
  it("dopo il gol della sfavorita il pareggio resta più probabile che dopo quello della favorita", () => {
    const x = drawAfterGoal(G, 30); expect(x.a).toBeGreaterThan(x.h);
    expect(drawAfterGoal(G, 65).a).toBeLessThan(x.a);
  });
  it("le giocate in diretta entrano allo stesso minuto della pagina Strategie", () => {
    for (const p of PLAYS) { const d = STRATS.find((s) => s.id === p.id); if (d) { expect(p.minute, p.id).toBe(d.minute); expect(p.side).toBe(d.side); expect(p.kind).toBe(d.kind); } if (p.minute) expect(p.steps).toContain(p.minute); }
  });
  it("senza la quota Over/Under la stima vale solo per l'esito", () => {
    expect(playJudge("layDrawPre", "quote1x2")).toBe(true); expect(playJudge("over25", "quote1x2")).toBe(false); expect(playJudge("layDrawPre", "stat")).toBe(false);
  });
});

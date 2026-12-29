import { describe, expect, it } from "vitest";
import { mainTab, matchTab, MATCH_PARTS, MATCH_TABS } from "../src/data/matchTabs";
import type { Match } from "../src/data/types";
import { liveCurve, liveProbabilities, MINUTE_SHARE, shareLeft } from "../src/stats/live";
import { probabilities } from "../src/stats/poisson";
import { leagueReaction, sidedLeagues, teamHalfReaction, teamReaction } from "../src/stats/reaction";

const mk = (o: Partial<Match>) => ({ i: 0, id: 1, lg: "I1", s: "2026/27", d: 100, ko: null, h: 1, a: 2, fh: null, fa: null, hh: null, ha: null, gm: null, gb: null, ...o }) as Match;

describe("minuto per minuto", () => {
  it("la distribuzione dei gol somma a 1, ripresa 55,5%", () => {
    expect(MINUTE_SHARE.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(shareLeft(0)).toBeCloseTo(1, 10);
    expect(shareLeft(45)).toBeCloseTo(0.555, 10);
    expect(shareLeft(90)).toBeGreaterThan(0.04);
  });
  it("al fischio d'inizio coincide con le probabilità della vigilia", () => {
    for (const [lh, la] of [[1.5, 1.1], [2.6, 0.7], [0.8, 1.9]]) {
      const p = probabilities(lh, la), q = liveProbabilities(lh, la, { min: 0, h: 0, a: 0 });
      expect(q.home).toBeCloseTo(p.home, 2); expect(q.draw).toBeCloseTo(p.draw, 2); expect(q.away).toBeCloseTo(p.away, 2);
      expect(q.over[2]).toBeCloseTo(p.o25, 2); expect(q.btts).toBeCloseTo(p.btts, 2);
    }
  });
  it("le somme tornano e i casi già decisi sono certi", () => {
    for (const st of [{ min: 0, h: 0, a: 0 }, { min: 37, h: 1, a: 0 }, { min: 60, h: 2, a: 2 }, { min: 90, h: 0, a: 1 }]) {
      const p = liveProbabilities(1.4, 1.2, st);
      expect(p.home + p.draw + p.away).toBeCloseTo(1, 8);
      expect(p.nextH + p.nextA).toBeCloseTo(p.more, 8);
      for (let k = 0; k < st.h + st.a; k++) expect(p.over[k]).toBeCloseTo(1, 8);
      expect(p.over[st.h + st.a]).toBeCloseTo(p.more, 8);
      if (st.h && st.a) expect(p.btts).toBeCloseTo(1, 8);
    }
  });
  it("con lo stesso punteggio, più passa il tempo più il risultato si blocca", () => {
    const c = liveCurve(1.5, 1.1, 1, 0);
    for (let i = 1; i < c.length; i++) { expect(c[i].p.home).toBeGreaterThan(c[i - 1].p.home); expect(c[i].p.over[2]).toBeLessThan(c[i - 1].p.over[2]); }
  });
  it("0-0 all'intervallo: valore ricalcolato a mano", () => {
    // P(nessun gol) = e^(−2,6 · 0,555) prima dell'aggancio alla vigilia: 23,6%; l'aggancio la alza di poco
    const more = liveProbabilities(1.5, 1.1, { min: 45, h: 0, a: 0 }).more;
    expect(1 - more).toBeGreaterThan(Math.exp(-2.6 * 0.555) - 0.001);
    expect(1 - more).toBeLessThan(Math.exp(-2.6 * 0.555) + 0.04);
  });
  it("squadre uguali, probabilità uguali", () => {
    const p = liveProbabilities(1.3, 1.3, { min: 30, h: 1, a: 1 });
    expect(p.home).toBeCloseTo(p.away, 10); expect(p.nextH).toBeCloseTo(p.nextA, 10);
  });
});

describe("come reagiscono", () => {
  const L = [
    mk({ id: 1, fh: 2, fa: 1, hh: 0, ha: 1, gm: "20a,60h,80h" }),            // 1 sotto, pareggia dopo 40', vince
    mk({ id: 2, h: 3, a: 1, fh: 0, fa: 2, hh: 0, ha: 1, gm: "10a,70a" }),      // 1 (ospite) segna per prima, vince
    mk({ id: 3, fh: 0, fa: 0, hh: 0, ha: 0, gm: "" }),                        // 0-0
    mk({ id: 4, fh: 0, fa: 1, hh: 0, ha: 0, gm: "55" }),                      // squadra non indicata: fuori dal conto
    mk({ id: 5, fh: 0, fa: 1, hh: 0, ha: 1, gm: "5a" }),                      // 1 sotto, perde
    mk({ id: 6, lg: "ZZ", fh: 0, fa: 0, hh: 0, ha: 0, gm: "" }),              // campionato senza squadre: fuori
  ];
  const ok = sidedLeagues(L);
  it("primo gol fatto e subito", () => {
    const r = teamReaction(L, 1, ok);
    expect(r.n).toBe(4); expect(r.goalless).toBe(1);
    expect(r.first).toEqual({ n: 1, w: 1, d: 0, l: 0 });
    expect(r.conceded).toEqual({ n: 2, w: 1, d: 0, l: 1 });
    expect(r.level).toBe(1); expect(r.levelMin).toEqual([40]);
  });
  it("nel campionato ogni primo gol conta una volta per parte", () => {
    const r = leagueReaction(L, ok);
    expect(r.first.n).toBe(r.conceded.n); expect(r.first.w).toBe(r.conceded.l); expect(r.first.d).toBe(r.conceded.d);
  });
  it("dall'intervallo al finale", () => {
    const r = teamHalfReaction(L, 1);
    expect(r.behind).toEqual({ n: 2, w: 1, d: 0, l: 1 }); expect(r.lead).toEqual({ n: 1, w: 1, d: 0, l: 0 });
  });
});

describe("schede della partita", () => {
  it("i collegamenti vecchi aprono la scheda giusta", () => {
    expect(matchTab(null)).toBe("sintesi"); expect(matchTab("panoramica")).toBe("sintesi");
    expect(matchTab("classifica")).toBe("forma"); expect(matchTab("inventata")).toBe("sintesi");
    for (const [k] of MATCH_PARTS) { expect(matchTab(k)).toBe(k); expect(MATCH_TABS.some(([t]) => t === mainTab(k)), k).toBe(true); }
    expect(matchTab("squadre")).toBe("statistiche"); expect(mainTab("tempi")).toBe("squadre");
  });
});

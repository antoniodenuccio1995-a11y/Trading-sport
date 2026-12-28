import { describe, expect, it } from "vitest";
import { cleanRule, needsModel, probValues, ruleMatches, type AlertRule, type LiveLike, type ProbKey } from "../../supabase/functions/ta-alerts/rules";
import * as server from "../../supabase/functions/ta-alerts/model";
import { liveProbabilities } from "../src/stats/live";
import { EMPTY_RULE } from "../src/data/alerts";
import appLive from "../src/stats/live.ts?raw";
import serverModel from "../../supabase/functions/ta-alerts/model.ts?raw";

const side = (sh: number | null, sot: number | null, co: number | null) => ({ sh, sot, co });
const live = (o: Partial<LiveLike> = {}): LiveLike => ({
  st: "in", ht: false, period: 2, clock: "62'", h: 0, a: 0, rh: 0, ra: 0, sh: side(9, 4, 5), sa: side(6, 3, 2), ...o,
});
const rule = (o: Partial<AlertRule> = {}): AlertRule => ({ ...EMPTY_RULE, id: "r1", name: "Prova", ...o });
const pre = { lg: "I1", oh: 1.65, oa: 5.2 };
const probs = (o: Partial<Record<ProbKey, number | null>> = {}) =>
  ({ more: 60, over15: 40, over25: 15, over35: 4, btts: 20, home: 45, draw: 40, away: 15, fav: 45, nextH: 35, nextA: 25, nextFav: 35, ...o });

describe("modello del server uguale a quello dell'app", () => {
  it("stesse probabilità in tanti stati di partita", () => {
    for (const [lh, la] of [[1.6, 1.1], [0.7, 2.3], [2.4, 0.5]])
      for (const st of [{ min: 0, h: 0, a: 0 }, { min: 30, h: 1, a: 0 }, { min: 45, h: 0, a: 0 }, { min: 70, h: 1, a: 1 }, { min: 88, h: 0, a: 2 }]) {
        const a = liveProbabilities(lh, la, st), b = server.liveProbabilities(lh, la, st);
        expect(b.home).toBeCloseTo(a.home, 12); expect(b.draw).toBeCloseTo(a.draw, 12);
        expect(b.over).toEqual(a.over); expect(b.btts).toBe(a.btts);
        expect([b.more, b.nextH, b.nextA]).toEqual([a.more, a.nextH, a.nextA]);
      }
  });
  it("la copia è rigenerata (stesso codice di live.ts)", () => {
    expect(serverModel.endsWith(appLive.replace(/^import .*\n/m, ""))).toBe(true);
  });
  it("ricalcolo indipendente: al minuto 0 sullo 0-0 la vittoria casa è la somma dei risultati i>j di Poisson", () => {
    // Poisson semplice senza correzione: deve stare vicino (la correzione Dixon-Coles tocca solo 0-0, 1-0, 0-1, 1-1)
    const f = (k: number): number => (k < 2 ? 1 : k * f(k - 1));
    const p = (l: number, k: number) => Math.exp(-l) * l ** k / f(k);
    let home = 0, over25 = 0;
    for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) { const q = p(1.6, i) * p(1.1, j); if (i > j) home += q; if (i + j > 2) over25 += q; }
    const m = liveProbabilities(1.6, 1.1, { min: 0, h: 0, a: 0 });
    expect(Math.abs(m.home - home)).toBeLessThan(0.02);
    expect(m.over[2]).toBeCloseTo(over25, 2);
  });
});

describe("percentuali per i filtri", () => {
  const p = liveProbabilities(1.6, 1.1, { min: 60, h: 0, a: 0 });
  it("in percento, favorita dalle quote", () => {
    const v = probValues(p, "h");
    expect(v.home).toBeCloseTo(p.home * 100, 10);
    expect(v.over25).toBeCloseTo(p.over[2] * 100, 10);
    expect(v.fav).toBe(v.home); expect(v.nextFav).toBe(v.nextH);
    expect(probValues(p, "a").fav).toBe(v.away);
    expect(probValues(p, null).fav).toBeNull();
    expect(v.home! + v.draw! + v.away!).toBeCloseTo(100, 6);
  });
});

describe("filtri in percentuale", () => {
  it("minimo e massimo compresi, sul numero arrotondato", () => {
    const r = rule({ probs: [{ k: "more", min: 60, max: null }] });
    expect(ruleMatches(r, live(), pre, probs({ more: 59.6 }))).toBe(true);
    expect(ruleMatches(r, live(), pre, probs({ more: 59.4 }))).toBe(false);
    const r2 = rule({ probs: [{ k: "draw", min: null, max: 40 }] });
    expect(ruleMatches(r2, live(), pre, probs({ draw: 40.4 }))).toBe(true);
    expect(ruleMatches(r2, live(), pre, probs({ draw: 40.6 }))).toBe(false);
  });
  it("tutti i filtri devono valere", () => {
    const r = rule({ probs: [{ k: "more", min: 50, max: null }, { k: "btts", min: 30, max: null }] });
    expect(ruleMatches(r, live(), pre, probs())).toBe(false);
    expect(ruleMatches(r, live(), pre, probs({ btts: 31 }))).toBe(true);
  });
  it("senza modello o senza favorita la strategia non scatta", () => {
    const r = rule({ probs: [{ k: "fav", min: 40, max: null }] });
    expect(ruleMatches(r, live(), pre, null)).toBe(false);
    expect(ruleMatches(r, live(), pre, probs({ fav: null }))).toBe(false);
    expect(ruleMatches(rule(), live(), pre, null)).toBe(true);
  });
  it("needsModel e pulizia dei filtri", () => {
    expect(needsModel(rule())).toBe(false);
    const c = cleanRule({ id: "x", probs: [{ k: "more", min: 120, max: null }, { k: "boh", min: 1 }, { k: "btts" }, { k: "draw", max: 30 }, { k: "home", min: 1 }, { k: "away", min: 1 }, { k: "over15", min: 1 }] })!;
    expect(c.probs).toEqual([{ k: "more", min: 100, max: null }, { k: "draw", min: null, max: 30 }, { k: "home", min: 1, max: null }, { k: "away", min: 1, max: null }]);
    expect(needsModel(c)).toBe(true);
    expect(cleanRule({ id: "y" })!.probs).toEqual([]);
  });
});

import { histCheck } from "../src/data/alerts";
import type { MatchStrats } from "../src/stats/matchStrategies";

describe("filtro sui numeri del passato", () => {
  const res = (n: number, p: number, roi: number | null) => ({ n, p, roi } as never);
  const ms = (fit: "yes" | "live" | "no", sim = res(300, 0.555, 4.4)): MatchStrats => ({
    nSim: 300, nHome: 20, nAway: 18,
    list: [{ def: { id: "layDrawPre", short: "Lay X" }, fit, why: "", sim, home: res(20, 0.7, null), away: res(0, 0, null) } as never],
  });
  const h = (o = {}) => ({ s: "layDrawPre", g: "sim" as const, n: 150, win: 55, roi: 4, ...o });
  it("soglie comprese, sul numero arrotondato", () => {
    expect(histCheck(h(), ms("yes")).ok).toBe(true);
    expect(histCheck(h({ win: 56 }), ms("yes")).ok).toBe(true); // 55,5% → 56
    expect(histCheck(h({ win: 57 }), ms("yes")).ok).toBe(false);
    expect(histCheck(h({ roi: 5 }), ms("yes")).ok).toBe(false);
    expect(histCheck(h({ n: 301 }), ms("yes")).ok).toBe(false);
  });
  it("la strategia deve potersi applicare", () => {
    expect(histCheck(h(), ms("no")).ok).toBe(false);
    expect(histCheck(h(), ms("live")).ok).toBe(true);
  });
  it("senza rendimento o senza partite non passa; strategia sparita non passa", () => {
    expect(histCheck(h({ g: "home", roi: 0, n: 10, win: null }), ms("yes")).ok).toBe(false);
    expect(histCheck(h({ g: "home", roi: null, n: 10, win: 70 }), ms("yes")).ok).toBe(true);
    expect(histCheck(h({ g: "away", roi: null, n: null, win: 0 }), ms("yes")).ok).toBe(false);
    expect(histCheck(h({ s: "mia-boh" }), ms("yes")).ok).toBe(false);
  });
  it("testo leggibile", () => {
    expect(histCheck(h(), ms("yes")).text).toBe("Lay X: 56% vincenti, rendimento +4% su 300 (partite simili)");
  });
  it("sul server: serve l'elenco dell'app, e cleanRule tiene il filtro", () => {
    const r = rule({ hist: h() });
    expect(ruleMatches(r, live(), pre, null, null)).toBe(false);
    expect(ruleMatches(r, live(), pre, null, false)).toBe(false);
    expect(ruleMatches(r, live(), pre, null, true)).toBe(true);
    expect(cleanRule({ id: "x", hist: { s: "over25", g: "boh", win: 120, roi: -500 } })!.hist).toEqual({ s: "over25", g: "sim", n: null, win: 100, roi: -100 });
    expect(cleanRule({ id: "x", hist: { g: "sim" } })!.hist).toBeNull();
  });
});

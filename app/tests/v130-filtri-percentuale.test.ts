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

import { describe, expect, it } from "vitest";
import type { Match } from "../src/data/types";
import { forecast } from "../src/stats/poisson";
import {
  cleanPreRule, errPts, eventsOf, favOf, hasFilter, modelPct, outcome, preEval, preIndex, preSelect, preSig, runPreCheck, teamPct,
  type PreRule,
} from "../src/stats/prematch";
import { cleanRule, ruleMatches, type AlertRule, type LiveLike } from "../../supabase/functions/ta-alerts/rules";

// Archivio inventato: 10 squadre, 3 stagioni, andata e ritorno, gol a caso (sempre gli stessi: generatore fisso).
function rng(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }
const rand = rng(7);
const pois = (l: number) => { let k = 0, p = Math.exp(-l), s = p; const u = rand(); while (u > s && k < 9) { k++; p *= l / k; s += p; } return k; };
const base = { ko: null, shh: null, sha: null, soh: null, soa: null, coh: null, coa: null, yeh: null, yea: null, reh: null, rea: null,
  od: null, oo: null, ou: null, cd: null, co: null, cu: null, bh: null, bd: null, ba: null, gm: null, gb: null };
function league(lg: string, startDay: number, idBase: number): Match[] {
  const out: Match[] = [];
  let id = idBase, d = startDay;
  for (let season = 0; season < 3; season++) {
    for (let round = 0; round < 18; round++, d += 7) {
      for (let k = 0; k < 5; k++) {
        const h = 1 + ((round + k) % 10), a = 1 + ((round + 9 - k) % 10);
        if (h === a) continue;
        const strength = (t: number) => 0.8 + (t % 4) * 0.25;
        const fh = pois(strength(h) * 1.15), fa = pois(strength(a) * 0.9);
        let hh = 0, ha = 0;
        for (let g = 0; g < fh; g++) if (rand() < 0.45) hh++;
        for (let g = 0; g < fa; g++) if (rand() < 0.45) ha++;
        const ch = +(1.3 + rand() * 3).toFixed(2), ca = +(1.3 + rand() * 3).toFixed(2);
        out.push({ ...base, i: 0, id: id++, lg, s: `${2023 + season}`, d: d + (k % 2), h, a, fh, fa, hh, ha, oh: ch, oa: ca, ch, ca } as Match);
      }
    }
  }
  return out.sort((x, y) => x.d - y.d || x.id - y.id);
}
const I1 = league("I1", 1000, 1), E0 = league("E0", 1003, 5000);
const ALL = [...I1, ...E0].sort((x, y) => x.d - y.d || x.id - y.id);
const of = (lg: string) => (lg === "I1" ? I1 : lg === "E0" ? E0 : []);
const rule = (o: Partial<PreRule> = {}): PreRule => ({ id: "p1", name: "Prova", on: true, leagues: [], probs: [], team: [], favMin: null, favMax: null, hist: null, cap: null, check: null, ...o });

describe("1.37 · Prima del via: lo stesso modello, più veloce", () => {
  it("l'indice dà esattamente la stessa stima di forecast() su ogni partita", () => {
    const ix = preIndex(of);
    let n = 0;
    for (const m of ALL) {
      expect(ix.fc(m)).toEqual(forecast(of(m.lg), m.lg, m.d, m.h, m.a));
      if (ix.fc(m)) n++;
    }
    expect(n).toBeGreaterThan(300);
  });
  it("ultime partite della squadra: in casa o in trasferta, stesso campionato, solo prima del giorno", () => {
    const ix = preIndex(of), m = I1[200];
    const home = I1.filter((x) => x.h === m.h && x.d < m.d).slice(-10), away = I1.filter((x) => x.a === m.a && x.d < m.d).slice(-10);
    expect(ix.venue(m, "h", 10)).toEqual(home);
    expect(ix.venue(m, "a", 10)).toEqual(away);
  });
});

describe("1.37 · esiti e numeri delle squadre", () => {
  const g = (fh: number, fa: number, hh: number | null = 0, ha: number | null = 0, o: Partial<Match> = {}) => ({ ...base, i: 0, id: 1, lg: "I1", s: "x", d: 1, h: 1, a: 2, fh, fa, hh, ha, oh: 1.5, oa: 6, ch: 1.5, ca: 6, ...o }) as Match;
  it("esiti fatti a mano", () => {
    expect(outcome(g(1, 0, 0, 0), "ht05")).toBe(false);
    expect(outcome(g(1, 0, 1, 0), "ht05")).toBe(true);
    expect(outcome(g(1, 0, null, null), "ht05")).toBe(null);
    expect(outcome(g(2, 1), "o25")).toBe(true);
    expect(outcome(g(2, 0), "o25")).toBe(false);
    expect(outcome(g(2, 0), "u25")).toBe(true);
    expect(outcome(g(1, 1), "btts")).toBe(true);
    expect(outcome(g(1, 1), "draw")).toBe(true);
    // favorita in casa a 1,50
    expect(outcome(g(2, 1), "fav")).toBe(true);
    expect(outcome(g(0, 1, 0, 0, { ch: 4, oh: 4, ca: 1.8, oa: 1.8 }), "fav")).toBe(true);
    expect(outcome(g(0, 1, 0, 0, { ch: null, oh: null, ca: null, oa: null }), "fav")).toBe(null);
    expect(outcome({ ...g(0, 0), fh: null, fa: null }, "o15")).toBe(null);
  });
  it("percentuale della squadra: 3 su 5 con l'Over 2,5; sotto 5 partite non decide", () => {
    const l = [g(3, 0), g(2, 1), g(1, 1), g(0, 0), g(4, 1)];
    expect(teamPct(l, "o25")).toEqual({ v: 60, n: 5 });
    expect(teamPct(l.slice(0, 4), "o25")).toBe(null);
    // il 1° tempo conta solo le partite con il risultato all'intervallo
    expect(teamPct([...l, g(1, 0, null, null)], "ht05")?.n).toBe(5);
  });
  it("favorita: la quota più bassa tra 1 e 2, chiusura prima dell'apertura", () => {
    expect(favOf(g(0, 0, 0, 0, { ch: 2.1, ca: 3.4 }))).toBe("h");
    expect(favOf(g(0, 0, 0, 0, { ch: null, oh: 3, ca: null, oa: 2 }))).toBe("a");
    expect(favOf(g(0, 0, 0, 0, { ch: 2, ca: 2 }))).toBe(null);
  });
});

describe("1.37 · la regola su una partita e la lista del giorno", () => {
  const ix = preIndex(of);
  const m = I1.filter((x) => ix.fc(x))[150], fc = ix.fc(m)!;
  it("probabilità della vigilia: confronta il numero arrotondato", () => {
    const v = Math.round(fc.ht05 * 100);
    expect(preEval(rule({ probs: [{ k: "ht05", min: v, max: null }] }), m, ix).ok).toBe(true);
    expect(preEval(rule({ probs: [{ k: "ht05", min: v + 1, max: null }] }), m, ix).ok).toBe(false);
    expect(preEval(rule({ probs: [{ k: "ht05", min: null, max: v }] }), m, ix).ok).toBe(true);
    expect(preEval(rule({ probs: [{ k: "u25", min: Math.round((1 - fc.o25) * 100), max: null }] }), m, ix).ok).toBe(true);
    const e = preEval(rule({ probs: [{ k: "ht05", min: v - 5, max: null }] }), m, ix);
    expect(e.strength).toBeCloseTo(fc.ht05 * 100 - (v - 5), 9);
    expect(e.parts[0]).toBe(`Gol nel 1° tempo ${v}%`);
  });
  it("numeri delle squadre: tutte e due devono passare la soglia", () => {
    const h = teamPct(I1.filter((x) => x.h === m.h && x.d < m.d).slice(-10), "o15")!.v;
    const a = teamPct(I1.filter((x) => x.a === m.a && x.d < m.d).slice(-10), "o15")!.v;
    const lo = Math.round(Math.min(h, a)), hi = Math.round(Math.max(h, a));
    expect(preEval(rule({ team: [{ who: "both", k: "o15", min: lo, max: null }] }), m, ix).ok).toBe(true);
    expect(preEval(rule({ team: [{ who: "both", k: "o15", min: hi + 1, max: null }] }), m, ix).ok).toBe(false);
    expect(preEval(rule({ team: [{ who: h >= a ? "h" : "a", k: "o15", min: hi, max: null }] }), m, ix).ok).toBe(true);
    expect(preEval(rule({ team: [{ who: "both", k: "o15", min: lo, max: null }] }), m, ix).strength).toBeCloseTo(Math.min(h, a) - lo, 9);
  });
  it("quota della favorita, campionati e filtro sul passato", () => {
    const q = Math.min(m.ch!, m.ca!);
    expect(preEval(rule({ favMin: q, favMax: q }), m, ix).ok).toBe(true);
    expect(preEval(rule({ favMax: q - 0.01 }), m, ix).ok).toBe(false);
    expect(preEval(rule({ favMin: q, leagues: ["E0"] }), m, ix).ok).toBe(false);
    const hist = { s: "over25", g: "sim" as const, n: 30, win: 50, roi: null };
    expect(preEval(rule({ favMin: q, hist }), m, ix, null).ok).toBe(false);
    expect(preEval(rule({ favMin: q, hist }), m, ix, true).ok).toBe(true);
    expect(preEval(rule({ favMin: q, hist }), m, ix, null, true).ok).toBe(true);
  });
  it("tetto: restano le più forti, poi per orario", () => {
    const day = I1.filter((x) => x.d === m.d);
    const r = rule({ probs: [{ k: "o15", min: 0, max: null }], cap: 2 });
    const { list, cut } = preSelect(r, day, ix);
    const ok = day.filter((x) => ix.fc(x));
    expect(list.length).toBe(Math.min(2, ok.length));
    expect(cut).toBe(Math.max(0, ok.length - 2));
    const best = [...ok].sort((x, y) => ix.fc(y)!.o15 - ix.fc(x)!.o15).slice(0, 2).map((x) => x.id);
    expect(list.map((x) => x.m.id)).toEqual(best);
  });
  it("esiti guardati, firma e almeno un filtro", () => {
    expect(eventsOf(rule({ probs: [{ k: "ht05", min: 70, max: null }], team: [{ who: "both", k: "ht05", min: 60, max: null }, { who: "h", k: "o25", min: 50, max: null }] }))).toEqual(["ht05", "o25"]);
    expect(eventsOf(rule({ favMax: 1.6 }))).toEqual(["fav"]);
    expect(hasFilter(rule())).toBe(false);
    expect(hasFilter(rule({ favMax: 1.6 }))).toBe(true);
    expect(preSig(rule({ leagues: ["E0", "I1"] }))).toBe(preSig(rule({ leagues: ["I1", "E0"], name: "altro" })));
    expect(preSig(rule({ cap: 3 }))).not.toBe(preSig(rule({ cap: 4 })));
  });
});

describe("1.37 · controllo sul passato, ricontato a mano", () => {
  const today = ALL[ALL.length - 1].d + 1;
  const cases: PreRule[] = [
    rule({ probs: [{ k: "ht05", min: 66, max: null }], cap: 2 }),
    rule({ probs: [{ k: "o25", min: 50, max: null }], team: [{ who: "both", k: "o25", min: 50, max: null }], leagues: ["I1"] }),
    rule({ favMin: 1.3, favMax: 1.9 }),
  ];
  for (const r of cases) {
    it(`stessi numeri del ricalcolo indipendente: ${eventsOf(r).join(", ")}`, async () => {
      const c = await runPreCheck(r, ALL, preIndex(of), today);
      // ricalcolo: forecast() originale, ultime 10 delle squadre filtrando l'archivio, ordinamento e tetto a mano
      const from = today - 365;
      const cand = ALL.filter((m) => m.d >= from && m.d < today && (!r.leagues.length || r.leagues.includes(m.lg)));
      const days = [...new Set(cand.map((m) => m.d))].sort((a, b) => a - b);
      const keys = eventsOf(r);
      const acc = keys.map(() => ({ n: 0, y: 0, e: 0, ne: 0 }));
      let n = 0, nd = 0;
      for (const d of days) {
        const sel: { m: Match; s: number }[] = [];
        for (const m of cand.filter((x) => x.d === d)) {
          const fc = forecast(of(m.lg), m.lg, m.d, m.h, m.a);
          let s = Infinity, ok = true;
          const q = favOf(m) === "h" ? m.ch : favOf(m) === "a" ? m.ca : null;
          if (r.favMin !== null || r.favMax !== null) ok = q !== null && (r.favMin === null || q >= r.favMin) && (r.favMax === null || q <= r.favMax);
          for (const f of r.probs) {
            const v = fc ? modelPct(fc, f.k, favOf(m)) : null;
            if (v === null || (f.min !== null && Math.round(v) < f.min)) { ok = false; break; }
            s = Math.min(s, v - f.min!);
          }
          for (const f of r.team) for (const side of ["h", "a"] as const) {
            const l = of(m.lg).filter((x) => x.d < m.d && (side === "h" ? x.h === m.h : x.a === m.a)).slice(-10);
            const t = teamPct(l, f.k);
            if (!t || Math.round(t.v) < f.min!) { ok = false; break; }
            s = Math.min(s, t.v - f.min!);
          }
          if (ok) sel.push({ m, s: s === Infinity ? 0 : s });
        }
        sel.sort((x, y) => y.s - x.s || x.m.id - y.m.id);
        const kept = sel.slice(0, r.cap ?? Infinity);
        if (kept.length) nd++;
        n += kept.length;
        for (const { m } of kept) keys.forEach((k, i) => {
          const o = outcome(m, k);
          if (o === null) return;
          acc[i].n++; if (o) acc[i].y++;
          const fc = forecast(of(m.lg), m.lg, m.d, m.h, m.a), e = fc ? modelPct(fc, k, favOf(m)) : null;
          if (e !== null) { acc[i].e += e; acc[i].ne++; }
        });
      }
      expect(n).toBeGreaterThan(0);
      expect(c.n).toBe(n);
      expect(c.days).toBe(nd);
      expect(c.from).toBe(from);
      c.ev.forEach((e, i) => {
        expect(e.k).toBe(keys[i]);
        expect(e.n).toBe(acc[i].n);
        expect(e.hit).toBeCloseTo((100 * acc[i].y) / acc[i].n, 9);
        expect(e.est).toBeCloseTo(acc[i].e / acc[i].ne, 9);
      });
      expect(c.sig).toBe(preSig(r));
    });
  }
  it("margine d'errore: 75% su 1.286 partite ≈ ±2,4 punti", () => {
    expect(errPts(75, 1286)).toBeCloseTo(196 * Math.sqrt(0.75 * 0.25 / 1286), 9);
    expect(errPts(75, 1286)).toBeCloseTo(2.37, 2);
    expect(errPts(50, 0)).toBe(0);
  });
});

describe("1.37 · regole lette da fuori e collegamento con la diretta", () => {
  it("campi sbagliati tornano neutri; quote invertite si scambiano", () => {
    const r = cleanPreRule({ id: "a", name: "  ", probs: [{ k: "nope", min: 5 }, { k: "ht05", min: 120 }, { k: "o25" }], team: [{ k: "o25", min: 60, who: "x" }], favMin: 1.9, favMax: 1.4, cap: 7.6, check: { sig: 1 } })!;
    expect(r.name).toBe("Prima del via");
    expect(r.probs).toEqual([{ k: "ht05", min: 100, max: null }]);
    expect(r.team).toEqual([{ k: "o25", min: 60, max: null, who: "both" }]);
    expect([r.favMin, r.favMax]).toEqual([1.4, 1.9]);
    expect(r.cap).toBe(8);
    expect(r.check).toBe(null);
    expect(cleanPreRule({ name: "senza id" })).toBe(null);
  });
  const live: LiveLike = { st: "in", ht: false, period: 1, clock: "30'", h: 0, a: 0, rh: 0, ra: 0, sh: { sh: 5, sot: 2, co: 3 }, sa: { sh: 4, sot: 1, co: 2 } };
  const ar = cleanRule({ id: "r1", name: "0-0 al 30'", from: 25, to: 35, score: "nil", pre: "p1" }) as AlertRule;
  it("strategia in diretta collegata: scatta solo sulle partite della lista", () => {
    expect(ar.pre).toBe("p1");
    expect(ruleMatches(ar, live, { lg: "I1", oh: 1.8, oa: 4 }, null, null, true)).toBe(true);
    expect(ruleMatches(ar, live, { lg: "I1", oh: 1.8, oa: 4 }, null, null, false)).toBe(false);
    expect(ruleMatches(ar, live, { lg: "I1", oh: 1.8, oa: 4 }, null, null, null)).toBe(false);
    expect(ruleMatches({ ...ar, pre: null }, live, { lg: "I1", oh: 1.8, oa: 4 })).toBe(true);
    expect(cleanRule({ id: "r2" })!.pre).toBe(null);
  });
});

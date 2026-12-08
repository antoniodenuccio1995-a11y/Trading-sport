// Calcolatore di schedina: ogni numero ricalcolato a mano o con un calcolo indipendente.
import { describe, expect, it } from "vitest";
import type { Match } from "../src/data/types";
import { probabilities, type Forecast } from "../src/stats/poisson";
import { addToCombo, analyze, combine, legReadings, legStats, legValue, marketOdds, modelProb, oneIn, outcome, readings } from "../src/stats/schedina";
import { compatible, implies, modelOf } from "../src/stats/markets";

// tabella dei risultati esatti rifatta da zero (Poisson + Dixon-Coles con rho −0,1, fino a 10 gol, normalizzata)
const fact = (k: number): number => (k <= 1 ? 1 : k * fact(k - 1));
const po = (k: number, l: number) => (Math.exp(-l) * l ** k) / fact(k);
function cells(lh: number, la: number) {
  const rho = -0.1, out: { i: number; j: number; p: number }[] = [];
  for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) {
    const tau = i === 0 && j === 0 ? 1 - lh * la * rho : i === 0 && j === 1 ? 1 + lh * rho : i === 1 && j === 0 ? 1 + la * rho : i === 1 && j === 1 ? 1 - rho : 1;
    out.push({ i, j, p: po(i, lh) * po(j, la) * tau });
  }
  const tot = out.reduce((s, c) => s + c.p, 0);
  return out.map((c) => ({ ...c, p: c.p / tot }));
}
const sum = (lh: number, la: number, f: (i: number, j: number) => boolean) => cells(lh, la).filter((c) => f(c.i, c.j)).reduce((s, c) => s + c.p, 0);

// modello per tempi coerente come in forecast(): gol nel 1° tempo = 1 − e^(−λ1)
const half = (lh: number, la: number) => ({ lh, la, goal: 1 - Math.exp(-(lh + la)), o15: 1 - Math.exp(-(lh + la)) * (1 + lh + la), home: 1 - Math.exp(-lh), away: 1 - Math.exp(-la) });
const fc = (lh: number, la: number): Forecast => {
  const h1 = half(0.5, 0.4), h2 = half(0.7, 0.5);
  return {
    lh, la, ...probabilities(lh, la), ht05: h1.goal, ht15: h1.o15,
    halves: { h1, h2, more2: 0.5, more1: 0.3, same: 0.2, sample: { league: 300, home: 19, away: 19 } },
    sample: { league: 300, home: 19, away: 19 },
  };
};

describe("probabilità del modello per ogni giocata", () => {
  const f = fc(1.6, 1.1);
  it("coincidono con la tabella della partita", () => {
    expect(modelProb("1", f)).toBeCloseTo(f.home, 12);
    expect(modelProb("X", f)).toBeCloseTo(f.draw, 12);
    expect(modelProb("2", f)).toBeCloseTo(f.away, 12);
    expect(modelProb("o15", f)).toBeCloseTo(f.o15, 12);
    expect(modelProb("o25", f)).toBeCloseTo(f.o25, 12);
    expect(modelProb("o35", f)).toBeCloseTo(f.o35, 12);
    expect(modelProb("gg", f)).toBeCloseTo(f.btts, 12);
    expect(modelProb("ht05", f)).toBeCloseTo(f.ht05, 9);
    expect(modelProb("ht15", f)).toBeCloseTo(f.ht15, 9);
    expect(modelProb("h2goal", f)).toBeCloseTo(f.halves!.h2.goal, 9);
  });
  it("ricalcolo indipendente dalla tabella rifatta da zero", () => {
    expect(modelProb("1", f)).toBeCloseTo(sum(1.6, 1.1, (i, j) => i > j), 10);
    expect(modelProb("u25", f)).toBeCloseTo(sum(1.6, 1.1, (i, j) => i + j <= 2), 10);
    expect(modelProb("ng", f)).toBeCloseTo(sum(1.6, 1.1, (i, j) => i === 0 || j === 0), 10);
  });
  it("doppie chance e contrari", () => {
    expect(modelProb("1X", f)).toBeCloseTo(f.home + f.draw, 10);
    expect(modelProb("X2", f)).toBeCloseTo(f.draw + f.away, 10);
    expect(modelProb("12", f)).toBeCloseTo(f.home + f.away, 10);
    expect(modelProb("u15", f)).toBeCloseTo(1 - f.o15, 10);
    expect(modelProb("u25", f)).toBeCloseTo(1 - f.o25, 10);
    expect(modelProb("u35", f)).toBeCloseTo(1 - f.o35, 10);
    expect(modelProb("ng", f)).toBeCloseTo(1 - f.btts, 10);
  });
  it("senza risultati all'intervallo il 2° tempo è stimato (55% dei gol attesi)", () => {
    expect(modelProb("h2goal", { ...f, halves: null })).toBeCloseTo(1 - Math.exp(-0.55 * 2.7), 9);
  });
  it("una giocata che non esiste (es. una bancata) non ha probabilità", () => {
    expect(modelProb("lay:1", f)).toBeNull();
  });
});

describe("stessa partita = combo (una riga, una quota)", () => {
  const f = fc(1.6, 1.1);
  it("1 + Over 2,5 = vittoria in casa meno 1-0 e 2-0", () => {
    const j = modelProb(["1", "o25"], f)!;
    expect(j).toBeCloseTo(sum(1.6, 1.1, (i, k) => i > k && i + k > 2), 10);
    expect(j).toBeCloseTo(sum(1.6, 1.1, (i, k) => i > k) - sum(1.6, 1.1, (i, k) => (i === 1 && k === 0) || (i === 2 && k === 0)), 10);
    // non è il prodotto: le due cose sono legate
    expect(Math.abs(j - modelProb("1", f)! * modelProb("o25", f)!)).toBeGreaterThan(0.005);
  });
  it("giocate incompatibili o già comprese vengono segnalate", () => {
    const m = modelOf(f);
    expect(addToCombo(["1"], "2", m)).toMatchObject({ impossible: true });
    expect(addToCombo(["gg"], "u15", m)).toMatchObject({ impossible: true });
    expect(addToCombo(["1"], "1X", m)).toMatchObject({ redundant: true, impossible: false });
    const ok = addToCombo(["1"], "o25", m);
    expect(ok.impossible || ok.redundant).toBe(false);
    expect(ok.p).toBeCloseTo(modelProb(["1", "o25"], f)!, 12);
    // tempo e finale insieme: si calcola (tabella unica) e non supera la giocata meno probabile
    const mix = modelProb(["1", "ht05"], f)!;
    expect(mix).toBeGreaterThan(0);
    expect(mix).toBeLessThanOrEqual(Math.min(modelProb("1", f)!, modelProb("ht05", f)!));
  });
  it("la logica delle giocate vale in tutti e due gli ordini (non le probabilità)", () => {
    const m = modelOf(f);
    // la nuova giocata rende inutile una già presente: la sostituisce
    expect(addToCombo(["1X"], "1", m)).toMatchObject({ impossible: false, redundant: false, replaces: ["1X"] });
    expect(addToCombo(["o15"], "o25", m)).toMatchObject({ replaces: ["o15"] });
    expect(addToCombo(["1X", "o15"], "1", m)).toMatchObject({ replaces: ["1X"] });
    expect(addToCombo(["o05"], "h2goal", m)).toMatchObject({ replaces: ["o05"] });
    // gol nel 2° tempo vuol dire almeno un gol: Over 0,5 è già compresa anche se i modelli dei tempi danno numeri un po' diversi
    expect(addToCombo(["h2goal"], "o05", m)).toMatchObject({ redundant: true });
    expect(addToCombo(["re:2-1"], "gg", m)).toMatchObject({ redundant: true });
    expect(addToCombo(["re:0-0"], "gg", m)).toMatchObject({ impossible: true });
    expect(addToCombo(["t1:1"], "X", m)).toMatchObject({ impossible: false, redundant: false, replaces: [] });
    expect(addToCombo(["pf:1/2"], "2", m)).toMatchObject({ redundant: true });
    expect(compatible(["1", "X"])).toBe(false);
    expect(compatible(["1", "o25", "gg"])).toBe(true);
    expect(implies(["1"], "1X")).toBe(true);
    expect(implies(["1X"], "1")).toBe(false);
  });
  it("nel conto la combo è una partita sola con la sua quota", () => {
    const c = combine([{ matchId: 7, evs: ["1", "o25"], p: 0.31, odd: 3.1 }, { matchId: 8, evs: ["X"], p: 0.3, odd: 3.2 }]);
    expect(c.n).toBe(2);
    expect(c.combos).toBe(1);
    expect(c.dupes).toBe(0);
    expect(c.p).toBeCloseTo(0.31 * 0.3, 12);
    expect(c.odd).toBeCloseTo(3.1 * 3.2, 12);
    expect(readings(c).map((r) => r.text).join(" ")).toContain("combo");
    expect(combine([{ matchId: 7, p: 0.5, odd: 2 }, { matchId: 7, p: 0.5, odd: 2 }]).dupes).toBe(1);
  });
});

describe("il conto", () => {
  // tre partite: 0,5 · 0,6 · 0,7 con quote 2 · 1,8 · 1,5
  const c = combine([{ matchId: 1, p: 0.5, odd: 2 }, { matchId: 2, p: 0.6, odd: 1.8 }, { matchId: 3, p: 0.7, odd: 1.5 }]);
  it("probabilità, quota equa, quota offerta, implicita, valore atteso", () => {
    expect(c.p).toBeCloseTo(0.21, 12);
    expect(c.fair).toBeCloseTo(1 / 0.21, 10);
    expect(c.odd).toBeCloseTo(5.4, 12);
    expect(c.implied).toBeCloseTo(1 / 5.4, 12);
    expect(c.ev).toBeCloseTo(0.21 * 5.4 - 1, 12); // +0,134
  });
  it("quante partite sbagliate (enumerando gli 8 casi)", () => {
    // una sola sbagliata: 0,5·0,6·0,3 + 0,5·0,4·0,7 + 0,5·0,6·0,7 = 0,09 + 0,14 + 0,21
    expect(c.dist!.all).toBeCloseTo(0.21, 12);
    expect(c.dist!.one).toBeCloseTo(0.44, 12);
    // due: 0,5·0,4·0,3 + 0,5·0,6·0,3 + 0,5·0,4·0,7 = 0,29; tre: 0,5·0,4·0,3 = 0,06
    expect(c.dist!.more).toBeCloseTo(0.29 + 0.06, 12);
  });
  it("i margini si moltiplicano: 5 partite al 5% tolgono il 21,6% della vincita", () => {
    const m = combine(Array.from({ length: 5 }, (_, i) => ({ matchId: i, p: 0.5, odd: 1.9, margin: 0.05 })));
    expect(m.marginCost).toBeCloseTo(1 - 1 / 1.05 ** 5, 12);
    expect(m.marginCost).toBeCloseTo(0.2165, 4);
    expect(combine([{ p: 0.5, odd: 1.9, margin: 0.05 }, { p: 0.5, odd: 1.9 }]).marginCost).toBeNull();
  });
  it("dati mancanti: niente numeri inventati", () => {
    const x = combine([{ p: 0.5, odd: null }, { p: null, odd: 2 }]);
    expect(x.p).toBeNull(); expect(x.odd).toBeNull(); expect(x.ev).toBeNull(); expect(x.dist).toBeNull();
    expect(x.missingP).toBe(1); expect(x.missingOdd).toBe(1);
    expect(combine([]).p).toBeNull();
    expect(combine([{ p: 1.4, odd: 0.5 }]).p).toBeNull(); // valori fuori scala ignorati
  });
});

describe("quote dalle fonti ed esiti", () => {
  const m = { oh: 2, od: 3.4, oa: 4, oo: 1.9, ou: 1.95, ch: null, cd: null, ca: null, co: null, cu: null } as Pick<Match, "oh" | "od" | "oa" | "oo" | "ou" | "ch" | "cd" | "ca" | "co" | "cu">;
  it("quote medie e margine del mercato", () => {
    expect(marketOdds("X", m)).toEqual({ odd: 3.4, margin: 1 / 2 + 1 / 3.4 + 1 / 4 - 1 });
    expect(marketOdds("u25", m).margin).toBeCloseTo(1 / 1.9 + 1 / 1.95 - 1, 12);
    expect(marketOdds("1X", m)).toEqual({ odd: null, margin: null });
    expect(marketOdds(["1", "o25"], m)).toEqual({ odd: null, margin: null }); // la quota della combo la scrive chi gioca
    expect(marketOdds("1", { ...m, oh: null, ch: 2.1, cd: 3.3, ca: 3.6 }).odd).toBe(2.1);
  });
  it("esito a partita giocata", () => {
    const r = (fh: number, fa: number, hh: number | null = null, ha: number | null = null) => ({ fh, fa, hh, ha });
    expect(outcome("1", r(2, 1))).toBe(true);
    expect(outcome("X2", r(2, 1))).toBe(false);
    expect(outcome("o25", r(2, 1))).toBe(true);
    expect(outcome("ng", r(2, 0))).toBe(true);
    expect(outcome("ht05", r(2, 1, 0, 0))).toBe(false);
    expect(outcome("h2goal", r(2, 1, 0, 0))).toBe(true);
    expect(outcome("ht15", r(2, 1))).toBeNull();
    expect(outcome("1", { fh: null, fa: null, hh: null, ha: null })).toBeNull();
    expect(outcome(["1", "o25"], r(2, 1))).toBe(true);
    expect(outcome(["1", "ng"], r(2, 1))).toBe(false);
  });
});

describe("le letture", () => {
  it("1 volta su N", () => {
    expect(oneIn(0.21)).toBe("circa 1 volta su 4,8");
    expect(oneIn(0.5)).toBe("circa 1 volta su 2");
    expect(oneIn(0)).toBe("mai, con queste probabilità");
    expect(oneIn(1e-7)).toBe("meno di 1 volta su un milione");
    expect(oneIn(0.04)).toBe("circa 1 volta su 25");
    expect(oneIn(0.003)).toBe("circa 1 volta su 330");
  });
  it("tono misurato, segno meno tipografico", () => {
    const t = readings(combine([{ matchId: 1, p: 0.5, odd: 1.8 }, { matchId: 2, p: 0.5, odd: 1.8 }])).map((r) => r.text).join(" ");
    expect(t).toContain("25%");
    expect(t).toContain("0,81 €");
    expect(t).toContain("−19%");
    expect(t).not.toMatch(/punta|scommetti|sicur/i);
    const v = readings(combine([{ p: 0.6, odd: 2 }])).map((r) => r.text).join(" ");
    expect(v).toContain("+20%");
    expect(v).toContain("non è una certezza");
  });
});

describe("scelta per scelta", () => {
  it("valore: p × quota − 1", () => {
    expect(legValue(0.5, 2.2)).toBeCloseTo(0.1, 12);
    expect(legValue(0.35, 1.67)).toBeCloseTo(0.35 * 1.67 - 1, 12);
    expect(legValue(null, 2)).toBeNull();
    expect(legValue(0.5, null)).toBeNull();
  });
  it("statistiche di stagione: casa in casa, ospite fuori, solo prima della partita", () => {
    let id = 0;
    const g = (d: number, h: number, a: number, fh: number, fa: number, s = "2026/27") => ({ id: ++id, s, d, h, a, fh, fa, hh: null, ha: null }) as unknown as Match;
    const league = [
      g(1, 1, 9, 2, 1), g(2, 1, 8, 0, 0), g(3, 1, 7, 3, 1), g(4, 1, 6, 1, 2), // casa (squadra 1) in casa: 1 esce 2 volte su 4
      g(1, 9, 2, 1, 0), g(2, 8, 2, 2, 2), g(3, 7, 2, 0, 1),                   // ospite (squadra 2) fuori: 1 esce 1 volta su 3
      g(9, 1, 5, 4, 0), g(2, 1, 4, 5, 0, "2025/26"), g(3, 6, 1, 1, 0),        // dopo la partita, altra stagione, casa fuori: esclusi
    ];
    const s = legStats("1", { h: 1, a: 2, s: "2026/27", d: 5 }, league);
    expect(s.home).toEqual({ hit: 2, n: 4 });
    expect(s.away).toEqual({ hit: 1, n: 3 });
    expect(s.p).toBeCloseTo((2 / 4 + 1 / 3) / 2, 12);
    const o = legStats("o25", { h: 1, a: 2, s: "2026/27", d: 5 }, league);
    expect(o.home).toEqual({ hit: 3, n: 4 }); // 2-1, 3-1, 1-2
    expect(o.away).toEqual({ hit: 1, n: 3 }); // 2-2
  });
  it("punto debole: la scelta che, tolta, fa salire di più la probabilità", () => {
    const legs = [{ matchId: 1, p: 0.8, odd: 1.25 }, { matchId: 2, p: 0.4, odd: 2.4 }, { matchId: 3, p: 0.6, odd: 1.6 }];
    const a = analyze(legs);
    expect(a.weak).toBe(1);
    expect(a.legs[1].without.p).toBeCloseTo(0.8 * 0.6, 12);
    expect(a.legs[1].without.odd).toBeCloseTo(1.25 * 1.6, 12);
    expect(a.legs[0].value).toBeCloseTo(0, 12);
    expect(analyze([{ matchId: 1, p: 0.5, odd: 2 }]).weak).toBeNull();
    const t = legReadings(a, legs.map((l, i) => ({ ...l, name: `P${i}` })), [null, null, null]).map((r) => r.text);
    expect(t[0]).toBe("Il punto debole è P1 (40%): senza, la probabilità sale dal 19% al 48% e la quota scende da 4,80 a 2,00.");
  });
  it("quote sotto l'equa e disaccordo con le statistiche", () => {
    const legs = [{ matchId: 1, p: 0.35, odd: 1.67, name: "Parma – Sassuolo · 1" }, { matchId: 2, p: 0.5, odd: 2, name: "B" }];
    const st = [{ home: { hit: 7, n: 9 }, away: { hit: 4, n: 8 }, p: (7 / 9 + 4 / 8) / 2 }, null];
    const t = legReadings(analyze(legs), legs, st).map((r) => r.text);
    expect(t).toContain("Parma – Sassuolo · 1: la quota offerta (1,67) è sotto quella equa del modello (2,86).");
    expect(t).toContain("Parma – Sassuolo · 1: modello e statistiche non vanno d'accordo (35% contro 64% in stagione). Prudenza.");
  });
});

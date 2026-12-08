// Tutti i mercati: ogni probabilità ricalcolata in modo indipendente (formule chiuse o tabelle rifatte da zero).
import { describe, expect, it } from "vitest";
import { allProbs, groupsOf, isMarket, MARKETS, mixCells, modelOf, perOf, pickLabel, prob, SECTIONS, settle, type MatchModel } from "../src/stats/markets";
import { forecastHalves, probabilities } from "../src/stats/poisson";

const fact = (k: number): number => (k <= 1 ? 1 : k * fact(k - 1));
const po = (k: number, l: number) => (Math.exp(-l) * l ** k) / fact(k);
// tabella del finale rifatta da zero (Poisson + Dixon-Coles con rho −0,1, fino a 10 gol, normalizzata)
function ft(lh: number, la: number) {
  const rho = -0.1, out: { i: number; j: number; p: number }[] = [];
  for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) {
    const tau = i === 0 && j === 0 ? 1 - lh * la * rho : i === 0 && j === 1 ? 1 + lh * rho : i === 1 && j === 0 ? 1 + la * rho : i === 1 && j === 1 ? 1 - rho : 1;
    out.push({ i, j, p: po(i, lh) * po(j, la) * tau });
  }
  const tot = out.reduce((s, c) => s + c.p, 0);
  return out.map((c) => ({ ...c, p: c.p / tot }));
}
const F = (lh: number, la: number, f: (i: number, j: number) => boolean) => ft(lh, la).filter((c) => f(c.i, c.j)).reduce((s, c) => s + c.p, 0);
/** P(casa − ospite = d) con due Poisson indipendenti */
const diff = (lh: number, la: number, f: (d: number) => boolean) => { let s = 0; for (let i = 0; i <= 30; i++) for (let j = 0; j <= 30; j++) if (f(i - j)) s += po(i, lh) * po(j, la); return s; };

const M: MatchModel = { lh: 1.62, la: 1.08, h1: [0.7, 0.48], h2: [0.92, 0.63], halvesFromData: true };
const P = (id: string) => prob([id], M)!;

describe("catalogo", () => {
  it("identificativi unici, tutti raggiungibili dalle sezioni", () => {
    const ids = MARKETS.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    const fromSections = SECTIONS.flatMap((s) => groupsOf(s.id).flatMap((g) => g.sels.map((x) => x.id)));
    expect(fromSections.sort()).toEqual([...ids].sort());
    expect(ids.length).toBeGreaterThan(120);
  });
  it("tiene gli identificativi delle versioni precedenti", () => {
    for (const id of ["1", "X", "2", "1X", "X2", "12", "o15", "u15", "o25", "u25", "o35", "u35", "gg", "ng", "ht05", "ht15", "h2goal"]) expect(isMarket(id)).toBe(true);
    expect(isMarket("lay")).toBe(false);
  });
  it("nomi delle giocate e delle combo", () => {
    expect(pickLabel(["1", "o25"])).toBe("1 + Over 2,5");
    expect(pickLabel(["mg:1-3"])).toBe("Multigol 1-3");
    expect(pickLabel(["eh:-1:1"])).toBe("Handicap casa −1: 1");
    expect(pickLabel(["pf:X/1"])).toBe("Parziale/Finale X/1");
  });
});

describe("mercati sul finale = tabella del modello tarato", () => {
  const { lh, la } = M;
  it("1X2, doppia chance, Over, GG coincidono con la previsione della partita", () => {
    const b = probabilities(lh, la);
    expect(P("1")).toBeCloseTo(b.home, 12); expect(P("X")).toBeCloseTo(b.draw, 12); expect(P("2")).toBeCloseTo(b.away, 12);
    expect(P("o15")).toBeCloseTo(b.o15, 12); expect(P("o25")).toBeCloseTo(b.o25, 12); expect(P("o35")).toBeCloseTo(b.o35, 12); expect(P("gg")).toBeCloseTo(b.btts, 12);
    expect(P("1X")).toBeCloseTo(b.home + b.draw, 12); expect(P("12")).toBeCloseTo(b.home + b.away, 12);
  });
  it("Under/Over da 0,5 a 5,5, multigol, somma gol, pari/dispari", () => {
    for (const t of [0, 1, 2, 3, 4, 5]) {
      expect(P(`o${t}5`)).toBeCloseTo(F(lh, la, (i, j) => i + j >= t + 1), 12);
      expect(P(`u${t}5`) + P(`o${t}5`)).toBeCloseTo(1, 12);
    }
    expect(P("mg:2-4")).toBeCloseTo(F(lh, la, (i, j) => [2, 3, 4].includes(i + j)), 12);
    expect(P("mg:1-5")).toBeCloseTo(1 - F(lh, la, (i, j) => i + j === 0 || i + j > 5), 12);
    let sg = 0;
    for (const n of ["0", "1", "2", "3", "4", "5", "6+"]) sg += P(`sg:${n}`);
    expect(sg).toBeCloseTo(1, 12);
    expect(P("sg:3")).toBeCloseTo(F(lh, la, (i, j) => i + j === 3), 12);
    expect(P("pari")).toBeCloseTo(F(lh, la, (i, j) => [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20].includes(i + j)), 12);
    expect(P("pari") + P("dispari")).toBeCloseTo(1, 12);
  });
  it("risultato esatto: i 25 risultati più 'altro' fanno 1", () => {
    expect(P("re:2-1")).toBeCloseTo(F(lh, la, (i, j) => i === 2 && j === 1), 12);
    let s = P("re:altro");
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) s += P(`re:${i}-${j}`);
    expect(s).toBeCloseTo(1, 12);
  });
  it("gol delle squadre, multigol squadra, vince a zero, handicap", () => {
    expect(P("h:o15")).toBeCloseTo(F(lh, la, (i) => i >= 2), 12);
    expect(P("a:u05")).toBeCloseTo(F(lh, la, (_, j) => j === 0), 12);
    expect(P("mgh:1-3")).toBeCloseTo(F(lh, la, (i) => i >= 1 && i <= 3), 12);
    expect(P("mga:2-3")).toBeCloseTo(F(lh, la, (_, j) => j === 2 || j === 3), 12);
    expect(P("w0:1")).toBeCloseTo(F(lh, la, (i, j) => j === 0 && i >= 1), 12);
    expect(P("w0:2")).toBeCloseTo(F(lh, la, (i, j) => i === 0 && j >= 1), 12);
    // casa −1: vince il segno 1 se vince di 2 o più, X se vince di 1, 2 negli altri casi
    expect(P("eh:-1:1")).toBeCloseTo(F(lh, la, (i, j) => i - j >= 2), 12);
    expect(P("eh:-1:X")).toBeCloseTo(F(lh, la, (i, j) => i - j === 1), 12);
    expect(P("eh:+1:2")).toBeCloseTo(F(lh, la, (i, j) => j - i >= 2), 12);
    expect(P("eh:+1:1") + P("eh:+1:X") + P("eh:+1:2")).toBeCloseTo(1, 12);
  });
});

describe("mercati di un tempo = modello per tempi (Poisson indipendenti)", () => {
  const [a1, b1] = M.h1, [a2, b2] = M.h2, L1 = a1 + b1, L2 = a2 + b2;
  it("Under/Over e Goal del 1° e 2° tempo con le formule chiuse", () => {
    expect(P("ht05")).toBeCloseTo(1 - Math.exp(-L1), 9);
    expect(P("ht15")).toBeCloseTo(1 - Math.exp(-L1) * (1 + L1), 9);
    expect(P("t1:u25")).toBeCloseTo(Math.exp(-L1) * (1 + L1 + L1 ** 2 / 2), 9);
    expect(P("h2goal")).toBeCloseTo(1 - Math.exp(-L2), 9);
    expect(P("t2:o15")).toBeCloseTo(1 - Math.exp(-L2) * (1 + L2), 9);
    expect(P("t1:gg")).toBeCloseTo((1 - Math.exp(-a1)) * (1 - Math.exp(-b1)), 9);
    expect(P("t2:ng")).toBeCloseTo(1 - (1 - Math.exp(-a2)) * (1 - Math.exp(-b2)), 9);
  });
  it("esito del tempo e doppia chance del 1° tempo", () => {
    expect(P("t1:1")).toBeCloseTo(diff(a1, b1, (d) => d > 0), 9);
    expect(P("t1:X")).toBeCloseTo(diff(a1, b1, (d) => d === 0), 9);
    expect(P("t2:2")).toBeCloseTo(diff(a2, b2, (d) => d < 0), 9);
    expect(P("t1:X2")).toBeCloseTo(diff(a1, b1, (d) => d <= 0), 9);
    expect(P("t1:re:1-0")).toBeCloseTo(po(1, a1) * po(0, b1), 12);
    let s = P("t1:re:altro");
    for (const r of ["0-0", "1-0", "0-1", "1-1", "2-0", "0-2", "2-1", "1-2", "2-2"]) s += P(`t1:re:${r}`);
    expect(s).toBeCloseTo(1, 9);
  });
  it("tempo con più gol e gol in entrambi i tempi coincidono con la sezione Tempi", () => {
    // stessa formula della sezione Tempi (gol totali dei due tempi come due Poisson indipendenti)
    let more2 = 0, more1 = 0;
    for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) { const q = po(i, L1) * po(j, L2); if (j > i) more2 += q; else if (i > j) more1 += q; }
    expect(P("tpg:2")).toBeCloseTo(more2, 6);
    expect(P("tpg:1")).toBeCloseTo(more1, 6);
    expect(P("tpg:1") + P("tpg:X") + P("tpg:2")).toBeCloseTo(1, 7);
    expect(P("et:si")).toBeCloseTo((1 - Math.exp(-L1)) * (1 - Math.exp(-L2)), 7);
  });
  it("senza risultati all'intervallo: 45% dei gol nel 1° tempo, come 'Gol nel 1° tempo' della previsione", () => {
    const b = probabilities(1.5, 1.2);
    const m = modelOf({ lh: 1.5, la: 1.2, halves: null });
    expect(prob(["ht05"], m)).toBeCloseTo(b.ht05, 9);
    expect(prob(["ht15"], m)).toBeCloseTo(b.ht15, 9);
    expect(m.halvesFromData).toBe(false);
  });
});

describe("tabella unica 1° tempo × finale", () => {
  const cells = mixCells(M);
  it("dà esattamente il finale del modello tarato e il 1° tempo del modello per tempi", () => {
    const f = ft(M.lh, M.la);
    let worst = 0;
    for (const c of f) worst = Math.max(worst, Math.abs(cells.filter((x) => x.s.h === c.i && x.s.a === c.j).reduce((s, x) => s + x.p, 0) - c.p));
    expect(worst).toBeLessThan(1e-8);
    expect(cells.filter((x) => x.s.h1 === 1 && x.s.a1 === 0).reduce((s, x) => s + x.p, 0)).toBeCloseTo(po(1, M.h1[0]) * po(0, M.h1[1]) / (1 - 1e-12), 4);
    expect(cells.every((x) => x.p >= 0 && x.s.h1 + x.s.h2 === x.s.h)).toBe(true);
  });
  it("Parziale/Finale: le righe danno l'esito del 1° tempo, le colonne l'esito finale", () => {
    for (const b of ["1", "X", "2"]) expect(["1", "X", "2"].reduce((s, a) => s + P(`pf:${a}/${b}`), 0)).toBeCloseTo(P(b), 6);
    for (const a of ["1", "X", "2"]) expect(["1", "X", "2"].reduce((s, b) => s + P(`pf:${a}/${b}`), 0)).toBeCloseTo(P(`t1:${a}`), 4);
  });
  it("il 2° tempo della tabella unica resta vicino al modello per tempi", () => {
    // non è un vincolo esatto: controllo che lo scarto resti piccolo su valori realistici
    const o05 = cells.filter((x) => x.s.h2 + x.s.a2 > 0).reduce((s, x) => s + x.p, 0);
    expect(Math.abs(o05 - P("h2goal"))).toBeLessThan(0.03);
  });
});

describe("combo sulla stessa partita", () => {
  it("1 + Over 2,5 = somma dei risultati in cui escono tutti e due", () => {
    expect(prob(["1", "o25"], M)).toBeCloseTo(F(M.lh, M.la, (i, j) => i > j && i + j > 2), 12);
    expect(prob(["1", "o25"], M)).not.toBeCloseTo(P("1") * P("o25"), 3);
  });
  it("giocate che non possono uscire insieme danno 0, una giocata contenuta nell'altra non cambia nulla", () => {
    expect(prob(["1", "2"], M)).toBe(0);
    expect(prob(["re:0-0", "gg"], M)).toBe(0);
    expect(prob(["1", "1X"], M)).toBeCloseTo(P("1"), 12);
  });
  it("1° e 2° tempo insieme: tempi indipendenti", () => {
    expect(perOf(["ht05", "h2goal"])).toBe("hh");
    expect(prob(["ht05", "h2goal"], M)).toBeCloseTo(P("ht05") * P("h2goal"), 7);
  });
  it("tempo e finale insieme: tabella unica, mai sopra la giocata meno probabile", () => {
    expect(perOf(["1", "ht05"])).toBe("mix");
    const p = prob(["1", "t1:1"], M)!;
    expect(p).toBeCloseTo(P("pf:1/1"), 9);
    expect(p).toBeLessThanOrEqual(Math.min(P("1"), P("t1:1")));
    expect(prob(["1", "lay"], M)).toBeNull();
  });
});

describe("tutti i mercati in un colpo solo", () => {
  it("allProbs coincide con prob giocata per giocata", () => {
    const all = allProbs(M);
    for (const s of MARKETS) expect(all.get(s.id)).toBeCloseTo(P(s.id), 12);
  });
  it("su un modello vero (con forecastHalves) i numeri restano tra 0 e 1", () => {
    const mk = (d: number, h: number, a: number, fh: number, fa: number, hh: number, ha: number) => ({ id: d * 100 + h, lg: "I1", s: "2526", d, h, a, fh, fa, hh, ha } as never);
    const league = Array.from({ length: 60 }, (_, k) => mk(k, k % 6, (k + 1) % 6, k % 4, (k + 2) % 3, Math.min(k % 4, 1), (k + 2) % 3 > 1 ? 1 : 0));
    const halves = forecastHalves(league, league.filter((m: { h: number }) => m.h === 0), league.filter((m: { a: number }) => m.a === 1))!;
    const m = modelOf({ lh: 1.4, la: 1.1, halves });
    for (const [, p] of allProbs(m)) { expect(p).toBeGreaterThanOrEqual(0); expect(p).toBeLessThanOrEqual(1 + 1e-9); }
  });
});

describe("esito a partita giocata", () => {
  const m = { fh: 2, fa: 1, hh: 0, ha: 1 };
  it("finale, tempi, parziale/finale e combo", () => {
    expect(settle(["1"], m)).toBe(true);
    expect(settle(["mg:2-4", "gg"], m)).toBe(true);
    expect(settle(["re:2-1"], m)).toBe(true);
    expect(settle(["eh:-1:X"], m)).toBe(true);
    expect(settle(["t1:2"], m)).toBe(true);
    expect(settle(["t2:1"], m)).toBe(true);
    expect(settle(["pf:2/1"], m)).toBe(true);
    expect(settle(["tpg:2"], m)).toBe(true);
    expect(settle(["et:si"], m)).toBe(true);
    expect(settle(["1", "u25"], m)).toBe(false);
    expect(settle(["w0:1"], m)).toBe(false);
  });
  it("senza 1° tempo i mercati dei tempi restano da decidere, quelli sul finale no", () => {
    const n = { fh: 1, fa: 1, hh: null, ha: null };
    expect(settle(["X"], n)).toBe(true);
    expect(settle(["ht05"], n)).toBeNull();
    expect(settle(["X", "ht05"], n)).toBeNull();
    expect(settle(["1"], { fh: null, fa: null, hh: null, ha: null })).toBeNull();
  });
});

// 1.38: stima dalle quote prese prima del via, percentuali alte e basse, commissione unica, freno dopo una perdita.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clampComm, commText, getComm } from "../src/data/commission";
import { brake } from "../src/data/control";
import type { MatchQuotes, Trade } from "../src/data/personal";
import { selectionWon } from "../src/data/trades";
import type { Match } from "../src/data/types";
import { HI, estimates, level, watchlist } from "../src/stats/highlights";
import { canJudge, goalsFromOdds, goalsNote, preGoals, splitTotal, totalFromOver, writtenBefore } from "../src/stats/implied";
import { probabilities } from "../src/stats/poisson";
import { tone } from "../src/ui/components/common";

const KO = 29_000_000; // minuti
let nid = 0;
const mk = (p: Partial<Match> = {}): Match => ({
  i: 0, id: ++nid, lg: "I1", s: "2026/27", d: 20100, ko: KO, h: 1, a: 2, fh: null, fa: null, hh: null, ha: null, shh: null, sha: null, soh: null, soa: null,
  coh: null, coa: null, yeh: null, yea: null, reh: null, rea: null, oh: null, od: null, oa: null, oo: null, ou: null, ch: null, cd: null, ca: null, co: null, cu: null, bh: null, bd: null, ba: null, ...p,
} as Match);

// quote dell'archivio → gol attesi, ricalcolati a parte (Python, bisezione su una tabella di Poisson propria)
const ROWS: [number[], [number, number]][] = [
  [[2.0, 3.76, 3.38, 1.54, 2.43], [1.8065, 1.3555]], [[1.4, 4.84, 6.82, 1.49, 2.51], [2.2856, 0.9501]], [[2.45, 2.9, 3.17, 2.3, 1.59], [1.2473, 1.0708]],
  [[1.7, 3.5, 4.97, 2.24, 1.61], [1.5544, 0.7994]], [[1.19, 7.04, 14.88, 1.46, 2.64], [2.672, 0.6446]], [[2.8, 2.9, 2.78, 2.55, 1.49], [1.0818, 1.0866]],
  [[2.64, 3.66, 2.42, 1.53, 2.39], [1.5377, 1.6129]], [[1.92, 3.27, 3.84, 2.03, 1.7], [1.5032, 0.9951]], [[3.34, 3.22, 2.08, 2.03, 1.71], [1.0765, 1.4275]],
  [[2.34, 3.24, 2.76, 1.86, 1.85], [1.3983, 1.2703]],
];
const odds = ([h, d, a, o, u]: number[]) => ({ h, d, a, o, u });

describe("gol attesi dalle quote", () => {
  it("danno gli stessi numeri del ricalcolo indipendente", () => {
    for (const [o, [lh, la]] of ROWS) {
      const g = goalsFromOdds(odds(o), null)!;
      expect(g.src).toBe("quote");
      expect(g.lh).toBeCloseTo(lh, 2); expect(g.la).toBeCloseTo(la, 2);
    }
  });
  it("riproducono l'Over 2,5 e la differenza 1 − 2 delle quote senza margine", () => {
    for (const [o] of ROWS) {
      const g = goalsFromOdds(odds(o), null)!, p = probabilities(g.lh, g.la), s = 1 / o[0] + 1 / o[1] + 1 / o[2];
      expect(p.o25).toBeCloseTo(1 / o[3] / (1 / o[3] + 1 / o[4]), 2);
      expect(p.home - p.away).toBeCloseTo((1 / o[0] - 1 / o[2]) / s, 3);
    }
  });
  it("totale e divisione tornano indietro", () => {
    for (const t of [1.6, 2.7, 4.1]) expect(totalFromOver(1 - Math.exp(-t) * (1 + t + (t * t) / 2))).toBeCloseTo(t, 6);
    const p = probabilities(1.7, 0.9), [h, a] = splitTotal(2.6, p.home - p.away);
    expect(h).toBeCloseTo(1.7, 3); expect(a).toBeCloseTo(0.9, 3);
  });
  it("quote impossibili o a metà: niente stima dalle quote", () => {
    expect(goalsFromOdds({ h: 2, d: null, a: 3.4, o: 1.9, u: 1.9 }, 2.7)).toBeNull();
    expect(goalsFromOdds({ h: 1.5, d: 2, a: 2, o: 1.9, u: 1.9 }, 2.7)).toBeNull(); // margine 67%
    expect(goalsFromOdds({ h: 2, d: 3.6, a: 3.8, o: null, u: 1.9 }, null)).toBeNull(); // manca l'Over e non ci sono statistiche
    expect(goalsFromOdds({ h: 2, d: 3.6, a: 3.8, o: null, u: 1.9 }, 2.7)!.src).toBe("quote1x2");
  });
});

describe("da dove parte la diretta", () => {
  const fc = { lh: 2.4, la: 0.6 }, dl = { oh: 2.0, od: 3.76, oa: 3.38, oo: 1.54, ou: 2.43 };
  const written = (min: number, h = 1.4): MatchQuotes => ({ snaps: [{ t: (KO + min) * 60000, label: "ingresso", ex: "exchange", comm: 5, q: { "1": { b: h }, X: { b: 4.84 }, "2": { b: 6.82 } } }] });
  it("quote scaricate prima delle statistiche; senza quote restano le statistiche, senza giudizio", () => {
    expect(preGoals(mk(dl), fc)).toMatchObject({ src: "quote", mine: false });
    expect(preGoals(mk(dl), null)!.lh).toBeCloseTo(1.8065, 2); // basta la quota, anche senza statistiche
    const s = preGoals(mk(), fc)!;
    expect(s).toEqual({ ...fc, src: "stat", mine: false });
    expect(canJudge(s.src, "o25")).toBe(false); expect(goalsNote(s)).toContain("Mancano le quote");
    expect(preGoals(mk(), null)).toBeNull();
  });
  it("la chiusura vale se mancano le quote della vigilia", () => {
    expect(preGoals(mk({ ch: 2.0, cd: 3.76, ca: 3.38, co: 1.54, cu: 2.43 }), fc)!.lh).toBeCloseTo(1.8065, 2);
  });
  it("le tue quote valgono se scritte prima del via, quelle scritte dopo sono già in diretta", () => {
    const before = preGoals(mk(dl), fc, written(-30))!, after = preGoals(mk(dl), fc, written(10))!;
    expect(before.mine).toBe(true); expect(before.lh).toBeGreaterThan(after.lh);
    expect(after).toMatchObject({ mine: false }); expect(after.lh).toBeCloseTo(1.8065, 2);
    expect(preGoals(mk({ ...dl, ko: null }), fc, written(-30))!.mine).toBe(false);
  });
  it("con solo l'1X2 si giudica l'1X2 e non i gol", () => {
    const g = preGoals(mk({ oh: 2, od: 3.76, oa: 3.38 }), fc)!;
    expect(g.src).toBe("quote1x2"); expect(g.lh + g.la).toBeCloseTo(3, 6);
    expect(["1", "X", "2"].every((k) => canJudge(g.src, k))).toBe(true); expect(canJudge(g.src, "o25")).toBe(false); expect(canJudge(g.src, "gg")).toBe(false);
  });
  it("back e lay: vale il prezzo in mezzo; una bozza senza ora non conta", () => {
    const q: MatchQuotes = { snaps: [], draft: { "1": { b: 2, l: 2.1 } }, draftT: (KO - 5) * 60000 };
    expect(writtenBefore(q, KO).h).toBeCloseTo(Math.sqrt(2 * 2.1), 10);
    expect(writtenBefore({ snaps: [], draft: q.draft }, KO).h).toBeNull();
  });
});

describe("percentuali alte e basse", () => {
  it("gol nel 1° tempo: 44,5% dei gol attesi, il resto nel secondo", () => {
    const e = estimates({ lh: 1.8, la: 1.4 });
    expect(e.ht05).toBeCloseTo(1 - Math.exp(-3.2 * 0.445), 10);
    expect(e.h2).toBeCloseTo(1 - Math.exp(-3.2 * 0.555), 10);
    expect(e.o25 + e.u25).toBeCloseTo(1, 10);
  });
  it("verde e rosso solo con le quote, e la media sta in mezzo alle soglie", () => {
    expect(level("ht05", 0.76, "quote")).toBe("hi"); expect(level("ht05", 0.7, "quote")).toBe("mid"); expect(level("ht05", 0.64, "quote")).toBe("lo");
    expect(level("ht05", 0.9, "stat")).toBeNull(); expect(level("gg", 0.9, "quote1x2")).toBeNull();
    for (const d of Object.values(HI)) { expect(d.lo * 100).toBeLessThan(d.avg); expect(d.hi * 100).toBeGreaterThan(d.avg); expect(d.real).toBeGreaterThan(d.avg); }
  });
  it("Da seguire: solo partite da giocare, con le quote e almeno una percentuale alta; la più staccata per prima", () => {
    const goals = mk({ oh: 1.4, od: 4.84, oa: 6.82, oo: 1.3, ou: 3.4 }), some = mk({ oh: 2, od: 3.76, oa: 3.38, oo: 1.54, ou: 2.43 }), none = mk({ oh: 2.34, od: 3.24, oa: 2.76, oo: 1.86, ou: 1.85 });
    const list = watchlist([none, some, goals, { ...goals, id: 999, fh: 1, fa: 0 } as Match, mk()]);
    expect(list.map((x) => x.m.id)).toEqual([goals.id, some.id]);
    expect(list[0].tags.map((t) => t.k)).toContain("ht05");
  });
  it("colore rispetto alla media: con poche partite serve uno scarto grande", () => {
    expect(tone(100, 70, 4)).toBe(""); expect(tone(80, 70, 8)).toBe(""); expect(tone(95, 70, 8)).toBe("h4"); expect(tone(80, 70, 100)).toBe("h5");
    expect(tone(40, 70, 19)).toBe("h1"); expect(tone(40, 70, 19, true)).toBe("h5"); expect(tone(null, 70, 19)).toBe(""); expect(tone(50, null, 19)).toBe("");
  });
});

describe("commissione unica", () => {
  const mem = new Map<string, string>();
  beforeEach(() => { mem.clear(); vi.stubGlobal("localStorage", { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) }); });
  it("riprende quella scritta prima in Strategie o in Mercati, altrimenti 5", () => {
    expect(getComm()).toBe(5);
    mem.set("ta.mkt.comm", '{"betfair":4.5,"betflag":2,"book":0}'); expect(getComm()).toBe(4.5);
    mem.set("ta.mkt.ex", '"betflag"'); expect(getComm()).toBe(2);
    mem.set("ta.strat.f", '{"commission":3}'); expect(getComm()).toBe(3);
    mem.set("ta.comm", "0"); expect(getComm()).toBe(0);
    mem.set("ta.comm", "rotto"); expect(getComm()).toBe(3);
  });
  it("limiti e testo", () => { expect(clampComm(null)).toBe(5); expect(clampComm(-1)).toBe(0); expect(clampComm(50)).toBe(20); expect(commText(4.5)).toBe("4,5%"); });
});

describe("freno prima di un nuovo trade", () => {
  const D = "2026-12-29", NOW = 1_800_000_000_000, set = { cap: 100, pct: 2, dl: 10 };
  const t = (o: Partial<Trade>): Trade => ({ id: NOW - 7_200_000 - ++nid, d: D, lg: "", m: "A – B", mk: "1", mkey: "1", side: "back", q: 2, s: 2, comm: 5, res: "lost", exitpl: null, upd: NOW - 600_000, ...o });
  it("pausa di 30 minuti dopo una perdita, poi solo la domanda", () => {
    const b = brake([t({})], set, D, NOW)!;
    expect(b.k).toBe("pause"); expect(b.text).toContain("10 minuti fa"); expect(b.text).toContain("ancora 20 minuti"); expect(b.up).toBeNull();
    expect(brake([t({ upd: NOW - 31 * 60000 })], set, D, NOW)!.k).toBe("loss");
  });
  it("limite del giorno raggiunto", () => { const b = brake([t({ s: 10 })], set, D, NOW)!; expect(b.k).toBe("limit"); expect(b.text).toContain("−10,00 €"); });
  it("dice se il rischio è più alto dell'ultima perdita (per il lay conta il rischio, non la puntata)", () => {
    expect(brake([t({})], set, D, NOW, { side: "back", q: 2, s: 5 })!.up).toContain("5,00 €");
    expect(brake([t({})], set, D, NOW, { side: "lay", q: 5, s: 1 })!.up).toContain("4,00 €");
    expect(brake([t({})], set, D, NOW, { side: "back", q: 5, s: 2 })!.up).toBeNull();
  });
  it("niente freno: ultimo chiuso in utile, perdite di ieri, simulati, rimborsi, giornata vuota", () => {
    expect(brake([t({ upd: NOW - 900_000 }), t({ res: "won", upd: NOW - 60_000 })], set, D, NOW)).toBeNull();
    expect(brake([t({ d: "2026-12-28" })], set, D, NOW)).toBeNull();
    expect(brake([t({ sim: 1 })], set, D, NOW)).toBeNull();
    expect(brake([t({ res: "void" }), t({ res: "open" })], set, D, NOW)).toBeNull();
    expect(brake([], set, D, NOW)).toBeNull();
  });
});

describe("mercati nuovi del registro", () => {
  it("Over 0,5, Over 4,5 e Under 4,5", () => {
    const r = (fh: number, fa: number) => ["o05", "o45", "u45"].map((k) => selectionWon(k, mk({ fh, fa })));
    expect(r(0, 0)).toEqual([false, false, true]); expect(r(3, 2)).toEqual([true, true, false]); expect(r(2, 2)).toEqual([true, false, true]);
  });
});

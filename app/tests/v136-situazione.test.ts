import { describe, expect, it } from "vitest";
import type { Match } from "../src/data/types";
import { goalBy, liveProbabilities, nextGoal } from "../src/stats/live";
import { breakEven, EDGE, expected, valueLine, verdict } from "../src/stats/signals";
import { agree, candidates, countAt, situation, sitProb, SIT_MIN, withinMarks } from "../src/stats/situation";
import { groupOf } from "../src/stats/similar";

const mk = (o: Partial<Match>) => ({ i: 0, id: 1, lg: "I1", s: "2025/26", d: 100, ko: null, h: 1, a: 2, fh: null, fa: null, hh: null, ha: null, gm: null, gb: null, ch: 1.8, ca: 4.2, ...o }) as Match;

describe("partite come questa, adesso", () => {
  // la partita di oggi: favorita in casa a 1,70 (fascia 1,50–1,99)
  const m = mk({ id: 999, d: 1000, ch: 1.7, ca: 4.5 });
  const arch = [
    mk({ id: 1, gm: "12h,70a,80h", fh: 2, fa: 1, hh: 1, ha: 0 }),           // al 67' 1-0
    mk({ id: 2, gm: "20h,50a", fh: 1, fa: 1, hh: 1, ha: 0 }),               // 1-1, poi niente
    mk({ id: 3, gm: "30h,60a,85a", fh: 1, fa: 2, hh: 1, ha: 0 }),           // 1-1, poi gol ospite all'85'
    mk({ id: 4, gm: "10h,47a", fh: 1, fa: 1, hh: 1, ha: 1 }),               // 1-1 nel recupero del 1° tempo
    mk({ id: 5, gm: "20h,50a", fh: 1, fa: 1, hh: 1, ha: 0, ch: 1.3 }),      // altra fascia: fuori
    mk({ id: 6, gm: "20h,50a", fh: 1, fa: 1, hh: 1, ha: 0, d: 1001 }),      // giocata dopo: fuori
    mk({ id: 999, gm: "20h,50a", fh: 1, fa: 1, hh: 1, ha: 0 }),             // è la partita stessa: fuori
    mk({ id: 7, gm: "20h,50a", fh: 1, fa: 1, hh: 1, ha: 0, lg: "E0" }),     // altro campionato
    mk({ id: 8, gm: "20,30", fh: 1, fa: 1, hh: 1, ha: 1 }),                 // squadre dei gol ignote
    mk({ id: 9, gm: null, fh: 1, fa: 1, hh: 1, ha: 0 }),                    // senza minuti
  ];

  it("conto fatto a mano: 1-1 al 67'", () => {
    const { s, group } = situation(m, arch, { min: 67, h: 1, a: 1 }, "I1");
    expect(group).toEqual({ fav: "h", band: 1 });
    expect(s.n).toBe(3);
    expect([s.home, s.draw, s.away]).toEqual([0, 2, 1]);
    expect(s.more).toBe(1);
    expect(s.over.slice(0, 4)).toEqual([3, 3, 1, 0]);
    expect(s.btts).toBe(3);
    expect([s.nextH, s.nextA, s.nextN]).toEqual([0, 1, 3]);
    expect(s.within).toEqual([{ t: 77, k: 0 }, { t: 87, k: 1 }]);
    // con tutti i campionati entra anche la partita inglese
    expect(situation(m, arch, { min: 67, h: 1, a: 1 }, null).s.n).toBe(4);
  });

  it("recupero del 1° tempo, intervallo e squadre ignote", () => {
    // al 44' la partita 4 è ancora 1-0; all'intervallo è 1-1
    expect(situation(m, arch, { min: 44, h: 1, a: 1 }, "I1").s.n).toBe(0);
    expect(situation(m, arch, { min: 45, h: 1, a: 1 }, "I1").s.n).toBe(1);
    // dal 40' il gol del 47' (recupero) arriva "entro il 50'"
    const s40 = situation(m, arch, { min: 40, h: 1, a: 0 }, "I1").s;
    expect(s40.within.find((w) => w.t === 50)!.k).toBeGreaterThanOrEqual(1);
    // la partita con le squadre ignote conta finché è 0-0 (al 10'), non dopo
    expect(situation(m, arch, { min: 10, h: 0, a: 0 }, "I1").s.n).toBe(4);
  });

  it("percentuali dei mercati e accordo", () => {
    const { s } = situation(m, arch, { min: 67, h: 1, a: 1 }, "I1");
    expect(sitProb("X", s)).toBeCloseTo(2 / 3, 10);
    expect(sitProb("o25", s)).toBeCloseTo(1 / 3, 10);
    expect(sitProb("u35", s)).toBeCloseTo(1, 10);
    expect(sitProb("ng", s)).toBeCloseTo(0, 10);
    expect(sitProb("h1o05", s)).toBeNull();
    expect(agree(0.5, 0.52, 50)).toBe("few");
    expect(agree(0.5, 0.52, 1000)).toBe("same");            // margine ±3,1 punti
    expect(agree(0.45, 0.52, 1000)).toBe("higher");
    expect(agree(0.6, 0.52, 1000)).toBe("lower");
    expect(SIT_MIN).toBe(100);
    expect(withinMarks(85)).toEqual([]);
  });

  it("ricalcolo indipendente su 3.000 partite inventate", () => {
    // generatore con seme: minuti e squadre a caso, risultato all'intervallo coerente
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const all: Match[] = [];
    for (let i = 0; i < 3000; i++) {
      const goals: { min: number; half: 1 | 2; side: "h" | "a" }[] = [];
      const n1 = Math.floor(rnd() * 3), n2 = Math.floor(rnd() * 4);
      for (let k = 0; k < n1; k++) goals.push({ min: 1 + Math.floor(rnd() * 49), half: 1, side: rnd() < 0.55 ? "h" : "a" });   // fino al 45+4
      for (let k = 0; k < n2; k++) goals.push({ min: 46 + Math.floor(rnd() * 50), half: 2, side: rnd() < 0.55 ? "h" : "a" });  // fino al 90+5
      goals.sort((x, y) => x.half - y.half || x.min - y.min);
      const fh = goals.filter((g) => g.side === "h").length, fa = goals.length - fh;
      const hh = goals.filter((g) => g.half === 1 && g.side === "h").length, ha = goals.filter((g) => g.half === 1).length - hh;
      const fav = rnd() < 0.5 ? { ch: 1.7, ca: 4.5 } : { ch: 3, ca: 1.6 };
      all.push(mk({ id: i + 1, d: i % 900, gm: goals.map((g) => `${g.min}${g.side}`).join(","), fh, fa, hh, ha, ...fav }));
    }
    // altro modo di contare: ogni gol ha una "posizione" sull'orologio del conto
    // (recupero del 1° tempo = 45, recupero del 2° = oltre 90)
    const pos = (min: number, half: 1 | 2) => (half === 1 ? Math.min(min, 45) : min > 90 ? 90.5 : min);
    const brute = (min: number, h: number, a: number) => {
      const out = { n: 0, draw: 0, more: 0, o25: 0, nextH: 0, nextN: 0, w10: 0 };
      for (const x of all) {
        if (x.d >= m.d) continue;
        if (!(x.ch === 1.7)) continue; // stessa favorita e fascia della partita di oggi
        const toks = x.gm ? x.gm.split(",") : [];
        const hht = x.hh! + x.ha!;
        const gs = toks.map((t, k) => ({ p: pos(Number(t.slice(0, -1)), k < hht ? 1 : 2), side: t.slice(-1) }));
        const pre = gs.filter((g) => g.p <= min), aft = gs.filter((g) => g.p > min);
        if (pre.filter((g) => g.side === "h").length !== h || pre.filter((g) => g.side === "a").length !== a) continue;
        out.n++;
        if (x.fh === x.fa) out.draw++;
        if (aft.length) out.more++;
        if (x.fh! + x.fa! > 2) out.o25++;
        out.nextN++;
        if (aft.length && aft[0].side === "h") out.nextH++;
        const T = min + 10;
        if (T < 90 && aft.some((g) => g.p <= T)) out.w10++;
      }
      return out;
    };
    const cand = candidates(m, all, "I1").list;
    let checked = 0;
    for (const [min, h, a] of [[0, 0, 0], [20, 1, 0], [44, 0, 0], [45, 1, 1], [46, 1, 0], [60, 0, 1], [67, 1, 1], [75, 2, 1], [89, 1, 2], [90, 0, 0]]) {
      const s = countAt(cand, { min, h, a }), b = brute(min, h, a);
      expect(s.n).toBe(b.n); expect(s.draw).toBe(b.draw); expect(s.more).toBe(b.more); expect(s.over[2]).toBe(b.o25);
      expect(s.nextH).toBe(b.nextH); expect(s.nextN).toBe(b.nextN);
      if (min + 10 < 90) expect(s.within[0].k).toBe(b.w10);
      checked += s.n;
    }
    expect(checked).toBeGreaterThan(500);
  });
});

describe("di valore, al limite, no", () => {
  it("back al 50% con commissione 5%: le tre quote", () => {
    const v = valueLine("back", 0.5, 5);
    expect(v.even).toBeCloseTo(1 + 0.5 / (0.5 * 0.95), 10);
    expect(v.value).toBeCloseTo(1 + 0.53 / (0.47 * 0.95), 10);
    expect(v.none).toBeCloseTo(1 + 0.47 / (0.53 * 0.95), 10);
    // alla quota "di valore" la resa è zero anche con la stima più bassa di 3 punti
    expect(expected("back", v.value!, 0.5 - EDGE, 5)).toBeCloseTo(0, 10);
    expect(verdict("back", 2.2, 0.5, 5)).toBe("value");
    expect(verdict("back", 2.0, 0.5, 5)).toBe("thin");
    expect(verdict("back", 1.9, 0.5, 5)).toBe("no");
  });
  it("lay: di valore da una quota in giù", () => {
    const v = valueLine("lay", 0.3, 5);
    expect(v.value).toBeCloseTo(breakEven("lay", 0.33, 5)!, 10);
    expect(v.none).toBeCloseTo(breakEven("lay", 0.27, 5)!, 10);
    expect(v.value!).toBeLessThan(v.even!); expect(v.even!).toBeLessThan(v.none!);
    expect(expected("lay", v.value!, 0.3 + EDGE, 5)).toBeCloseTo(0, 10);
    expect(verdict("lay", v.value! - 0.01, 0.3, 5)).toBe("value");
    expect(verdict("lay", v.even!, 0.3, 5)).toBe("thin");
    expect(verdict("lay", v.none! + 0.01, 0.3, 5)).toBe("no");
  });
  it("stime agli estremi: mai di valore con il margine, mai bocciate senza", () => {
    expect(valueLine("back", 0.02).value).toBeNull();
    expect(verdict("back", 1000, 0.02)).toBe("thin");
    expect(valueLine("lay", 0.99).value).toBeNull();
    expect(verdict("lay", 1.01, 0.99)).toBe("thin");
  });
});

describe("gol entro un minuto", () => {
  it("coincide con 'Entro quando arriva il gol' e cresce col tempo", () => {
    for (const st of [{ min: 0, h: 0, a: 0 }, { min: 40, h: 1, a: 0 }, { min: 67, h: 1, a: 1 }]) {
      const p = liveProbabilities(1.6, 1.1, st), f = goalBy(1.6, 1.1, st, p), ng = nextGoal(1.6, 1.1, st, p);
      for (const x of ng.marks) expect(f(x.t)).toBeCloseTo(x.p, 12);
      expect(f(90)).toBeCloseTo(p.more, 12);
      let last = 0;
      for (let t = st.min; t <= 90; t++) { expect(f(t)).toBeGreaterThanOrEqual(last - 1e-12); last = f(t); }
    }
  });
});

describe("1.36.1 · fascia di quota anche senza quote scaricate", () => {
  const base = { i: 0, id: 1, lg: "I1", s: "2026/27", d: 20000, ko: null, h: 1, a: 2, gm: null, gb: null } as unknown as Match;
  const z = { oh: null, oa: null, ch: null, ca: null, bh: null, ba: null };
  it("con la sola quota lay (scritta o Betfair) si trova favorita e fascia", () => {
    expect(groupOf({ ...base, ...z, bh: 3.1, ba: 2.2 } as Match)).toEqual({ fav: "a", band: 2 });
    expect(groupOf({ ...base, ...z, bh: 1.72, ba: 4.8 } as Match)).toEqual({ fav: "h", band: 1 });
  });
  it("la quota di chiusura e la media vengono prima della lay", () => {
    expect(groupOf({ ...base, ...z, oh: 1.4, oa: 7, bh: 3.1, ba: 2.2 } as Match)).toEqual({ fav: "h", band: 0 });
    expect(groupOf({ ...base, ...z, ch: 2.6, ca: 2.7, oh: 1.4, oa: 7 } as Match)).toEqual({ fav: "h", band: 3 });
  });
  it("senza nessuna quota non c'è fascia", () => {
    expect(groupOf({ ...base, ...z } as Match)).toBeNull();
  });
});

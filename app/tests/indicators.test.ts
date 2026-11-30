import { describe, expect, it } from "vitest";
import type { Match } from "../src/data/types";
import { pdo, relativeForm, sotr, streaks } from "../src/stats/indicators";
import { teamAgg } from "../src/stats/team";

const N = null;
let id = 0;
// partita della squadra 1 (in casa se home=true): risultato, intervallo, tiri in porta
const m = (fh: number, fa: number, hh: number | null = null, ha: number | null = null, soh: number | null = null, soa: number | null = null, home = true): Match => ({
  i: 0, id: ++id, lg: "I1", s: "2026/27", d: id, ko: N, h: home ? 1 : 2, a: home ? 2 : 1, fh, fa, hh, ha,
  shh: soh === null ? N : soh * 2, sha: soa === null ? N : soa * 2, soh, soa, coh: N, coa: N, yeh: N, yea: N, reh: N, rea: N,
  oh: N, od: N, oa: N, oo: N, ou: N, ch: N, cd: N, ca: N, co: N, cu: N, bh: N, bd: N, ba: N, gm: N,
});

describe("nuove statistiche di squadra", () => {
  it("Over alti, gol della squadra, combinazioni e tempi", () => {
    const g = teamAgg([m(5, 2, 2, 1), m(0, 0, 0, 0), m(2, 0, 0, 0), m(1, 3, 1, 1, null, null, false)], 1);
    // squadra 1: 5-2, 0-0, 2-0, e in trasferta 3-1 (fatti 3, subiti 1)
    expect([g.o45, g.o55, g.o65]).toEqual([1, 1, 1]); // 5-2 sono 7 gol
    expect([g.f2, g.a2, g.bttsO25, g.wtn, g.w2, g.nil]).toEqual([3, 1, 2, 1, 3, 1]);
    // GG nel 1° tempo: 2-1 e 1-1; segna in entrambi i tempi: 5-2 (2 poi 3) e 3-1 da ospite (1 poi 2)
    expect([g.btts1, g.sBoth]).toEqual([2, 2]);
  });
});

describe("indicatori", () => {
  it("SoTR e PDO dai tiri in porta", () => {
    const g = teamAgg([m(2, 1, null, null, 6, 4), m(1, 1, null, null, 5, 5), m(0, 1, null, null, 3, 4), m(3, 0, null, null, 8, 2), m(1, 2, null, null, 4, 6)], 1);
    expect(sotr(g)).toBeCloseTo(26 / 47, 6);
    // trasformati 7/26, parati 1 − 5/21
    expect(pdo(g)).toBe(Math.round((7 / 26 + (1 - 5 / 21)) * 1000));
    expect(pdo(teamAgg([m(1, 0, null, null, 3, 2)], 1))).toBeNull(); // troppo poche partite
  });
  it("forma relativa: ultime 8 contro tutto il periodo", () => {
    const l = [...Array(6)].map(() => m(0, 1)).concat([...Array(8)].map(() => m(2, 0)));
    const r = relativeForm(l, 1)!;
    expect(r.recent).toBe(3);
    expect(r.all).toBeCloseTo(24 / 14, 6);
    expect(relativeForm(l.slice(0, 9), 1)).toBeNull();
  });
  it("serie in corso: dalla partita più recente, almeno 3, senza doppioni", () => {
    const l = [m(0, 2), m(2, 1), m(3, 1), m(1, 1), m(2, 2), m(4, 1)];
    const s = streaks(l, 1);
    const by = Object.fromEntries(s.map((x) => [x.key, x.n]));
    expect(by.unbeaten).toBe(5);
    expect(by.scored).toBe(5);
    expect(by.btts).toBe(5);
    expect(by.o25).toBeUndefined(); // ultime: 4-1, 2-2 (Over), 1-1 (Under): serie di 2, sotto la soglia
    expect(s[0].n).toBeGreaterThanOrEqual(s[s.length - 1].n);
  });
});

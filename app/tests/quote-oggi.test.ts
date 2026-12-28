import { describe, expect, it } from "vitest";
import type { Match } from "../src/data/types";
import { currentOdds, updateSeen, withCurrentOdds } from "../src/data/currentOdds";
import { matchStrategies } from "../src/stats/matchStrategies";
import { breakEven } from "../src/stats/strategies";

let id = 0;
const m = (fh: number | null, fa: number | null, o: Partial<Match> = {}): Match => ({
  i: 0, id: ++id, lg: "I1", s: "2024/25", d: id, ko: null, h: 1, a: 2, fh, fa, hh: null, ha: null,
  shh: null, sha: null, soh: null, soa: null, coh: null, coa: null, yeh: null, yea: null, reh: null, rea: null,
  oh: null, od: null, oa: null, oo: null, ou: null, ch: null, cd: null, ca: null, co: null, cu: null, bh: null, bd: null, ba: null, gm: null, ...o,
});
const H10 = Date.UTC(2026, 11, 28, 10), H11 = Date.UTC(2026, 11, 28, 11), H12 = Date.UTC(2026, 11, 28, 12);

describe("quota di oggi: la più recente, quota per quota", () => {
  const g = m(null, null, { oh: 4.95, od: 3.72, oa: 1.64, oo: 1.87, ou: 1.84 });
  const seen10 = updateSeen(g, {}, H10);
  const mine = { snaps: [], draft: { "1": { b: 5.9, l: 6.4 }, X: { b: 4 } }, draftT: H11, draftEx: "betfair", draftComm: 5 };

  it("scritta alle 11 dopo lo scaricamento delle 10: vale la tua; le altre restano scaricate", () => {
    const c = currentOdds(g, mine, seen10);
    expect(c.back["1"]).toMatchObject({ v: 5.9, src: "tua", comm: 5, from: "Betfair" });
    expect(c.lay["1"]).toMatchObject({ v: 6.4, src: "tua" });
    expect(c.back.X!.v).toBe(4);
    expect(c.back["2"]).toMatchObject({ v: 1.64, src: "scaricata", comm: 0, t: H10 });
    const x = withCurrentOdds(g, c);
    expect([x.oh, x.od, x.oa, x.oo, x.bh]).toEqual([5.9, 4, 1.64, 1.87, 6.4]);
  });
  it("un nuovo aggiornamento con la stessa quota non toglie la tua; una quota scaricata nuova sì", () => {
    const same = updateSeen(g, seen10, H12);
    expect(same).toEqual(seen10);
    expect(currentOdds(g, mine, same).back["1"]!.src).toBe("tua");
    const moved = { ...g, oh: 5.2 };
    const c = currentOdds(moved, mine, updateSeen(moved, seen10, H12));
    expect(c.back["1"]).toMatchObject({ v: 5.2, src: "scaricata", t: H12 });
    expect(c.back.X!.src).toBe("tua"); // il pareggio scaricato non è cambiato
  });
  it("tra le quote salvate e la bozza vale la più recente; bookmaker senza commissione", () => {
    const q = { snaps: [{ t: H12, label: "altro", ex: "book", comm: 0, q: { "1": { b: 6.1 } } }], draft: { "1": { b: 5.9 } }, draftT: H11 };
    expect(currentOdds(g, q, seen10).back["1"]).toMatchObject({ v: 6.1, comm: 0, from: "bookmaker" });
  });
  it("partita giocata: contano le quote di allora", () => {
    const p = m(1, 0, { oh: 2, ch: 2.1 });
    expect(withCurrentOdds(p, currentOdds(p, mine, {}))).toBe(p);
  });
  it("strategie sulla partita: quota tua di exchange con la sua commissione", () => {
    const past = [m(1, 0, { ch: 1.5, ca: 6, cd: 4 }), m(0, 0, { ch: 1.5, ca: 6, cd: 4 })];
    const today = m(null, null, { oh: 1.6, oa: 5.5, od: 3.9 });
    const odds = currentOdds(today, { snaps: [], draft: { "1": { b: 1.7 } }, draftT: H11, draftEx: "betflag", draftComm: 4 }, updateSeen(today, {}, H10));
    const r = matchStrategies(withCurrentOdds(today, odds), [...past, today], { commission: 5, odds });
    const fav = r.list.find((x) => x.def.id === "homeFav")!;
    expect(fav.nowOdds).toBe(1.7);
    expect(fav.ifWin).toBeCloseTo(0.7 * 0.96);
    expect(fav.nowSrc!.from).toBe("Betflag");
    // lay del pareggio: nessuna quota lay, si usa la quota media del pareggio con la commissione delle impostazioni
    const lay = r.list.find((x) => x.def.id === "layDrawPre")!;
    expect(lay.nowOdds).toBe(3.9);
  });
  it("quota di pareggio con la commissione della quota di oggi", () => {
    // uscita 17%: bookmaker 5,88; con il 5% di un exchange serve di più
    expect(breakEven("back", 0.17, 0)!).toBeCloseTo(1 + 0.83 / 0.17, 9);
    expect(breakEven("back", 0.17, 5)!).toBeGreaterThan(breakEven("back", 0.17, 0)!);
  });
});

import { similar } from "../src/stats/similar";
describe("partite simili: altri mercati", () => {
  it("Over/Under, Goal e tempi contati a mano (senza intervallo: fuori dai tempi)", () => {
    const P = (fh: number, fa: number, hh: number | null, ha: number | null) => m(fh, fa, { ch: 1.4, ca: 6, hh, ha });
    const past = [P(2, 1, 1, 0), P(0, 0, 0, 0), P(3, 2, 0, 2), P(1, 0, null, null)];
    const now = m(null, null, { oh: 1.45, oa: 6.5 });
    const r = similar(now, [...past, now], null, 5)!;
    const get = (k: string) => r.rows.find((x) => x.k === k)!;
    expect(get("o15").p).toBeCloseTo(2 / 4);   // 3 e 5 gol
    expect(get("o05").p).toBeCloseTo(3 / 4);
    expect(get("gg").p).toBeCloseTo(2 / 4);    // 2-1 e 3-2
    expect(get("o05h1").n).toBe(3);            // l'ultima non ha l'intervallo
    expect(get("o05h1").p).toBeCloseTo(2 / 3); // 1-0 e 0-2
    expect(get("o15h1").p).toBeCloseTo(1 / 3); // 0-2
    expect(get("o15h2").p).toBeCloseTo(2 / 3); // 2° tempo: 2 gol (2-1 da 1-0) e 3 gol (3-2 da 0-2)
    expect(get("o15").back).toBeNull();        // niente quote del passato per l'Over 1,5
    expect(get("o25").back).toBeNull();        // queste partite non hanno la quota Over 2,5
  });
});

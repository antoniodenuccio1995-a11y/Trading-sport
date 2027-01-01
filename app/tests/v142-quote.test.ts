import { beforeEach, describe, expect, it } from "vitest";
import { currentOdds, keepPreMatch, withCurrentOdds } from "../src/data/currentOdds";
import { freshOdd, liveOdd, onLiveOdds, setLiveOdd } from "../src/data/liveOdds";
import type { Match } from "../src/data/types";
import { writtenBefore } from "../src/stats/implied";

const KO = Date.UTC(2026, 10, 8, 14), MIN = 60000;
const m = { id: 5, fh: null, fa: null, ko: KO / MIN, oh: 2, od: 3.4, oa: 4, oo: 1.9, ou: 1.95, ch: null, cd: null, ca: null, co: null, cu: null, bh: null, bd: null, ba: null } as unknown as Match;
const typed = (t: number) => ({ snaps: [], draft: { "1": { b: 9 }, o15: { b: 3 } }, draftT: t, draftEx: "exchange", draftComm: 5 });

describe("quote scritte dopo il via", () => {
  it("prima del via vale la tua, dopo no: le analisi restano sulle quote di prima", () => {
    expect(currentOdds(m, typed(KO - MIN), {}).back["1"]!.v).toBe(9);
    const live = currentOdds(m, typed(KO + 30 * MIN), {});
    expect(live.back["1"]!.v).toBe(2); expect(live.other("o15", "b")).toBeNull();
    expect(withCurrentOdds(m, live).ch).toBeNull();
  });
  it("una quota salvata prima del via resta anche se in diretta ne scrivi un'altra", () => {
    const q = { ...typed(KO + 30 * MIN), snaps: [{ t: KO - 10 * MIN, label: "", ex: "exchange", comm: 5, q: { "1": { b: 2.2 } } }] };
    expect(currentOdds(m, q, {}).back["1"]!.v).toBe(2.2);
  });
  it("ritoccare una quota in diretta non butta quelle scritte prima del via", () => {
    const pre = { snaps: [], draft: { "1": { b: 2.2 }, X: { b: 3.3 }, "2": { b: 3.9 } }, draftT: KO - 5 * MIN, draftEx: "exchange", draftComm: 5 };
    expect(keepPreMatch(pre, m.ko, KO - MIN)).toBe(pre);
    const kept = keepPreMatch(pre, m.ko, KO + 20 * MIN), after = { ...kept, draft: { ...pre.draft, "1": { b: 6 } }, draftT: KO + 20 * MIN };
    expect(currentOdds(m, after, {}).back["1"]!.v).toBe(2.2);
    expect(writtenBefore(after, m.ko)).toMatchObject({ h: 2.2, d: 3.3, a: 3.9 });
    expect(keepPreMatch(after, m.ko, KO + 21 * MIN)).toBe(after); // una volta sola
  });
  it("la tabella Mercati usa comunque quello che ci scrivi", () => {
    expect(currentOdds(m, typed(KO + 30 * MIN), {}, true).back["1"]!.v).toBe(9);
  });
});

describe("ultima quota scritta in diretta", () => {
  const mem = new Map<string, string>();
  beforeEach(() => { mem.clear(); (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) }; });
  const o = (v: number, t: number) => ({ v, t, min: 60, h: 1, a: 0 });
  it("vale l'ultima, per mercato e lato", () => {
    let n = 0; const off = onLiveOdds(() => { n++; });
    setLiveOdd(5, "o25", "lay", o(2, 1000)); setLiveOdd(5, "o25", "lay", o(1.8, 2000)); setLiveOdd(5, "o25", "back", o(1.78, 2000));
    expect(liveOdd(5, "o25", "lay")!.v).toBe(1.8); expect(liveOdd(5, "o25", "back")!.v).toBe(1.78); expect(liveOdd(5, "u25", "lay")).toBeNull(); expect(n).toBe(3);
    setLiveOdd(5, "o25", "lay", null); expect(liveOdd(5, "o25", "lay")).toBeNull(); off();
  });
  it("scade con un gol o dopo 5 minuti", () => {
    expect(freshOdd(o(2, 0), { h: 1, a: 0 }, 4 * MIN)).toBe(true);
    expect(freshOdd(o(2, 0), { h: 1, a: 0 }, 5 * MIN)).toBe(false);
    expect(freshOdd(o(2, 0), { h: 1, a: 1 }, MIN)).toBe(false);
    expect(freshOdd(null, { h: 0, a: 0 })).toBe(false);
  });
  it("le partite di ieri si tolgono da sole", () => {
    setLiveOdd(4, "1", "back", o(3, 0)); setLiveOdd(5, "1", "back", o(2, 25 * 60 * MIN));
    expect(liveOdd(4, "1", "back")).toBeNull(); expect(liveOdd(5, "1", "back")!.v).toBe(2);
  });
});

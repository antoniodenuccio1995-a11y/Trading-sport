import { beforeEach, describe, expect, it } from "vitest";
import { withTyped } from "../src/data/alerts";
import { currentOdds, seenFromHistory, syncSeen, updateSeen } from "../src/data/currentOdds";
import type { OddsSnap } from "../src/data/odds";
import type { Trade } from "../src/data/personal";
import { getStore } from "../src/data/store";
import { archiveClosing, closingOf, clv, summarize, tradesCsv } from "../src/data/trades";
import type { Match } from "../src/data/types";

const base = { id: 7, fh: 2, fa: 1, hh: 1, ha: 0, ko: null, oh: null, od: null, oa: null, oo: null, ou: null, ch: null, cd: null, ca: null, co: null, cu: null, bh: null, bd: null, ba: null };
const put = (o: Record<string, number | null>) => { const m = { ...base, ...o } as unknown as Match; getStore().byId.set(7, m); return m; };
const t = (p: Partial<Trade>): Trade => ({ id: 1, d: "2026-11-08", lg: "Serie A", m: "A – B", mk: "", side: "back", q: 2, s: 10, comm: 5, res: "won", exitpl: null, mid: 7, mkey: "o25", ...p });
beforeEach(() => getStore().byId.clear());

describe("CLV: solo prima del via e senza il margine del bookmaker", () => {
  it("la chiusura dell'archivio è senza margine: 1,90 e 1,90 vogliono dire 2,00", () => {
    put({ co: 1.9, cu: 1.9 });
    expect(archiveClosing(t({}))).toBe(2);
    expect(archiveClosing(t({ mkey: "u25" }))).toBe(2);
  });
  it("sull'1X2 vale Betfair se c'è, altrimenti la media dei bookmaker; sempre senza margine", () => {
    // 1/2 + 1/4 + 1/3,8 = 1,01316
    put({ bh: 2, bd: 4, ba: 3.8, ch: 1.8, cd: 3.6, ca: 3.4 });
    expect(archiveClosing(t({ mkey: "1" }))).toBeCloseTo(2 * (0.5 + 0.25 + 1 / 3.8), 3);
    put({ ch: 1.8, cd: 3.6, ca: 3.4 });
    expect(archiveClosing(t({ mkey: "1" }))).toBeCloseTo(1.8 * (1 / 1.8 + 1 / 3.6 + 1 / 3.4), 3);
  });
  it("quote Betfair che non tornano (margine assurdo): vale la media dei bookmaker", () => {
    put({ bh: 1.3, bd: 2, ba: 1.5, ch: 2, cd: 4, ca: 4 });
    expect(archiveClosing(t({ mkey: "1" }))).toBe(2);
  });
  it("manca una quota del mercato: il margine non si può togliere, meglio nessuna chiusura", () => {
    put({ co: 1.9 });
    expect(archiveClosing(t({}))).toBeNull();
  });
  it("partita da giocare: la quota Betfair scaricata non è ancora la chiusura", () => {
    put({ fh: null, fa: null, bh: 2, bd: 4, ba: 3.8 });
    expect(archiveClosing(t({ mkey: "1" }))).toBeNull();
  });
  it("una chiusura già salvata con il margine dentro si corregge da sola; una scritta a mano resta", () => {
    put({ co: 1.9, cu: 1.9 });
    expect(closingOf(t({ cl: 1.9 }))).toBe(2);
    expect(clv(t({ q: 2, cl: 1.9 }))).toBeCloseTo(0);
    expect(closingOf(t({ cl: 1.96 }))).toBe(1.96);
    expect(closingOf(t({ cl: 2 }))).toBe(2); // già corretta: non si corregge due volte
    expect(closingOf(t({ cl: null }))).toBeNull();
  });
  it("chi prende sempre la quota media di chiusura perde il margine, da back e da lay", () => {
    put({ co: 1.9, cu: 1.9 });
    expect(clv(t({ q: 1.9, cl: 1.9 }))).toBeCloseTo(-0.05);
    expect(clv(t({ side: "lay", q: 1.9, cl: 1.9 }))).toBeCloseTo(2 / 1.9 - 1);
  });
  it("trade aperto in diretta: nessun CLV, nemmeno con una chiusura salvata", () => {
    put({ co: 1.9, cu: 1.9 });
    const live = t({ q: 4.5, cl: 1.9, em: 60, st: "Over tardi" }), old = t({ q: 4.5, cl: 1.9, st: "In diretta" });
    for (const x of [live, old, t({ em: 0, cl: 1.9 })]) { expect(clv(x)).toBeNull(); expect(closingOf(x)).toBeNull(); expect(archiveClosing(x)).toBeNull(); }
    const s = summarize([live, old, t({ q: 2.1, cl: 2 })]);
    expect(s.clvN).toBe(1); expect(s.clvAvg).toBeCloseTo(0.05);
    expect(tradesCsv([live]).split("\r\n")[1]).toContain('"";"";"";"Over tardi"');
  });
});

describe("ora delle quote scaricate: quella vera, non quella di questo dispositivo", () => {
  const FRI = Date.UTC(2026, 11, 4, 18), SAT = Date.UTC(2026, 11, 5, 11), SUN = Date.UTC(2026, 11, 6, 9), TUE = Date.UTC(2026, 11, 8, 18);
  const row = (at: number, o: Partial<OddsSnap>): OddsSnap => ({ taken_at: new Date(at).toISOString(), src: "fd", o_h: null, o_d: null, o_a: null, o_o25: null, o_u25: null, bf_h: null, bf_d: null, bf_a: null, ...o });
  const g = { ...base, id: 8, fh: null, fa: null, oh: 2.5, od: 3.3, oa: 2.9, bh: 2.56 } as unknown as Match;
  const mine = { snaps: [{ t: SAT, label: "mattina", ex: "exchange", comm: 5, q: { "1": { b: 2.1 } } }] };

  it("una quota di venerdì vista solo domenica non supera quella che hai scritto sabato", () => {
    const local = updateSeen(g, {}, SUN);
    expect(currentOdds(g, mine, local).back["1"]!.v).toBe(2.5); // com'era: vinceva quella vecchia
    const seen = seenFromHistory(g, local, [row(FRI, { o_h: 2.5, o_d: 3.3, o_a: 2.9, bf_h: 2.56 })]);
    expect(currentOdds(g, mine, seen).back["1"]).toMatchObject({ v: 2.1, src: "tua" });
    expect(currentOdds(g, mine, seen).back.X).toMatchObject({ v: 3.3, src: "scaricata", t: FRI });
    expect(seen.l1).toEqual([2.56, FRI]);
  });
  it("vale l'ultima volta in cui la quota ha preso il valore di adesso", () => {
    const h = [row(FRI, { o_h: 2.5, o_d: 3.3 }), row(SAT, { o_h: 2.4, o_d: 3.3 }), row(SUN, { o_h: 2.5, o_d: 3.3 })];
    const s = seenFromHistory(g, {}, h);
    expect(s.b1).toEqual([2.5, SUN]); expect(s.bX).toEqual([3.3, FRI]);
  });
  it("lo storico ha già una quota più nuova di quella sul dispositivo: l'ora resta quella della quota mostrata", () => {
    expect(seenFromHistory(g, {}, [row(FRI, { o_h: 2.5 }), row(TUE, { o_h: 2.2 })]).b1).toEqual([2.5, FRI]);
  });
  it("storico vuoto o senza quel valore: resta l'ora del dispositivo", () => {
    const local = updateSeen(g, {}, SUN);
    expect(seenFromHistory(g, local, [])).toEqual(local);
    expect(seenFromHistory(g, local, [row(FRI, { o_h: 2.7 })]).b1).toEqual([2.5, SUN]);
  });
  it("l'ora vera resta sul dispositivo e vale anche nella lista «Prima del via»", () => {
    const mem = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    mem.set("ta.quotes.8", JSON.stringify(mine));
    syncSeen(g, SUN, [row(FRI, { o_h: 2.5, o_d: 3.3, o_a: 2.9, bf_h: 2.56 })]);
    expect(syncSeen(g, TUE).b1).toEqual([2.5, FRI]);
    expect(withTyped(g).oh).toBe(2.1);
    // martedì la fonte cambia quota: quella scritta sabato è la più vecchia
    syncSeen({ ...g, oh: 2.3 }, TUE);
    expect(withTyped({ ...g, oh: 2.3 }).oh).toBe(2.3);
  });
});

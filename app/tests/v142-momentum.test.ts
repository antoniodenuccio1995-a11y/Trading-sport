import { describe, expect, it } from "vitest";
import type { LiveRow } from "../src/data/live";
import { currentRow, hasCurrent, lately, type LogRow, momentum, pushOf, pushRate, pushText } from "../src/stats/momentum";

const S = (sh: number | null, sot: number | null = 0, co: number | null = 0) => ({ sh, sot, co, poss: null, fo: null });
const live = (x: Partial<LiveRow>): LiveRow => ({ eid: "1", ko: "", st: "in", ht: false, status: "", period: 1, clock: "", h: 0, a: 0, rh: 0, ra: 0, sh: S(0), sa: S(0), ev: [], ...x });
const row = (p: number, m5: number, h: [number, number, number], a: [number, number, number]): LogRow => ({ p, m5, sh: [h[0], a[0]], sot: [h[1], a[1]], co: [h[2], a[2]] });

describe("momentum", () => {
  it("divide i totali in fasce e chiude con quella in corso", () => {
    const log = [row(1, 0, [0, 0, 0], [0, 0, 0]), row(1, 5, [2, 1, 1], [0, 0, 0]), row(1, 10, [2, 1, 1], [1, 1, 0])];
    const b = momentum(log, live({ clock: "12'", sh: S(3, 1, 2), sa: S(1, 1, 0) }));
    expect(b.map((x) => [x.from, x.to, pushOf(x.h), pushOf(x.a)])).toEqual([[0, 5, 4, 0], [5, 10, 0, 2], [10, 12, 2, 0]]);
    expect(pushRate(b[2], b[2].h)).toBe(2); // la fascia in corso non si gonfia
  });
  it("la somma delle fasce è il totale della partita, con intervallo e recuperi", () => {
    const log: LogRow[] = []; let h = 0, a = 0;
    for (const [p, from, to] of [[1, 0, 45], [2, 45, 90]] as const) for (let m = from; m <= to; m += 5) { if (m > from) { h += m % 3; a += m % 2; } log.push(row(p, m, [h, 0, 0], [a, 0, 0])); }
    const b = momentum(log, live({ st: "post", period: 2, clock: "90'+5'", sh: S(h + 2), sa: S(a) }));
    expect(b).toHaveLength(18);
    expect(b.reduce((s, x) => s + x.h.sh, 0)).toBe(h + 2);
    expect(b.reduce((s, x) => s + x.a.sh, 0)).toBe(a);
    expect(b.map((x) => x.to - x.from).every((x) => x === 5)).toBe(true);
  });
  it("riga mancante: fascia più lunga, altezza media ogni 5 minuti", () => {
    const b = momentum([row(1, 5, [1, 0, 0], [0, 0, 0]), row(1, 20, [7, 0, 0], [3, 0, 0])], live({ clock: "20'", sh: S(7), sa: S(3) }));
    expect(b[1]).toMatchObject({ from: 5, to: 20 });
    expect(pushRate(b[1], b[1].h)).toBe(2); expect(pushRate(b[1], b[1].a)).toBe(1);
  });
  it("recupero, inizio ripresa e supplementari", () => {
    const log = [row(1, 40, [4, 0, 0], [0, 0, 0]), row(1, 45, [5, 0, 0], [0, 0, 0])];
    expect(momentum(log, live({ clock: "45'+3'", sh: S(6) })).at(-1)).toMatchObject({ from: 40, to: 45, h: { sh: 2 } });
    expect(momentum(log, live({ ht: true, clock: "45'", sh: S(6) })).at(-1)).toMatchObject({ to: 45, h: { sh: 2 } });
    const r2 = momentum([...log, row(2, 45, [5, 0, 0], [0, 0, 0])], live({ period: 2, clock: "48'", sh: S(7) }));
    expect(r2.at(-1)).toMatchObject({ from: 45, to: 48, h: { sh: 2 } });
    expect(momentum([...log, row(2, 90, [9, 0, 0], [0, 0, 0])], live({ period: 3, clock: "100'", sh: S(15) })).at(-1)).toMatchObject({ to: 90, h: { sh: 4 } });
  });
  it("correzioni della fonte e numeri mancanti: mai barre negative, mai zeri inventati", () => {
    const b = momentum([row(1, 5, [3, 2, 1], [0, 0, 0]), row(1, 10, [2, 2, 1], [0, 0, 0])], live({ clock: "13'", sh: S(4, null, null) }));
    expect(b.map((x) => pushOf(x.h))).toEqual([6, 0, 1]);
    expect(momentum([], live({ clock: "13'", sh: S(null, null, null), sa: S(null, null, null) }))).toEqual([]);
  });
  it("sa quale riga chiedere al server", () => {
    expect(currentRow(live({ clock: "45'+2'" }))).toEqual({ p: 1, m5: 40 });
    expect(currentRow(live({ period: 2, clock: "90'+1'" }))).toEqual({ p: 2, m5: 85 });
    expect(currentRow(live({ period: 2, clock: "67'" }))).toEqual({ p: 2, m5: 65 });
    expect(hasCurrent([], live({ clock: "3'" }))).toBe(true);
    expect(hasCurrent([row(1, 45, [0, 0, 0], [0, 0, 0])], live({ period: 2, clock: "47'" }))).toBe(true);
    expect(hasCurrent([row(1, 45, [0, 0, 0], [0, 0, 0])], live({ period: 2, clock: "52'" }))).toBe(false);
  });
  it("ultime due fasce e parole", () => {
    const b = momentum([row(1, 5, [1, 0, 0], [0, 0, 0]), row(1, 10, [3, 1, 1], [1, 0, 0])], live({ clock: "12'", sh: S(4, 2, 1), sa: S(1, 0, 0) }));
    expect(lately(b)).toMatchObject({ from: 5, to: 12, h: { sh: 3, sot: 2, co: 1 }, a: { sh: 1, sot: 0, co: 0 } });
    expect(pushText(lately(b)!.h)).toBe("3 tiri, 2 in porta, 1 angolo"); expect(pushText(lately(b)!.a)).toBe("1 tiro"); expect(pushText({ sh: 0, sot: 0, co: 0 })).toBe("nessun tiro");
    expect(lately([])).toBeNull();
  });
});

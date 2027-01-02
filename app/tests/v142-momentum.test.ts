import { describe, expect, it } from "vitest";
import type { LiveRow } from "../src/data/live";
import { curve, FADE, lately, type LogRow, minText, momentum, playMinute, possOf, pushOf, pushText } from "../src/stats/momentum";

const S = (sh: number | null, sot: number | null = 0, co: number | null = 0) => ({ sh, sot, co, poss: null, fo: null });
const live = (x: Partial<LiveRow>): LiveRow => ({ eid: "1", ko: "", st: "in", ht: false, status: "", period: 1, clock: "", h: 0, a: 0, rh: 0, ra: 0, sh: S(0), sa: S(0), ev: [], ...x });
const row = (p: number, m5: number, h: [number, number, number], a: [number, number, number] = [0, 0, 0]): LogRow => ({ p, m5, sh: [h[0], a[0]], sot: [h[1], a[1]], co: [h[2], a[2]] });
const span = (b: ReturnType<typeof momentum>) => b.map((x) => [x.p, x.from, x.to, pushOf(x.h), pushOf(x.a)]);

describe("momentum al minuto (1.47)", () => {
  it("un minuto per riga e chiude con quello in corso", () => {
    const log = [row(1, 1, [0, 0, 0]), row(1, 2, [2, 1, 1]), row(1, 3, [2, 1, 1], [1, 1, 0])];
    expect(span(momentum(log, live({ clock: "4'", sh: S(3, 1, 2), sa: S(1, 1, 0) })))).toEqual([[1, 0, 1, 0, 0], [1, 1, 2, 4, 0], [1, 2, 3, 0, 2], [1, 3, 4, 2, 0]]);
  });
  it("la somma delle fasce è il totale della partita: recuperi, intervallo, righe mancanti e righe vecchie ogni 5 minuti", () => {
    for (const step of [1, 5]) {
      const log: LogRow[] = []; let h = 0, a = 0;
      for (const [p, from, to] of [[1, 0, 45], [2, 45, 90]] as const) for (let m = from; m <= to + (step === 1 ? 3 : 0); m += step) { h += m % 3; a += m % 2; if (m % 17) log.push(row(p, m, [h, 0, 0], [a, 0, 0])); }
      const b = momentum(log, live({ st: "post", period: 2, clock: "90'+5'", sh: S(h + 2), sa: S(a) })), mins = curve(b);
      expect(b.reduce((s, x) => s + x.h.sh, 0)).toBe(h + 2); expect(b.reduce((s, x) => s + x.a.sh, 0)).toBe(a);
      expect(mins).toHaveLength((step === 1 ? 48 : 45) + 50); // una barra per ogni minuto, recupero compreso
    }
  });
  it("riga mancante: la fascia è più lunga e si divide tra i suoi minuti", () => {
    const b = momentum([row(1, 5, [0, 0, 0]), row(1, 9, [4, 0, 0])], live({ clock: "9'", sh: S(4) }));
    expect(b[1]).toMatchObject({ from: 5, to: 9 });
    expect(curve(b).slice(5).map((x) => x.h)).toEqual([1, 1.75, 2.25, 2.5]);
  });
  it("la spinta si spegne in 3 minuti e non passa l'intervallo", () => {
    const c = (log: LogRow[], l: LiveRow) => curve(momentum(log, l));
    const five = c([row(1, 1, [0, 0, 0]), row(1, 2, [1, 1, 0]), row(1, 3, [1, 1, 0]), row(1, 4, [1, 1, 0]), row(1, 5, [1, 1, 0])], live({ clock: "6'", sh: S(1, 1) }));
    expect(five.map((x) => x.h)).toEqual([0, ...FADE.map((w) => 2 * w), 0]);
    const half = c([row(1, 44, [0, 0, 0]), row(1, 45, [3, 0, 0]), row(2, 45, [3, 0, 0])], live({ period: 2, clock: "46'", sh: S(3) }));
    expect(half.at(-2)).toMatchObject({ p: 1, m: 45, h: 3 }); expect(half.at(-1)).toMatchObject({ p: 2, m: 46, h: 0 });
  });
  it("minuto di gioco con recupero, intervallo, fine e supplementari", () => {
    expect(playMinute(live({ clock: "45'+2'" }))).toEqual({ p: 1, m: 47 });
    expect(playMinute(live({ ht: true, clock: "45'+4'" }))).toEqual({ p: 2, m: 45 });
    expect(playMinute(live({ period: 2, clock: "46'" }))).toEqual({ p: 2, m: 46 });
    expect(playMinute(live({ st: "post", period: 2, clock: "90'+5'" }))).toEqual({ p: 2, m: 95 });
    expect(playMinute(live({ period: 3, clock: "100'" }))).toBeNull(); expect(playMinute(live({ st: "pre" }))).toBeNull();
    expect(minText(1, 47)).toBe("45'+2'"); expect(minText(2, 47)).toBe("47'"); expect(minText(2, 93)).toBe("90'+3'");
    // i tiri dei supplementari non entrano nell'ultimo minuto
    expect(span(momentum([row(2, 89, [4, 0, 0]), row(2, 90, [5, 0, 0])], live({ period: 3, clock: "100'", sh: S(15) }))).at(-1)).toEqual([2, 89, 90, 1, 0]);
  });
  it("correzioni all'intervallo nell'ultimo minuto del 1° tempo, non nel 46'", () => {
    const b = momentum([row(1, 44, [1, 0, 0]), row(1, 45, [1, 0, 0]), row(2, 45, [2, 1, 0])], live({ period: 2, clock: "46'", sh: S(2, 1) }));
    expect(span(b).slice(-2)).toEqual([[1, 44, 45, 2, 0], [2, 45, 46, 0, 0]]);
  });
  it("correzioni della fonte e numeri mancanti: mai barre negative, mai zeri inventati", () => {
    const b = momentum([row(1, 5, [3, 2, 1]), row(1, 6, [2, 2, 1])], live({ clock: "7'", sh: S(4, null, null) }));
    expect(b.map((x) => pushOf(x.h))).toEqual([6, 0, 1]);
    expect(momentum([], live({ clock: "13'", sh: S(null, null, null), sa: S(null, null, null) }))).toEqual([]);
  });
  it("ultimi 10 minuti e parole", () => {
    const b = momentum([row(1, 2, [5, 0, 0]), row(1, 3, [6, 0, 0]), row(1, 11, [8, 1, 1], [1, 0, 0])], live({ clock: "13'", sh: S(9, 2, 1), sa: S(1, 0, 0) }));
    expect(lately(b)).toMatchObject({ from: 3, to: 13, h: { sh: 3, sot: 2, co: 1 }, a: { sh: 1, sot: 0, co: 0 } });
    expect(pushText(lately(b)!.h)).toBe("3 tiri, 2 in porta, 1 angolo"); expect(pushText(lately(b)!.a)).toBe("1 tiro"); expect(pushText({ sh: 0, sot: 0, co: 0, da: 0 })).toBe("nessun tiro");
    expect(lately([])).toBeNull();
  });
  it("possesso: dalla percentuale progressiva si ricava quella di ogni fascia, recupero e intervallo compresi", () => {
    // minuti di palla veri della casa, fascia per fascia: la fonte dà solo la percentuale dall'inizio
    const real: [number, number, number][] = [[1, 10, 70], [1, 20, 30], [1, 47, 50], [2, 46, 90], [2, 60, 20]];
    let t = 0, ball = 0, was = 0; const log: LogRow[] = [];
    for (const [p, m, share] of real) { const now = p === 1 ? m : 47 + m - 45; ball += share * (now - was); was = t = now; log.push({ ...row(p, m, [0, 0, 0]), poss: ball / t }); if (m === 47) log.push({ ...row(2, 45, [0, 0, 0]), poss: ball / t }); }
    const b = momentum(log, live({ period: 2, clock: "60'" }));
    expect(b.map((x) => [x.p, x.to])).toEqual(real.map(([p, m]) => [p, m]));
    b.forEach((x, i) => expect(x.poss).toBeCloseTo(real[i][2], 6));
    expect([possOf(50, "h"), possOf(75, "h"), possOf(75, "a"), possOf(20, "a"), possOf(100, "h"), possOf(null, "h")]).toEqual([0, 0.5, 0, 0.6, 1, 0]);
    expect(curve(b)[0]).toMatchObject({ a: 0 }); expect(curve(b)[0].h).toBeCloseTo(0.4, 6); // 70% = 0,4 punti
    expect(lately(b)).toMatchObject({ from: 46, to: 60 }); expect(lately(b)!.poss).toBeCloseTo(20, 6);
  });
  it("possesso che manca (0 a tutte e due) o che salta: nessun punto inventato e mai fuori da 0–100", () => {
    const b = momentum([{ ...row(1, 5, [1, 0, 0]), poss: 0 }, { ...row(1, 6, [1, 0, 0]), poss: null }], live({ clock: "7'", sh: S(1) }));
    expect(b.map((x) => x.poss)).toEqual([null, null, null]); expect(curve(b).at(-1)!.a).toBe(0);
    const jump = momentum([{ ...row(1, 40, [0, 0, 0]), poss: 50 }, { ...row(1, 41, [0, 0, 0]), poss: 55 }, { ...row(1, 42, [0, 0, 0]), poss: 50 }], live({ clock: "42'" }));
    expect(jump.map((x) => x.poss)).toEqual([50, 100, 0]);
  });
  it("attacchi pericolosi: valgono 1, si scrivono e dove mancano restano fuori", () => {
    const log = [{ ...row(1, 1, [0, 0, 0]), da: [0, 0] as [number, number] }, { ...row(1, 2, [1, 0, 0]), da: [2, 1] as [number, number] }];
    const b = momentum(log, live({ clock: "3'", sh: S(1) })); // la diretta non li ha: niente barre negative
    expect(span(b)).toEqual([[1, 0, 1, 0, 0], [1, 1, 2, 3, 1], [1, 2, 3, 0, 0]]);
    expect(pushText(b[1].h, 61.6)).toBe("1 tiro, 2 attacchi pericolosi, palla\u00a062%"); expect(pushText(b[1].a)).toBe("1 attacco pericoloso"); expect(pushText(b[2].a, 38)).toBe("nessun tiro, palla\u00a038%");
    expect(momentum([row(1, 1, [1, 0, 0])].map((r) => ({ ...r, da: null })), live({ clock: "2'", sh: S(1) })).every((x) => x.h.da === 0)).toBe(true);
  });
});

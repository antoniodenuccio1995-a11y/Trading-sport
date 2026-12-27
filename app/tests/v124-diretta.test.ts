import { describe, expect, it } from "vitest";
import { espnLive, liveDays, matchLive } from "../../supabase/functions/ta-sync/espn";
import { clockParts, inLiveWindow, isStale, liveClock, modelMinute, type LiveRow } from "../src/data/live";
import { exitPL } from "../src/data/plan";
import type { Trade } from "../src/data/personal";
import { liveProbabilities } from "../src/stats/live";
import { breakEven, closeStake, entryMinute, expected, marketProb, planAlarms } from "../src/stats/signals";

// tabellone ESPN ridotto, con la stessa forma di quello vero (27/12/2026, Premier League e Serie B)
const stat = (name: string, v: string) => ({ name, displayValue: v });
const team = (id: string, ha: string, name: string, score: string, s: string[]) => ({
  id, homeAway: ha, score, team: { id, displayName: name },
  statistics: [stat("totalShots", s[0]), stat("shotsOnTarget", s[1]), stat("wonCorners", s[2]), stat("possessionPct", s[3]), stat("foulsCommitted", s[4])],
});
const board = {
  events: [
    {
      id: "401878735", date: "2026-12-27T19:00Z",
      status: { clock: 1860, displayClock: "31'", period: 1, type: { name: "STATUS_FIRST_HALF", state: "in", completed: false } },
      competitions: [{
        competitors: [team("384", "home", "Crystal Palace", "0", ["2", "0", "0", "30.9", "7"]), team("359", "away", "Arsenal", "0", ["2", "1", "1", "69.1", "3"])],
        details: [{ type: { text: "Yellow Card" }, clock: { displayValue: "9'" }, team: { id: "384" }, scoringPlay: false, redCard: false, yellowCard: true, athletesInvolved: [{ displayName: "Chris Richards" }] }],
      }],
    },
    {
      id: "401899472", date: "2026-12-27T18:30Z",
      status: { displayClock: "45'+2'", period: 1, type: { name: "STATUS_HALFTIME", state: "in", completed: false } },
      competitions: [{
        competitors: [team("2734", "home", "Sampdoria", "1", ["6", "3", "3", "59.4", "5"]), team("119", "away", "Hellas Verona", "0", ["9", "3", "4", "40.6", "5"])],
        details: [
          { clock: { displayValue: "42'" }, team: { id: "2734" }, scoringPlay: true, athletesInvolved: [{ displayName: "Gennaro Tutino" }] },
          { clock: { displayValue: "44'" }, team: { id: "119" }, scoringPlay: false, redCard: true, athletesInvolved: [{ displayName: "Giocatore X" }] },
        ],
      }],
    },
  ],
};

describe("diretta ESPN: lettura del tabellone", () => {
  const live = espnLive(board);
  it("punteggio, minuto, stato, statistiche", () => {
    expect(live).toHaveLength(2);
    const [cp, sd] = live;
    expect(cp).toMatchObject({ eid: "401878735", st: "in", ht: false, period: 1, clock: "31'", h: 0, a: 0, rh: 0, ra: 0 });
    expect(cp.sh).toEqual({ sh: 2, sot: 0, co: 0, poss: 30.9, fo: 7 });
    expect(cp.sa.sot).toBe(1);
    expect(cp.ev).toEqual([]); // il giallo non conta
    expect(sd).toMatchObject({ st: "in", ht: true, h: 1, a: 0, rh: 0, ra: 1 });
    expect(sd.ev).toEqual([{ k: "g", min: "42'", side: "h", by: "Gennaro Tutino" }, { k: "r", min: "44'", side: "a", by: "Giocatore X" }]);
  });
  it("abbina alle partite in calendario per orario e nomi", () => {
    const db = [
      { id: 1, ko: "2026-12-27T19:00:00Z", home: ["Crystal Palace"], away: ["Arsenal"] },
      { id: 2, ko: "2026-12-27T18:30:00Z", home: ["Sampdoria"], away: ["Verona"] },
      { id: 3, ko: "2026-12-28T19:00:00Z", home: ["Crystal Palace"], away: ["Arsenal"] }, // il giorno dopo: no
    ];
    expect(matchLive(live, db).map((x) => [x.id, x.g.eid])).toEqual([[1, "401878735"], [2, "401899472"]]);
    expect(matchLive(live, [{ id: 9, ko: "2026-12-27T19:00:00Z", home: ["Chelsea"], away: ["Fulham"] }])).toEqual([]);
  });
  it("giorni del tabellone: anche il precedente di notte", () => {
    expect(liveDays(["2026-12-27T19:00:00Z", "2026-12-27T14:00:00Z"])).toEqual(["20261227"]);
    expect(liveDays(["2026-12-28T01:00:00Z"])).toEqual(["20261227", "20261228"]);
  });
});

const row = (x: Partial<LiveRow>): LiveRow => ({
  eid: "1", ko: "", st: "in", ht: false, status: "", period: 1, clock: "1'", h: 0, a: 0, rh: 0, ra: 0,
  sh: { sh: null, sot: null, co: null, poss: null, fo: null }, sa: { sh: null, sot: null, co: null, poss: null, fo: null }, ev: [], ...x,
});

describe("minuto per il modello", () => {
  it("recuperi, intervallo, fine, supplementari", () => {
    expect(clockParts("45'+2'")).toEqual({ base: 45, plus: 2 });
    expect(modelMinute(row({ clock: "31'" }))).toBe(31);
    expect(modelMinute(row({ clock: "45'+3'" }))).toBe(45);
    expect(modelMinute(row({ ht: true, clock: "45'+2'" }))).toBe(45);
    expect(modelMinute(row({ period: 2, clock: "67'" }))).toBe(67);
    expect(modelMinute(row({ period: 2, clock: "90'+4'" }))).toBe(90);
    expect(modelMinute(row({ period: 2, clock: "" }))).toBe(45);
    expect(modelMinute(row({ st: "pre" }))).toBe(0);
    expect(modelMinute(row({ st: "post" }))).toBe(90);
    expect(modelMinute(row({ period: 3, clock: "98'" }))).toBe(90);
    expect(liveClock(row({ ht: true }))).toBe("Intervallo");
  });
  it("finestra della diretta e dati vecchi", () => {
    const ko = 1000000;
    expect(inLiveWindow(ko, ko - 20)).toBe(false);
    expect(inLiveWindow(ko, ko - 10)).toBe(true);
    expect(inLiveWindow(ko, ko + 200)).toBe(true);
    expect(inLiveWindow(ko, ko + 241)).toBe(false);
    expect(inLiveWindow(null, ko)).toBe(false);
    expect(isStale("2026-12-27T19:00:00Z", Date.parse("2026-12-27T19:04:00Z"))).toBe(false);
    expect(isStale("2026-12-27T19:00:00Z", Date.parse("2026-12-27T19:06:00Z"))).toBe(true);
  });
});

describe("conti di entrata e uscita (ricalcolo indipendente)", () => {
  it("resa attesa: back e lay a mano", () => {
    // back a 2,50 con p = 45%, commissione 5%: 0,45·1,5·0,95 − 0,55 = 0,64125 − 0,55 = 0,09125
    expect(expected("back", 2.5, 0.45, 5)).toBeCloseTo(0.09125, 10);
    // lay a 2,50 con p = 45%: 0,55·0,95 − 0,45·1,5 = −0,1525
    expect(expected("lay", 2.5, 0.45, 5)).toBeCloseTo(-0.1525, 10);
    // senza commissione back e lay alla stessa quota sono uno l'opposto dell'altro
    expect(expected("back", 3.1, 0.3, 0) + expected("lay", 3.1, 0.3, 0)).toBeCloseTo(0, 12);
  });
  it("quota di pareggio: resa zero, e senza commissione è la quota equa", () => {
    for (const p of [0.12, 0.4, 0.73]) for (const side of ["back", "lay"] as const) {
      expect(expected(side, breakEven(side, p, 5)!, p, 5)).toBeCloseTo(0, 10);
      expect(breakEven(side, p, 0)).toBeCloseTo(1 / p, 10);
    }
    expect(breakEven("back", 1, 5)).toBeNull();
  });
  it("chiusura: stessa cifra su tutti gli esiti (esempio 10 € a 2,00, ora 3,00)", () => {
    const t = { id: 1, side: "back", q: 2, s: 10, comm: 5 } as Trade;
    const lay = closeStake(t, 3)!;
    expect(lay).toBeCloseTo(6.6667, 4);
    const ifWin = 10 * (2 - 1) - lay * (3 - 1), ifLose = -10 + lay;
    expect(ifWin).toBeCloseTo(ifLose, 10);
    expect(exitPL(t, 3)).toBeCloseTo(ifLose, 10);
    // lay 10 € a 3,00 che scende a 2,00: back di 15 €, +5 € lordi su tutti gli esiti
    const l = { id: 2, side: "lay", q: 3, s: 10, comm: 0 } as Trade;
    const back = closeStake(l, 2)!;
    expect(back).toBeCloseTo(15, 10);
    expect(back * (2 - 1) - 10 * (3 - 1)).toBeCloseTo(10 - back, 10);
  });
  it("mercati del registro letti dalle probabilità in diretta", () => {
    const p = liveProbabilities(1.4, 1.1, { min: 60, h: 1, a: 0 });
    expect(marketProb("1", p)! + marketProb("X", p)! + marketProb("2", p)!).toBeCloseTo(1, 10);
    expect(marketProb("o25", p)! + marketProb("u25", p)!).toBeCloseTo(1, 10);
    expect(marketProb("o05", p)).toBeCloseTo(1, 10); // un gol c'è già
    expect(marketProb("gg", p)! + marketProb("ng", p)!).toBeCloseTo(1, 10);
    expect(marketProb("o05h1", p)).toBeNull();
    expect(marketProb(undefined, p)).toBeNull();
  });
});

describe("piano di uscita in diretta", () => {
  const names = { h: "Casa", a: "Ospite" };
  it("minuto d'ingresso con l'intervallo", () => {
    expect(entryMinute(100, 110)).toBe(0);
    expect(entryMinute(130, 100)).toBe(30);
    expect(entryMinute(155, 100)).toBe(45);
    expect(entryMinute(180, 100)).toBe(65);
    expect(entryMinute(100, null)).toBeNull();
  });
  it("obiettivo, stop, minuto massimo, eventi dopo l'ingresso", () => {
    const back = { side: "back" as const, q: 2.4, plan: { t: 1.8, s: 3.2, m: 70 } };
    const ev = { ev: [{ k: "g" as const, min: "20'", side: "h" as const, by: "" }, { k: "r" as const, min: "55'", side: "a" as const, by: "" }] };
    expect(planAlarms(back, 1.75, 40, { ev: [] }, 30, names).map((x) => x.k)).toEqual(["target"]);
    expect(planAlarms(back, 3.4, 72, ev, 30, names).map((x) => x.k)).toEqual(["stop", "minute", "red"]);
    expect(planAlarms(back, 2.4, 50, ev, 0, names).map((x) => x.k)).toEqual(["event", "red"]);
    const lay = { side: "lay" as const, q: 2.4, plan: { t: 3.0, s: 1.9 } };
    expect(planAlarms(lay, 3.1, 50, { ev: [] }, null, names).map((x) => x.k)).toEqual(["target"]);
    expect(planAlarms(lay, 1.8, 50, { ev: [] }, null, names).map((x) => x.k)).toEqual(["stop"]);
    expect(planAlarms({ side: "back", q: 2 }, null, 89, ev, null, names)).toEqual([]);
  });
});

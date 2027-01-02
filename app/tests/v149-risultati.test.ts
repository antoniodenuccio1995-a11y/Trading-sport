import { describe, expect, it } from "vitest";
import { espnLive, finals, type EspnLive } from "../../supabase/functions/ta-sync/espn";
import { awaitsResult, finalScore, type LiveFile } from "../src/data/live";
import type { Match } from "../src/data/types";

// 1.49 · il risultato visto in diretta resta finché non arriva quello ufficiale
const game = (name: string, completed: boolean, h: string, a: string) => espnLive({ events: [{
  id: "1", date: "2027-01-02T11:30Z", status: { period: 2, displayClock: "90'+5'", type: { name, state: "post", completed } },
  competitions: [{ competitors: [{ homeAway: "home", score: h, team: { id: "1", displayName: "Cagliari" } }, { homeAway: "away", score: a, team: { id: "2", displayName: "Genoa" } }] }],
}] })[0];
const row = (st: EspnLive["st"], h: number, a: number) => ({ st, h, a }) as EspnLive;

describe("risultati finali tenuti dal server", () => {
  it("una partita rinviata non è finita 0–0 (ESPN le dà lo stesso stato delle finite)", () => {
    expect(game("STATUS_POSTPONED", false, "0", "0").st).toBe("pre");
    expect(game("STATUS_FULL_TIME", true, "2", "1").st).toBe("post");
  });

  it("quando la partita esce dalla diretta il risultato resta", () => {
    const prima = { m: { 2063: row("post", 2, 1), 2064: row("in", 1, 0) }, f: { 24131: [4, 2] as [number, number] } };
    expect(finals(prima, {})).toEqual({ 2063: [2, 1], 24131: [4, 2] });
  });

  it("entrano solo le partite finite, e vale l'ultima lettura", () => {
    const ora = { 1: row("post", 3, 2), 2: row("in", 1, 1), 3: row("pre", 0, 0) };
    expect(finals({ m: { 1: row("post", 2, 2) }, f: {} }, ora)).toEqual({ 1: [3, 2] });
    expect(finals(null, ora)).toEqual({ 1: [3, 2] });
    // file scritto prima della 1.49: non ha ancora i risultati finali
    expect(finals({ m: {} }, ora)).toEqual({ 1: [3, 2] });
  });
});

describe("risultati finali nell'app", () => {
  const ko = 1000000, m = (o: Partial<Match> = {}) => ({ id: 2063, ko, fh: null, fa: null, ...o }) as Match;
  it("si cerca il risultato dal via finché manca quello ufficiale, al massimo per 14 giorni", () => {
    expect(awaitsResult(m(), ko - 16)).toBe(false);
    expect(awaitsResult(m(), ko + 30)).toBe(true);
    expect(awaitsResult(m(), ko + 241)).toBe(true);
    expect(awaitsResult(m(), ko + 14 * 1440 + 1)).toBe(false);
    expect(awaitsResult(m({ fh: 2, fa: 1 }), ko + 241)).toBe(false);
    expect(awaitsResult(m({ ko: null }), ko)).toBe(false);
  });
  it("il punteggio finale si legge dal file; senza, niente", () => {
    const f = { v: 1, at: "", m: {}, f: { 2063: [2, 1] } } as LiveFile;
    expect(finalScore(f, 2063)).toEqual([2, 1]);
    expect(finalScore(f, 9)).toBeNull();
    expect(finalScore({ v: 1, at: "", m: {} }, 2063)).toBeNull();
    expect(finalScore(null, 2063)).toBeNull();
  });
});

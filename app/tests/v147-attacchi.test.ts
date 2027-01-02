// 1.47 · Attacchi pericolosi dalle azioni di ESPN: lettura, conteggio per minuto, riletture a pezzi.
import { describe, expect, it } from "vitest";
import { type DaMin, dangerous, espnPlays, mergeDa, type Play } from "../../supabase/functions/ta-sync/espn";

const item = (type: number, team: string | null, x: number | null, clock: string, p = 1, added?: string) => ({
  type: { id: String(type) }, period: { number: p }, clock: { displayValue: clock }, ...(added ? { addedClock: { displayValue: added } } : {}),
  ...(team ? { team: { $ref: `http://sports.core.api.espn.com/v2/sports/soccer/leagues/ita.1/seasons/2026/teams/${team}?lang=en` } } : {}), ...(x === null ? {} : { fieldPositionX: x }),
});
const play = (s: string): Play => { const [side, m, x, p] = s.split(",").map(Number); return { p: p === 2 ? 2 : 1, m, side: side as 0 | 1, x }; };
const count = (s: string) => dangerous(s.split(" ").map(play));

describe("attacchi pericolosi", () => {
  it("legge solo le azioni con la palla delle due squadre, con il recupero sommato", () => {
    const json = { items: [
      item(118, "10", 71.5, "3'"), item(118, "20", 40, "45'+2'"), item(118, "20", 40, "45'", 1, "+3'"), item(118, "10", 50, "90'+4'", 2),
      item(66, "10", 80, "5'"), item(118, null, 80, "5'"), item(118, "99", 80, "5'"), item(118, "10", null, "5'"), item(118, "10", 80, "95'", 3), item(81, null, null, "45'"),
    ] };
    expect(espnPlays(json, "10", "20")).toEqual([{ p: 1, m: 3, side: 0, x: 71.5 }, { p: 1, m: 47, side: 1, x: 40 }, { p: 1, m: 48, side: 1, x: 40 }, { p: 2, m: 94, side: 0, x: 50 }]);
    expect(espnPlays({}, "1", "2")).toEqual([]);
  });
  it("ne conta uno per possesso, nel minuto in cui arriva nell'ultimo 30%", () => {
    expect(count("0,1,40 0,1,69 0,2,70 0,2,90 0,3,80")).toEqual([[1, 2, 1, 0]]);
    expect(count("0,1,75 1,1,20 0,1,75 1,2,80")).toEqual([[1, 1, 2, 0], [1, 2, 0, 1]]);
    expect(count("0,45,80 0,46,80,2")).toEqual([[1, 45, 1, 0], [2, 46, 1, 0]]); // tempo nuovo, possesso nuovo
    expect(dangerous([])).toEqual([]);
  });
  it("rileggere la partita a pezzi dà gli stessi numeri che leggerla intera", () => {
    // 1.200 azioni inventate, circa 16 al minuto
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let side: 0 | 1 = 0;
    const all: Play[] = Array.from({ length: 1200 }, (_, i) => { if (rnd() < 0.2) side = side ? 0 : 1; return { p: i < 700 ? 1 : 2, m: i < 700 ? 1 + Math.floor(i / 15) : 46 + Math.floor((i - 700) / 15), side, x: rnd() * 100 }; });
    let saved: DaMin[] = [], n = 0;
    for (let end = 16; end <= 1200; end += 16) { // come syncAttacks: pagine da 300, si riparte 60 azioni prima
      const first = Math.max(1, Math.floor((n - 60) / 300) + 1), from = (first - 1) * 300, block = all.slice(from, end);
      saved = mergeDa(saved, dangerous(block), first > 1 ? block[0] : null);
      n = end;
      expect(saved).toEqual(dangerous(all.slice(0, end)));
    }
  });
});

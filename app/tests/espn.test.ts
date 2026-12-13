import { describe, expect, it } from "vitest";
import { espnGames, espnMinute, matchGames, nameScore, seasonMonths } from "../../supabase/functions/ta-sync/espn";

const goal = (team: string, clock: string, who: string, extra: Record<string, unknown> = {}) =>
  ({ scoringPlay: true, team: { id: team }, clock: { displayValue: clock }, athletesInvolved: [{ displayName: who }], ...extra });
const card = (team: string, clock: string) => ({ scoringPlay: false, team: { id: team }, clock: { displayValue: clock }, type: { text: "Yellow Card" } });
const ev = (home: [string, string, number], away: [string, string, number], details: unknown[], status = "STATUS_FULL_TIME", date = "2026-10-18T18:45Z") => ({
  date, status: { type: { completed: true, name: status } },
  competitions: [{
    competitors: [
      { homeAway: "home", score: String(home[2]), team: { id: home[0], displayName: home[1] } },
      { homeAway: "away", score: String(away[2]), team: { id: away[0], displayName: away[1] } },
    ],
    details,
  }],
});

describe("ESPN: minuti dei gol", () => {
  it("legge minuti, recupero e squadra (Juventus–Lazio 0–3)", () => {
    const j = { events: [ev(["111", "Juventus", 0], ["112", "Lazio", 3], [
      goal("112", "37'", "Oliver Provstgaard"), card("112", "41'"), goal("112", "66'", "Gustav Isaksen"), goal("112", "89'", "Fisayo Dele-Bashiru"),
    ])] };
    expect(espnGames(j)).toEqual([{ date: "2026-10-18", home: "Juventus", away: "Lazio", fh: 0, fa: 3, goal_min: "37a,66a,89a", goal_by: "Oliver Provstgaard|Gustav Isaksen|Fisayo Dele-Bashiru", hh: 0, ha: 1 }]);
  });
  it("intervallo: 45'+2' è primo tempo, 47' è secondo", () => {
    const [g] = espnGames({ events: [ev(["1", "A", 2], ["2", "B", 1], [goal("1", "45'+2'", "x"), goal("2", "47'", "y"), goal("1", "10'", "z")])] });
    expect(g.goal_min).toBe("10h,47h,47a");
    expect([g.hh, g.ha]).toEqual([2, 0]);
  });
  it("squadra ignota: niente intervallo", () => {
    const [g] = espnGames({ events: [ev(["1", "A", 1], ["2", "B", 0], [goal("9", "5'", "x")])] });
    expect([g.hh, g.ha]).toEqual([null, null]);
  });
  it("recupero 45+3 = 48, 90+5 = 95", () => {
    expect(espnMinute("45'+3'")).toBe(48);
    expect(espnMinute("90'+5'")).toBe(95);
    expect(espnMinute("17'")).toBe(17);
    expect(espnMinute("")).toBeNull();
  });
  it("autogol e rigore: squadra che beneficia, segno nel marcatore", () => {
    const j = { events: [ev(["1", "Casa", 2], ["2", "Ospite", 1], [
      goal("1", "10'", "A", { penaltyKick: true }), goal("2", "50'", "B"), goal("1", "80'", "C", { ownGoal: true }),
    ])] };
    const [g] = espnGames(j);
    expect(g.goal_min).toBe("10h,50a,80h");
    expect(g.goal_by).toBe("A (rig.)|B|C (aut.)");
  });
  it("scarta supplementari, gol mancanti, partite non finite", () => {
    const aet = ev(["1", "A", 2], ["2", "B", 1], [goal("1", "10'", "x"), goal("2", "50'", "y"), goal("1", "105'", "z")], "STATUS_FINAL_AET");
    const short = ev(["1", "A", 2], ["2", "B", 1], [goal("1", "10'", "x"), goal("2", "50'", "y")]);
    const live = { ...ev(["1", "A", 0], ["2", "B", 0], []), status: { type: { completed: false, name: "STATUS_SCHEDULED" } } };
    expect(espnGames({ events: [aet, short, live] })).toEqual([]);
  });
  it("0-0: minuti vuoti", () => {
    expect(espnGames({ events: [ev(["1", "A", 0], ["2", "B", 0], [card("1", "20'")])] })[0].goal_min).toBe("");
  });
  it("squadra non riconosciuta: minuti senza squadra", () => {
    const [g] = espnGames({ events: [ev(["1", "A", 1], ["2", "B", 1], [goal("1", "5'", "x"), goal("9", "60'", "y")])] });
    expect(g.goal_min).toBe("5,60");
  });
});

describe("ESPN: abbinamento alle partite in archivio", () => {
  const g = (home: string, away: string, fh: number, fa: number, date = "2026-10-18") => ({ date, home, away, fh, fa, goal_min: "", goal_by: "", hh: null, ha: null });
  it("nomi diversi tra le fonti", () => {
    expect(nameScore("Internazionale", ["Inter"])).toBeGreaterThan(0);
    expect(nameScore("AC Milan", ["Milan"])).toBeGreaterThan(0);
    expect(nameScore("Paris Saint-Germain", ["Paris SG"])).toBeGreaterThan(0);
    expect(nameScore("Juventus", ["Lazio"])).toBe(0);
  });
  it("stesso giorno (±1), stesso risultato, nome simile", () => {
    const db = [
      { id: 1, date: "2026-10-18", fh: 0, fa: 3, home: ["Juventus"], away: ["Lazio"] },
      { id: 2, date: "2026-10-18", fh: 0, fa: 3, home: ["Udinese"], away: ["Lecce"] },
      { id: 3, date: "2026-10-19", fh: 3, fa: 2, home: ["Milan"], away: ["Atalanta"] },
    ];
    const out = matchGames([g("Juventus", "Lazio", 0, 3), g("AC Milan", "Atalanta", 3, 2), g("Roma", "Napoli", 1, 0)], db);
    expect(out.map((x) => x.id)).toEqual([1, 3]);
  });
  it("nessun nome in comune o risultato diverso: niente abbinamento", () => {
    const db = [{ id: 1, date: "2026-10-18", fh: 0, fa: 3, home: ["Juventus"], away: ["Lazio"] }];
    expect(matchGames([g("Udinese", "Lecce", 0, 3)], db)).toEqual([]);
    expect(matchGames([g("Juventus", "Lazio", 1, 3)], db)).toEqual([]);
    expect(matchGames([g("Juventus", "Lazio", 0, 3, "2026-10-21")], db)).toEqual([]);
  });
});

describe("mesi della stagione", () => {
  it("da luglio a oggi; recenti = ultimi due", () => {
    expect(seasonMonths("2026/27", "2026-12-13", false)).toEqual(["202607", "202608", "202609", "202610", "202611", "202612"]);
    expect(seasonMonths("2026/27", "2026-12-13", true)).toEqual(["202611", "202612"]);
    expect(seasonMonths("2026/27", "2027-03-02", true)).toEqual(["202702", "202703"]);
  });
});

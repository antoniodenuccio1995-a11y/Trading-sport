// Errori trovati nel controllo generale della 1.21: ognuno ha qui il caso che lo riproduceva.
import { describe, expect, it } from "vitest";
import { byWeekday, chaseFlags, todayStatus } from "../src/data/control";
import { evaluateGoals } from "../src/data/goals";
import { mergeSnaps, type Trade } from "../src/data/personal";
import { guessMarket, selectionWon, tradesCsv } from "../src/data/trades";
import { seasonFor } from "../src/data/store";
import { matrix, probabilities } from "../src/stats/poisson";
import { scoreGrid } from "../src/ui/sections/ScoreMap";
import { monthGrid } from "../src/ui/sections/MonthCalendar";
import type { Match } from "../src/data/types";
import { goalTimes } from "../src/stats/minutes";
import { zones } from "../src/stats/zones";
import { parseDecimal } from "../src/ui/components/common";
import { parseHash } from "../src/ui/router";
import { espnGames, matchGames } from "../../supabase/functions/ta-sync/espn";

const t = (p: Partial<Trade>): Trade => ({ id: 1, d: "2026-12-05", lg: "Serie A", m: "A – B", mk: "", side: "back", q: 2, s: 10, comm: 0, res: "open", exitpl: null, ...p });
const exit = (id: number, d: string, exitpl: number) => t({ id, d, res: "exit", exitpl });

describe("obiettivi", () => {
  const set = { cap: 100, pct: 2, dl: 10, from: "2026-12-15" };
  it("saldo con data a mese iniziato: la base è il saldo di partenza", () => {
    const rows = evaluateGoals([exit(1, "2026-12-05", 50), exit(2, "2026-12-16", 10)], set, { month: { v: 10, unit: "pct" }, monthStop: { v: 10, unit: "pct" } }, "2026-12-20");
    expect(rows.map((r) => r.target)).toEqual(["10% (10,00 €)", "10% (10,00 €)"]);
  });
  it("saldo zero: un obiettivo in % non risulta raggiunto", () => {
    const [r] = evaluateGoals([], { cap: 0, pct: 2, dl: 10 }, { week: { v: 5, unit: "pct" } }, "2026-12-20");
    expect(r.state).not.toBe("done");
  });
  it("CLV: conta quanti trade hanno la quota di chiusura", () => {
    const list = [1, 2, 3, 4, 5, 6].map((id) => t({ id, res: "won", cl: id === 1 ? 1.6 : null }));
    const [r] = evaluateGoals(list, { cap: 100, pct: 2, dl: 10 }, { clv: 1 }, "2026-12-20");
    expect(r.state).toBe("few");
    expect(r.note).toContain("(1)");
  });
  it("somma che torna a zero: niente −0,00 €", () => {
    const [r] = evaluateGoals([exit(1, "2026-12-20", 0.3), exit(2, "2026-12-20", -0.1), exit(3, "2026-12-20", -0.2)], { cap: 100, pct: 2, dl: 10 }, { month: { v: 5, unit: "eur" } }, "2026-12-20");
    expect(r.now).toBe("0,00 €"); expect(r.state).toBe("ok");
  });
});

describe("disciplina", () => {
  const set = { cap: 100, pct: 2, dl: 10 };
  it("limite raggiunto esattamente: stop", () => {
    const x = todayStatus([4.02, 2.02, 1.68, 2.28].map((v, i) => exit(i + 1, "2026-12-05", -v)), set, "2026-12-05");
    expect([x.light, x.left]).toEqual(["stop", 0]);
  });
  it("partite allo stesso orario: non è un trade dopo una perdita", () => {
    const l = [t({ id: 1, res: "lost" }), t({ id: 2, res: "won" })];
    expect(chaseFlags(l, () => 900).get(2)!.afterLoss).toBe(false);
    expect(chaseFlags(l, (x) => x.id * 60).get(2)!.afterLoss).toBe(true);
  });
  it("trade senza data: nessun errore", () => expect(byWeekday([t({ d: "" })]).every((x) => x.n === 0)).toBe(true));
});

describe("registro", () => {
  it("mercati che non sappiamo collegare restano scollegati", () => {
    for (const s of ["Gol primo tempo", "Pareggio primo tempo", "Handicap casa -1", "Doppia chance casa", "1-0", "1X"]) expect(guessMarket(s)).toBeUndefined();
    expect(["Over 2,5", "Vittoria casa", "Pareggio", "Goal", "Over 0,5 primo tempo"].map(guessMarket)).toEqual(["o25", "1", "X", "gg", "o05h1"]);
  });
  it("intervallo impossibile: nessun esito per il 2° tempo", () => {
    const m = { fh: 0, fa: 0, hh: 1, ha: 0 } as Match;
    expect([selectionWon("o05h2", m), selectionWon("u05h2", m)]).toEqual([null, null]);
  });
  it("CSV: decimali con la virgola, niente formule", () => {
    const r = tradesCsv([t({ q: 2.5, s: 10, res: "lost", n: '=HYPERLINK("x")' })]).split("\r\n")[1];
    expect(r).toContain('"2,5"'); expect(r).toContain('"-10,00"'); expect(r).toContain('"\'=HYPERLINK(""x"")"');
  });
  it("importi con le migliaia", () => {
    expect(parseDecimal("1.000", true)).toBe(1000);
    expect(parseDecimal("1.250,50")).toBe(1250.5);
    expect(parseDecimal("1.855")).toBe(1.855); // una quota resta una quota
    expect(parseDecimal("2,5")).toBe(2.5);
  });
  it("quote di due dispositivi unite", () => {
    const s = (n: number) => ({ t: n, label: "", ex: "", comm: 0, q: {} });
    expect(mergeSnaps([s(1), s(3)], [s(2), s(3)]).map((x) => x.t)).toEqual([1, 2, 3]);
  });
});

it("indirizzo rovinato: nessun errore", () => expect(parseHash("#/lega/%").path).toEqual(["lega", "%"]));

describe("zone", () => {
  const tone = (lg: string, n: number, pos: number) => zones(lg, n).find((z) => pos >= z.from && pos <= z.to)?.tone;
  it("Olanda, Belgio, Austria", () => {
    expect([16, 17, 18].map((p) => tone("N1", 18, p))).toEqual(["playout", "releg", "releg"]);
    expect([16, 17, 18].map((p) => tone("B1", 18, p))).toEqual([undefined, "releg", "releg"]);
    expect([6, 7, 12].map((p) => tone("AUT", 12, p))).toEqual(["split", undefined, "releg"]);
  });
});

describe("ESPN", () => {
  it("45'+3' viene prima del 47'", () => {
    const goal = (team: string, clock: string) => ({ scoringPlay: true, team: { id: team }, clock: { displayValue: clock }, athletesInvolved: [] });
    const c = (id: string, side: string, score: number) => ({ id, homeAway: side, score: String(score), team: { id, displayName: id } });
    const [g] = espnGames({ events: [{ date: "2026-10-18T18:00Z", status: { type: { completed: true, name: "STATUS_FULL_TIME" } }, competitions: [{ status: { type: { completed: true, name: "STATUS_FULL_TIME" } }, competitors: [c("1", "home", 1), c("2", "away", 1)], details: [goal("2", "47'"), goal("1", "45'+3'")] }] }] });
    expect(g.goal_min).toBe("48h,47a");
    const times = goalTimes({ fh: 1, fa: 1, hh: 1, ha: 0, gm: g.goal_min, gb: null } as Match)!;
    expect(times.map((x) => [x.half, x.side, x.score])).toEqual([[1, "h", [1, 0]], [2, "a", [1, 1]]]);
  });
  it("una parola comune come United non basta ad abbinare", () => {
    const g = { date: "2026-10-18", home: "Manchester United", away: "Everton", fh: 1, fa: 1, goal_min: "", goal_by: "", hh: null, ha: null };
    const d = (home: string, away: string) => [{ id: 1, date: "2026-10-18", fh: 1, fa: 1, home: [home], away: [away] }];
    expect(matchGames([g], d("Newcastle United", "Fulham"))).toEqual([]);
    expect(matchGames([g], d("Man United", "Everton"))).toHaveLength(1);
  });
});

describe("stagione mostrata", () => {
  const g = (fh: number | null) => [{ fh } as Match];
  it("d'estate resta quella finita finché la nuova non ha una partita giocata", () => {
    const seasons = ["2025/26", "2026/27"];
    expect(seasonFor({ seasons, byLeagueSeason: new Map([["I1|2025/26", g(1)], ["I1|2026/27", g(null)]]) }, "I1")).toBe("2025/26");
    expect(seasonFor({ seasons, byLeagueSeason: new Map([["I1|2025/26", g(1)], ["I1|2026/27", g(0)]]) }, "I1")).toBe("2026/27");
    expect(seasonFor({ seasons, byLeagueSeason: new Map([["B1|2026/27", g(null)]]) }, "B1")).toBe("2026/27");
  });
});

describe("nuovi grafici", () => {
  it("la mappa dei risultati somma a 1 e torna con 1, X, 2 e GG del modello", () => {
    for (const [h, a] of [[1.4, 1.1], [2.6, 0.7], [0.6, 2.1]]) {
      const g = scoreGrid(h, a), pr = probabilities(h, a);
      expect(g.flat().reduce((x, y) => x + y, 0)).toBeCloseTo(1, 9);
      expect(g[2][1]).toBeCloseTo(matrix(h, a)[2][1], 12);
      expect(g.slice(1).flatMap((r) => r.slice(1)).reduce((x, y) => x + y, 0)).toBeCloseTo(pr.btts, 9);
    }
  });
  it("calendario: dicembre 2026 parte di martedì, febbraio bisestile, 5 o 6 settimane", () => {
    const d = monthGrid("2026-12");
    expect(d[0]).toEqual([null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
    expect(monthGrid("2028-02").flat().filter(Boolean)).toHaveLength(29);
    expect(monthGrid("2026-11")).toHaveLength(6);
    expect(monthGrid("2027-02")).toHaveLength(4);
  });
});

describe("seconda revisione", () => {
  it("obiettivo in % raggiunto al centesimo", () => {
    const t = { id: 1, d: "2026-12-10", lg: "", m: "x", mk: "", side: "back", q: 2, s: 5, comm: 0, res: "exit", exitpl: 3.33 } as Trade;
    const [g] = evaluateGoals([t], { cap: 33.33, pct: 2, dl: 10 } as never, { month: { v: 10, unit: "pct" } }, "2026-12-15");
    expect(g.progress).toBe(1);
  });
  it("Belgio: a 16 squadre nessuna zona, a 18 le ultime due", () => {
    expect(zones("B1", 16)).toEqual([]);
    expect(zones("B1", 18)).toMatchObject([{ from: 17, to: 18 }]);
  });
});

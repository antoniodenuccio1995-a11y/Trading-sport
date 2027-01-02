// Prova del metodo: conti, regole, collegamento dei trade. I numeri attesi sono calcolati a mano o con una simulazione a parte.
import { beforeEach, describe, expect, it } from "vitest";
import type { Trade } from "../src/data/personal";
import { getStore } from "../src/data/store";
import { tradesCsv } from "../src/data/trades";
import { activeTrial, canJoin, fitsRule, netWin, planCheck, ruleBreaks, trialStake, trialStats, type Trial } from "../src/data/trial";
import type { Match } from "../src/data/types";

const trial = (p: Partial<Trial> = {}, rule: Partial<Trial["rule"]> = {}): Trial => ({
  id: 100, name: "Over tardi", from: "2027-01-02", risk: 10, target: 100, maxLoss: 200, ...p,
  rule: { mkey: "o25", side: "back", when: "live", mins: [55, 75], odds: [1.8, 2.6], ...rule },
});
const t = (p: Partial<Trade> = {}): Trade => ({ id: 1, d: "2027-01-03", lg: "Serie A", m: "A – B", mk: "", side: "back", q: 2, s: 10, comm: 5, res: "won", exitpl: null, mkey: "o25", em: 60, tr: 100, ...p });
const many = (n: number, f: (i: number) => Partial<Trade>) => Array.from({ length: n }, (_, i) => t({ id: 1000 + i, ...f(i) }));
beforeEach(() => getStore().byId.clear());

describe("conti per trade", () => {
  it("vincita netta per euro rischiato: back 2,00 dà 0,95, lay 3,50 dà 0,38 (commissione 5%)", () => {
    expect(netWin("back", 2, 5)).toBeCloseTo(0.95, 6);
    expect(netWin("lay", 3.5, 5)).toBeCloseTo(0.38, 6);
  });
  it("lo stake che rischia 10 €: punta 10 €, banca 4 € a quota 3,50", () => {
    expect(trialStake(10, "back", 3.5)).toBe(10);
    expect(trialStake(10, "lay", 3.5)).toBe(4);
    expect(trialStake(10, "lay", 1)).toBeNull();
  });
  it("rendimento medio, vinti, quota di vittorie per andare in pari, perdita massima usata", () => {
    // ritorni: +0,95, −1, +0,30 (uscita a +3 €), −1 (lay 5 € a 3,00 = 10 € di rischio); il rimborso non conta
    const s = trialStats(trial(), [
      t({ id: 1 }), t({ id: 2, res: "lost" }), t({ id: 3, res: "exit", exitpl: 3 }), t({ id: 4, side: "lay", q: 3, s: 5, res: "lost" }), t({ id: 5, res: "void" }), t({ id: 6, res: "open" }),
    ]);
    expect(s.n).toBe(4); expect(s.open).toBe(1); expect(s.won).toBe(2);
    expect(s.pl).toBeCloseTo(-7.5, 6);
    expect(s.roi).toBeCloseTo(-0.1875, 6);
    expect(s.even).toBeCloseTo(1 / 1.625, 6);
    expect(s.low).toBeCloseTo(-7.5, 6);
    expect(s.pts.map((x) => Math.round(x * 100) / 100)).toEqual([9.5, -0.5, 2.5, -7.5]);
  });
  it("conta solo i trade veri collegati a questa prova, in ordine di data", () => {
    const s = trialStats(trial(), [t({ id: 9, d: "2027-01-05" }), t({ id: 8, d: "2027-01-06", res: "lost" }), t({ id: 3, tr: undefined }), t({ id: 4, tr: 7 }), t({ id: 5, sim: 1 })]);
    expect(s.pts.map((x) => Math.round(x * 10) / 10)).toEqual([9.5, -0.5]);
  });
  it("margine d'errore: solo da 30 trade, 1,96 volte la deviazione diviso la radice del numero", () => {
    expect(trialStats(trial(), many(29, (i) => ({ res: i % 2 ? "won" : "lost" }))).margin).toBeNull();
    // 20 vinti e 20 persi: media −0,025, scarti ±0,975, deviazione con 39 gradi di libertà
    const s = trialStats(trial(), many(40, (i) => ({ res: i % 2 ? "won" : "lost" })));
    expect(s.roi).toBeCloseTo(-0.025, 6);
    expect(s.margin).toBeCloseTo((1.96 * Math.sqrt((40 * 0.975 ** 2) / 39)) / Math.sqrt(40), 6);
  });
});

describe("la perdita massima e il numero di trade", () => {
  it("i conti prima di cominciare tornano con una simulazione a parte", () => {
    const n = 300, B = 20, w = 0.95, p = 1 / (1 + w); // metodo alla pari a quota 2,00
    let a = 12345; // mulberry32: sempre gli stessi numeri
    const rnd = () => { a = (a + 0x6d2b79f5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
    let hit = 0; const ends: number[] = [], R = 4000;
    for (let r = 0; r < R; r++) { let c = 0, low = 0; for (let i = 0; i < n; i++) { c += rnd() < p ? w : -1; low = Math.min(low, c); } if (low <= -B) hit++; ends.push(c / n); }
    const sd = Math.sqrt(ends.reduce((s, x) => s + x * x, 0) / R), c = planCheck(trial({ risk: 10, maxLoss: 200, target: 300 }, { odds: [2, 2] }), 5);
    expect(Math.abs(c.touch - hit / R)).toBeLessThan(0.025);
    expect(Math.abs(c.margin - 1.96 * sd)).toBeLessThan(0.005);
    expect(c.risks).toBe(20);
  });
  it("più perdita massima, meno volte la si tocca; senza quote scritte vale quota 2", () => {
    const at = (maxLoss: number) => planCheck(trial({ maxLoss, target: 300 }, { odds: undefined }), 5).touch;
    expect(at(100)).toBeGreaterThan(at(200)); expect(at(200)).toBeGreaterThan(at(300));
    expect(at(200)).toBeCloseTo(planCheck(trial({ maxLoss: 200, target: 300 }, { odds: [2, 2] }), 5).touch, 6);
  });
  it("toccata la perdita massima la prova è finita, anche se dopo si recupera", () => {
    const list = [...many(5, () => ({ res: "lost" })), ...many(6, (i) => ({ id: 2000 + i, d: "2027-01-09" }))];
    const s = trialStats(trial({ maxLoss: 50 }), list);
    expect(s.pl).toBeGreaterThan(0); expect(s.low).toBe(-50); expect(s.state).toBe("loss");
    expect(activeTrial([trial({ maxLoss: 50 })], list)).toBeNull();
  });
});

describe("il giudizio arriva solo alla fine", () => {
  const good = (n: number) => many(n, (i) => ({ res: i % 10 < 8 ? "won" : "lost" }));
  it("prima del numero deciso nessun giudizio, anche se va benissimo", () => {
    const s = trialStats(trial(), good(99));
    expect(s.state).toBe("run"); expect(s.verdict).toBeNull(); expect(s.roi - s.margin!).toBeGreaterThan(0);
  });
  it("al numero deciso: in utile, in perdita oppure dentro il margine d'errore", () => {
    expect(trialStats(trial(), good(100))).toMatchObject({ state: "target", verdict: "up" });
    expect(trialStats(trial({ maxLoss: 9999 }), many(100, (i) => ({ res: i % 10 < 2 ? "won" : "lost" })))).toMatchObject({ state: "target", verdict: "down" });
    expect(trialStats(trial(), many(100, (i) => ({ res: i % 2 ? "won" : "lost" })))).toMatchObject({ state: "target", verdict: "luck" });
  });
  it("chiusa a mano prima della fine: nessun giudizio", () => {
    expect(trialStats(trial({ end: "2027-02-01" }), good(50))).toMatchObject({ state: "end", verdict: null });
  });
});

describe("regole e collegamento dei trade", () => {
  it("un trade in regola non ha appunti; ogni regola saltata ha il suo", () => {
    expect(ruleBreaks(trial(), t())).toEqual([]);
    expect(ruleBreaks(trial(), t({ mkey: "o35" }))).toEqual(["mercato diverso"]);
    expect(ruleBreaks(trial(), t({ em: 80 }))).toEqual(["minuto 80"]);
    expect(ruleBreaks(trial(), t({ q: 3 }))).toEqual(["quota 3,00"]);
    expect(ruleBreaks(trial(), t({ s: 15 }))).toEqual(["rischio 15,00 €"]);
    expect(ruleBreaks(trial(), t({ s: 11 }))).toEqual([]); // entro il 20%
    expect(ruleBreaks(trial(), t({ em: undefined }))).toEqual(["non in diretta"]);
    expect(ruleBreaks(trial(), t({ em: undefined, st: "In diretta" }))).toEqual(["minuto non scritto"]);
    expect(ruleBreaks(trial({}, { side: "lay", odds: undefined }), t({ side: "lay", q: 2, s: 10 }))).toEqual([]);
    expect(ruleBreaks(trial({}, { side: "lay" }), t())).toEqual(["lato diverso"]);
    expect(ruleBreaks(trial({}, { when: "pre" }), t())).toEqual(["in diretta"]);
    expect(ruleBreaks(trial({}, { when: "pre" }), t({ em: undefined }))).toEqual([]);
    expect(ruleBreaks(trial({}, { mkey: undefined }), t({ mkey: "gg" }))).toEqual([]);
  });
  it("limiti scritti a metà: vale solo quello che c'è", () => {
    expect(ruleBreaks(trial({}, { mins: [60, null], odds: [null, 2.5] }), t({ em: 90, q: 1.2 }))).toEqual([]);
    expect(ruleBreaks(trial({}, { mins: [60, null], odds: [null, 2.5] }), t({ em: 50, q: 2.6 }))).toEqual(["minuto 50", "quota 2,60"]);
  });
  it("si propone da solo il trade con mercato, lato e momento della prova", () => {
    expect(fitsRule(trial(), t({ em: 80, q: 3 }))).toBe(true);
    expect(fitsRule(trial(), t({ mkey: "gg" }))).toBe(false);
    expect(fitsRule(trial(), t({ em: undefined }))).toBe(false);
  });
  it("entrano solo i trade veri, dal giorno di inizio, finché ci sono posti", () => {
    const x = t({ id: 5, tr: undefined });
    expect(canJoin(trial(), [], x)).toBe(true);
    expect(canJoin(trial(), [], { ...x, sim: 1 })).toBe(false);
    expect(canJoin(trial(), [], { ...x, d: "2027-01-01" })).toBe(false);
    const full = many(100, (i) => ({ res: i < 90 ? "won" : "open" }));
    expect(canJoin(trial(), full, x)).toBe(false); // 90 chiusi e 10 aperti: i 100 posti sono presi
    expect(canJoin(trial(), full, full[0])).toBe(true); // chi c'è già resta
    expect(canJoin(trial(), [...full.slice(1), t({ id: 1000, res: "void" })], x)).toBe(true); // un rimborso libera il posto
  });
  it("una prova alla volta: quella senza fine più recente", () => {
    const a = trial({ id: 1, end: "2027-01-01" }), b = trial({ id: 2 });
    expect(activeTrial([a, b], [])?.id).toBe(2);
    expect(activeTrial([a], [])).toBeNull();
  });
  it("trade simili lasciati fuori: si contano, con il risultato", () => {
    const s = trialStats(trial(), [t(), t({ id: 2, tr: undefined, res: "lost" }), t({ id: 3, tr: undefined, mkey: "gg" }), t({ id: 4, tr: undefined, d: "2026-12-30" }), t({ id: 5, tr: undefined, sim: 1 }), t({ id: 6, tr: undefined, q: 5 })]);
    expect(s.out).toEqual({ n: 1, pl: -10 });
    // stesso giorno, ma aperto prima di cominciare la prova: non è stato "lasciato fuori"
    expect(trialStats(trial(), [t({ id: 99, tr: undefined, d: "2027-01-02" }), t({ id: 101, tr: undefined, d: "2027-01-02" })]).out.n).toBe(1);
  });
  it("trade fuori regola e trade scritti a risultato già noto", () => {
    const s = trialStats(trial(), [t(), t({ id: 2, em: 88 }), t({ id: 3, late: 1 })]);
    expect(s.off).toBe(1); expect(s.late).toBe(1);
  });
});

describe("la stima contro quello che è successo", () => {
  const put = (id: number, fh: number, fa: number) => getStore().byId.set(id, { id, fh, fa, hh: 0, ha: 0 } as unknown as Match);
  it("conta se l'esito è uscito a fine partita, non come hai chiuso il trade", () => {
    put(1, 2, 1); put(2, 1, 0); put(3, 3, 0); put(4, 0, 0);
    const s = trialStats(trial(), [
      t({ id: 1, mid: 1, p: 0.6, res: "exit", exitpl: -2 }), t({ id: 2, mid: 2, p: 0.5, res: "lost" }), t({ id: 3, mid: 3, p: 0.7 }), t({ id: 4, mid: 4, p: 0.2, res: "lost" }),
      t({ id: 5, mid: 1 }), t({ id: 6, mid: 99, p: 0.9 }),
    ]);
    expect(s.est!.n).toBe(4); expect(s.est!.exp).toBeCloseTo(0.5, 6); expect(s.est!.real).toBeCloseTo(0.5, 6);
    expect(s.est!.margin).toBeCloseTo((1.96 * Math.sqrt(0.24 + 0.25 + 0.21 + 0.16)) / 4, 6);
  });
  it("senza stime salvate non c'è confronto", () => { expect(trialStats(trial(), [t()]).est).toBeNull(); });
});

describe("quando finisce", () => {
  it("al ritmo tenuto finora; niente data con pochi trade o pochi giorni", () => {
    const list = many(20, () => ({ d: "2027-01-10" }));
    // 20 chiusi in 20 giorni (dal 2 al 21 gennaio): ne mancano 80, 80 giorni dopo
    expect(trialStats(trial(), list, "2027-01-21").eta).toBe("2027-04-11");
    expect(trialStats(trial(), list.slice(0, 4), "2027-01-21").eta).toBeNull();
    expect(trialStats(trial(), list, "2027-01-05").eta).toBeNull();
  });
});

describe("esportazione", () => {
  it("il CSV ha in fondo prova, stima e minuto di ingresso", () => {
    const [head, row, none] = tradesCsv([t({ p: 0.583 }), t({ tr: undefined, em: undefined })]).split("\r\n").map((r) => r.split(";"));
    expect(head.slice(-3)).toEqual(['"prova"', '"stima_pct"', '"minuto_ingresso"']);
    expect(row.slice(-3)).toEqual(['"sì"', '"58,3"', '"60"']);
    expect(none.slice(-3)).toEqual(['""', '""', '""']);
  });
});

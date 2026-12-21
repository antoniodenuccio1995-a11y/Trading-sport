import { describe, expect, it } from "vitest";
import { combinedO25, disciplineNotes, formNotes, halvesNotes, homeNotes, leagueNotes, matchNotes, statsCandidates, tableNotes, teamNotes } from "../src/assistant/notes";
import { sanitizeManifest } from "../src/assistant/art";
import type { Match } from "../src/data/types";
import type { Forecast } from "../src/stats/poisson";
import type { Trade } from "../src/data/trades";

let nid = 0;
const mk = (d: number, h: number, a: number, fh: number | null, fa: number | null, hh: number | null = null, ha: number | null = null, s = "2026/27", lg = "I1"): Match => ({
  i: 0, id: ++nid, lg, s, d, ko: d * 1440 + 900, h, a, fh, fa, hh, ha, shh: null, sha: null, soh: null, soa: null, coh: null, coa: null, yeh: null, yea: null,
  reh: null, rea: null, oh: null, od: null, oa: null, oo: null, ou: null, ch: null, cd: null, ca: null, co: null, cu: null, bh: null, bd: null, ba: null,
});
const NAMES: Record<number, string> = { 1: "Alfa", 2: "Beta", 3: "Gamma", 4: "Delta", 5: "Epsilon", 6: "Zeta" };
const name = (id: number) => NAMES[id] ?? `S${id}`;
const fc = (p: Partial<Forecast>): Forecast => ({ lh: 1.4, la: 1.1, home: .4, draw: .3, away: .3, o15: .7, o25: .5, o35: .3, btts: .5, ht05: .7, ht15: .35, top: [], sample: { league: 100, home: 10, away: 10 }, halves: null, ...p });

describe("parere del capitano · partite del giorno", () => {
  it("Over 2,5 combinato: media tra casa in casa e ospite fuori (ricalcolo a mano)", () => {
    // Alfa in casa: 5 partite, 3 con almeno 3 gol; Beta fuori: 5 partite, 4 con almeno 3 gol → (60% + 80%) / 2 = 70%
    const L = [mk(1, 1, 3, 2, 1), mk(2, 1, 4, 1, 0), mk(3, 1, 5, 3, 0), mk(4, 1, 6, 0, 0), mk(5, 1, 3, 2, 2),
      mk(1, 3, 2, 1, 2), mk(2, 4, 2, 2, 2), mk(3, 5, 2, 0, 3), mk(4, 6, 2, 1, 0), mk(5, 3, 2, 4, 1)];
    const m = mk(10, 1, 2, null, null);
    const c = combinedO25(m, [...L, m])!;
    expect(c.n).toBe(5);
    expect(c.o25).toBeCloseTo(0.7, 10);
  });
  it("differenza più grande tra modello e quote medie (almeno 5 punti) e partita più ricca di gol", () => {
    const L = [mk(1, 1, 3, 2, 1), mk(2, 1, 4, 1, 0), mk(3, 1, 5, 3, 0), mk(4, 1, 6, 0, 0), mk(5, 1, 3, 2, 2),
      mk(1, 3, 2, 1, 2), mk(2, 4, 2, 2, 2), mk(3, 5, 2, 0, 3), mk(4, 6, 2, 1, 0), mk(5, 3, 2, 4, 1)];
    const a = { ...mk(10, 1, 2, null, null), oh: 2.0, od: 3.4, oa: 4.0 };
    const b = { ...mk(10, 3, 4, null, null), oh: 2.5, od: 3.2, oa: 3.0 };
    // quote senza margine per a: 1/2, 1/3.4, 1/4 normalizzate
    const s = 1 / 2 + 1 / 3.4 + 1 / 4, impA = { home: 0.5 / s, draw: (1 / 3.4) / s, away: 0.25 / s };
    const fcs = new Map([[a.id, fc({ home: impA.home + 0.12, draw: impA.draw - 0.06, away: impA.away - 0.06 })], [b.id, fc({ home: 0.36, draw: 0.31, away: 0.33 })]]);
    const notes = homeNotes([a, b], "oggi", () => [...L, a, b], (m) => fcs.get(m.id) ?? null, name);
    expect(notes[0].text).toBe("Oggi in campo 2 partite.");
    expect(notes[1].text).toBe(`Lo scarto più ampio tra stima e mercato: Alfa–Beta, 1 (Alfa). Stima ${Math.round((impA.home + 0.12) * 100)}%, mercato ${Math.round(impA.home * 100)}%. In casi così ha avuto ragione il mercato.`);
    expect(notes[2].text).toContain("Alfa–Beta, Over 2,5 nel 70%");
  });
  it("giorno senza partite", () => {
    expect(homeNotes([], "domani", () => [], () => null, name)[0].text).toContain("Nessuna partita per domani");
  });
});

describe("parere del capitano · partita", () => {
  it("partita finita: esito e Over confrontati con il modello di prima del fischio", () => {
    const m = mk(20, 1, 2, 1, 2);
    const n = matchNotes("panoramica", m, { league: [], all: [], fc: fc({ home: 0.5, draw: 0.28, away: 0.22, o25: 0.61 }), name });
    expect(n[0].text).toBe("Finita 1–2. Alla vigilia la probabilità della vittoria di Beta era del 22%, non l'esito favorito.");
    expect(n[1].text).toBe("Over 2,5 arrivato: la probabilità era del 61%.");
    // esito favorito e percentuale che inizia per vocale (dell'80%)
    const w = matchNotes("panoramica", mk(21, 1, 2, 2, 0), { league: [], all: [], fc: fc({ home: 0.8, draw: 0.12, away: 0.08, o25: 0.4 }), name });
    expect(w[0].text).toBe("Finita 2–0. Alla vigilia la probabilità della vittoria di Alfa era dell'80%, esito favorito.");
    expect(w[1].text).toBe("Under 2,5: la probabilità dell'Over era del 40%.");
  });
  it("statistiche: differenze dalla media nella stessa sede, solo se nette", () => {
    // stagione: Alfa in casa segna 3 a partita (5 partite), il resto del campionato 1 a partita in casa
    const L: Match[] = [];
    for (let i = 0; i < 5; i++) L.push(mk(i + 1, 1, 3 + i % 3, 3, 1));
    for (let i = 0; i < 5; i++) L.push(mk(i + 1, 4 + i % 3, 2, 1, 1));
    for (let i = 0; i < 10; i++) L.push(mk(i + 1, 3 + i % 4, 5 + i % 2, 1, 0));
    const m = mk(30, 1, 2, null, null);
    const all = [...L, m];
    // media del campionato in casa: gol fatti dalle squadre di casa / partite (prima della partita)
    const home = L.reduce((s, x) => s + x.fh!, 0) / L.length;
    // Over 2,5 in casa nel campionato: solo le 5 partite 3-1 di Alfa su 20 → 25%; Alfa in casa 5 su 5
    const over = L.filter((x) => x.fh! + x.fa! > 2).length / L.length;
    const n = statsCandidates(m, all, name).map((x) => x.text);
    expect(n).toContain(`Alfa in casa segna 3,0 gol a partita (media del campionato ${home.toFixed(1).replace(".", ",")}).`);
    expect(n).toContain(`Over 2,5 nel 100% delle partite di Alfa in casa (media del campionato ${Math.round(over * 100)}%).`);
    // la differenza più netta viene prima: Over +75 punti (peso 1,5) contro gol +100% (peso 1,0)
    expect(n[0]).toContain("Over 2,5 nel 100%");
  });
  it("statistiche con poche partite: avviso di prudenza", () => {
    const m = mk(30, 1, 2, null, null);
    expect(statsCandidates(m, [mk(1, 1, 3, 1, 0), m], name)[0].tone).toBe("warn");
  });
  it("tempi: quota di gol nel secondo tempo e partite con gol nel primo (ricalcolo)", () => {
    // Alfa in casa: 4 partite 2-1 con 1-0 all'intervallo → gol: 1T 1, 2T 2 a partita
    const L = [1, 2, 3, 4].map((d) => mk(d, 1, 3, 2, 1, 1, 0));
    // Beta fuori: 4 partite 0-0 all'intervallo, 1-1 finale → tutti i gol nel 2T
    L.push(...[1, 2, 3, 4].map((d) => mk(d, 4, 2, 1, 1, 0, 0)));
    const m = mk(10, 1, 2, null, null);
    const n = halvesNotes(m, [...L, m], name);
    const leagueShare = (4 * 2 + 4 * 2) / (4 * 3 + 4 * 2); // gol del 2T su tutti i gol del campionato
    expect(n[0].text).toBe(`Gol nel 2° tempo: 67% del totale con Alfa in casa, 100% con Beta fuori (media del campionato ${Math.round(leagueShare * 100)}%).`);
    expect(n[1].text).toBe("Gol nel 1° tempo: in 4 partite su 4 di Alfa in casa, in 0 su 4 di Beta fuori.");
  });
  it("classifica prima della partita e vantaggio della prima", () => {
    const L = [mk(1, 1, 2, 2, 0), mk(2, 1, 3, 1, 0), mk(3, 2, 3, 1, 1), mk(4, 4, 1, 0, 0)];
    const m = mk(10, 1, 2, null, null);
    const n = tableNotes(m, [...L, m], name);
    // Alfa: 3+3+1 = 7 punti; Beta, Gamma e Delta 1 punto: decide la differenza reti (Delta 0, Gamma −1, Beta −2) → Beta 4ª
    expect(n[0].text).toBe("Alfa 1° con 7 punti, Beta 4° con 1: 6 punti di differenza.");
    expect(n[1].text).toBe("Alfa in testa, +6 sulla seconda.");
  });
  it("forma: punti nelle ultime 5 e precedenti", () => {
    const L = [mk(1, 1, 3, 1, 0), mk(2, 3, 1, 1, 1), mk(3, 1, 4, 0, 2), mk(4, 5, 1, 0, 3), mk(5, 1, 6, 2, 2), mk(6, 1, 3, 1, 0),
      mk(1, 2, 3, 0, 0), mk(2, 2, 4, 1, 0), mk(3, 5, 2, 2, 2), mk(4, 2, 6, 3, 0), mk(5, 6, 2, 0, 1), mk(6, 2, 5, 0, 1)].sort((x, y) => x.d - y.d);
    const m = mk(10, 1, 2, null, null);
    // Alfa ultime 5 (giorni 2-6): N, P, V, N, V = 1+0+3+1+3 = 8; Beta ultime 5 (giorni 2-6): V, N, V, V, P = 3+1+3+3+0 = 10
    const n = formNotes(m, [...L, m], name);
    expect(n[0].text).toBe("Ultime 5: Alfa 8 punti su 15, Beta 10 su 15.");
    expect(n[1].text).toContain("Pochi precedenti");
  });
});

describe("parere del capitano · campionato e squadra", () => {
  it("campionato: gol a partita e Over rispetto alle stagioni precedenti", () => {
    const season = Array.from({ length: 10 }, (_, i) => mk(i + 1, 1 + i % 4, 2 + i % 3, i % 2 ? 3 : 1, 1)); // 5 da 4 gol, 5 da 2 gol
    const past = Array.from({ length: 50 }, (_, i) => mk(i + 1, 1, 2, i % 5 === 0 ? 2 : 1, 0, null, null, "2025/26")); // 10 da 2 gol, 40 da 1 gol
    const n = leagueNotes("risultati", season, [past], name);
    const gpm = (5 * 4 + 5 * 2) / 10, hg = (10 * 2 + 40 * 1) / 50;
    expect(n[0].text).toBe(`Quest'anno ${gpm.toFixed(2).replace(".", ",")} gol a partita, Over 2,5 nel 50%. La stagione prima: ${hg.toFixed(2).replace(".", ",")} gol, Over nello 0%.`);
  });
  it("campionato: prima in classifica e distacco", () => {
    const season = [mk(1, 1, 2, 1, 0), mk(2, 1, 3, 2, 0), mk(3, 2, 3, 0, 0)];
    expect(leagueNotes("classifica", season, [], name)[1].text).toBe("Alfa in testa con 6 punti, +5 su Beta.");
  });
  it("squadra: stagione contro storico e serie in corso", () => {
    const season = [mk(1, 1, 2, 2, 0), mk(2, 3, 1, 0, 1), mk(3, 1, 4, 3, 1), mk(4, 5, 1, 1, 2)]; // 4 vittorie: gol fatti 8, subiti 2
    const hist = Array.from({ length: 10 }, (_, i) => mk(i + 1, 1, 2, 1, 1, null, null, "2025/26")); // 1-1 sempre
    const n = teamNotes(1, season, hist, name);
    expect(n[0].text).toBe("Quest'anno 2,0 gol fatti e 0,5 subiti a partita; nello storico 1,0 e 1,0.");
    expect(n[1].text).toBe("Over 2,5 nel 50% delle sue partite (storico 0%).");
    expect(n[2].text).toContain("4 vittorie di fila");
  });
});

describe("parere del capitano · disciplina", () => {
  let seq = 0;
  const t = (d: string, res: string, s = 10, extra: Partial<Trade> = {}): Trade =>
    ({ id: 1_800_000_000_000 + ++seq * 60000, d, lg: "Serie A", m: `P${seq}`, mk: "1", side: "back", q: 2, s, comm: 0, res, exitpl: null, ...extra } as Trade);
  const set = { cap: 100, pct: 2, dl: 10 };
  it("dopo una perdita: pausa; vicino al limite: quanto resta (meno tipografico)", () => {
    seq = 0;
    const d = disciplineNotes([t("2026-12-01", "won", 10), t("2026-12-01", "lost", 7)], set, "2026-12-01", 0);
    // risultato di oggi: +10 − 7 = +3 → resta il limite di 10 € (pl positivo): giallo solo se si è vicini al limite
    expect(d.lastLoss).toBe(true);
    expect(d.notes[0].text).toContain("mezz'ora di pausa");
    const w = disciplineNotes([t("2026-12-01", "lost", 7)], set, "2026-12-01", 0);
    expect(w.light).toBe("warn");
    expect(w.notes.find((x) => x.text.startsWith("Vicino al limite"))!.text).toBe("Vicino al limite: puoi perdere ancora 3,00 €. Riduci o fermati.");
  });
  it("limite raggiunto: si va negli spogliatoi; chiave diversa per stato", () => {
    seq = 0;
    const d = disciplineNotes([t("2026-12-01", "lost", 6), t("2026-12-01", "lost", 5)], set, "2026-12-01", 0);
    expect(d.light).toBe("stop");
    expect(d.notes[0].text).toBe("Limite di perdita raggiunto (−11,00 €). Per oggi si va negli spogliatoi.");
    expect(d.key.startsWith("2026-12-01|stop|")).toBe(true);
  });
  it("trade da chiudere e trade aperti: uscire come deciso", () => {
    seq = 0;
    const d = disciplineNotes([t("2026-12-01", "open"), t("2026-12-01", "open"), t("2026-12-01", "open")], set, "2026-12-01", 1);
    expect(d.notes.map((x) => x.text)).toEqual([
      "Un trade su una partita già finita: chiudilo nel registro.",
      "2 trade aperti: esci come da piano.",
    ]);
  });
  it("giornata tranquilla: dentro il limite", () => {
    seq = 0;
    expect(disciplineNotes([t("2026-11-30", "won")], set, "2026-12-01", 0).notes[0].text).toBe("Dentro il limite di oggi: puoi perdere ancora 10,00 €. Un trade alla volta, con un piano.");
  });
});

describe("animazioni di Fulvio · manifest", () => {
  it("tiene solo voci valide: abito e azione noti, percorso relativo, tipo ammesso", () => {
    const m = sanitizeManifest({ art: {
      kit: { walk: { src: "fulvio/kit-walk.webp", kind: "animated" }, dance: { src: "x.webp", kind: "image" }, run: { src: "../x.webp", kind: "image" } },
      coach: { card: { src: "/abs.webm", kind: "video" }, idle: { src: "fulvio/c.webm", kind: "video", loop: false, ms: 900 } },
      cape: { idle: { src: "a.webp", kind: "image" } },
    } });
    expect(m).toEqual({ kit: { walk: { src: "fulvio/kit-walk.webp", kind: "animated", ms: undefined, loop: true } }, coach: { idle: { src: "fulvio/c.webm", kind: "video", ms: 900, loop: false } } });
  });
});

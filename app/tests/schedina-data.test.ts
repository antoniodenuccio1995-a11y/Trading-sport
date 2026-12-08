// Schedine salvate: i dati della versione 1.12 (una riga per giocata) diventano una riga per partita.
import { describe, expect, it } from "vitest";
import { clean, MAX_WIN, report, type SchedinaLeg } from "../src/data/schedina";

describe("lettura delle schedine salvate", () => {
  it("versione 1.12: due giocate sulla stessa partita diventano una combo, la quota va riscritta", () => {
    const old = [
      { id: "a", matchId: 7, ev: "1", label: "Inter – Milan", pick: "1", d: 20000, p: 0.5, odd: 1.9, margin: 0.05, lh: 1.6, la: 1.1, src: "modello" },
      { id: "b", matchId: 7, ev: "o25", label: "Inter – Milan", pick: "Over 2,5", d: 20000, p: 0.55, odd: 1.8, margin: 0.04, lh: 1.6, la: 1.1, src: "modello" },
      { id: "c", matchId: 9, ev: "X", label: "Roma – Lazio", pick: "X", d: 20001, p: 0.3, odd: 3.2, margin: null, lh: 1.2, la: 1.2, src: "modello" },
      { id: "d", matchId: null, ev: null, label: "Juve – Napoli, 1X", pick: "", d: null, p: 0.6, odd: 1.4, margin: null, lh: null, la: null, src: "manuale" },
    ];
    const l = clean(old);
    expect(l.length).toBe(3);
    expect(l[0]).toMatchObject({ id: "a", matchId: 7, evs: ["1", "o25"], odd: null, margin: null, src: "modello", mm: null });
    expect(l[1]).toMatchObject({ id: "c", evs: ["X"], odd: 3.2, src: "modello" });
    expect(l[2]).toMatchObject({ id: "d", matchId: null, evs: [], label: "Juve – Napoli, 1X", p: 0.6, odd: 1.4, src: "manuale" });
  });
  it("versione 1.12: giocate che non possono uscire insieme restano due righe; quelle già comprese si tolgono", () => {
    const old = [
      { id: "a", matchId: 7, ev: "1", label: "Inter – Milan", pick: "1", d: 20000, p: 0.5, odd: 1.9, margin: null, src: "modello" },
      { id: "b", matchId: 7, ev: "X", label: "Inter – Milan", pick: "X", d: 20000, p: 0.3, odd: 3.2, margin: null, src: "modello" },
      { id: "c", matchId: 9, ev: "1X", label: "Roma – Lazio", pick: "1X", d: 20001, p: 0.7, odd: 1.3, margin: null, src: "modello" },
      { id: "e", matchId: 9, ev: "1", label: "Roma – Lazio", pick: "1", d: 20001, p: 0.45, odd: 2.1, margin: null, src: "modello" },
    ];
    const l = clean(old);
    expect(l.map((x) => [x.id, x.evs])).toEqual([["a", ["1"]], ["b", ["X"]], ["c", ["1"]]]);
    expect(l[1].odd).toBe(3.2);
  });
  it("formato nuovo: giocate sconosciute (es. bancate) scartate, modello salvato controllato", () => {
    const mm = { lh: 1.5, la: 1.1, h1: [0.6, 0.45], h2: [0.9, 0.65], halvesFromData: true };
    const l = clean([
      { id: "x", matchId: 3, evs: ["gg", "lay:1"], label: "A – B", d: 1, p: null, odd: 2.5, margin: null, mm, src: "modello" },
      { id: "y", matchId: 4, evs: ["1"], label: "C – D", d: 1, p: null, odd: 2, margin: null, mm: { lh: -1 }, src: "modello" },
      { id: "z", matchId: 5, evs: ["lay:1"], label: "E – F", d: 1, p: null, odd: 2, margin: null, mm, src: "modello" },
      "spazzatura", null, { id: 3 },
    ]);
    expect(l[0]).toMatchObject({ evs: ["gg"], mm });
    expect(l[1].mm).toBeNull();
    expect(l[2]).toMatchObject({ src: "manuale", evs: [], matchId: null });
    expect(l.length).toBe(3);
  });
  it("versione 1.14: contano solo le quote inserite, quelle riempite dall'app con la media delle fonti si tolgono", () => {
    const l = clean([
      { id: "f", matchId: 3, evs: ["1"], label: "A – B", d: 1, p: 0.5, odd: 1.95, margin: 0.05, mm: null, src: "modello" },
      { id: "g", matchId: 4, evs: ["X"], label: "C – D", d: 1, p: 0.3, odd: 3.1, margin: null, mm: null, src: "modello" },
    ]);
    expect(l[0]).toMatchObject({ id: "f", odd: null, margin: null });
    expect(l[1]).toMatchObject({ id: "g", odd: 3.1, margin: null });
  });
  it("il valore atteso tiene conto della vincita massima per schedina", () => {
    const leg: SchedinaLeg = { id: "m", matchId: null, evs: [], label: "a mano", d: null, p: 0.002, odd: 1000, margin: null, mm: null, src: "manuale" };
    expect(report([leg]).a.combo.ev).toBeCloseTo(0.002 * 1000 - 1, 12);
    // con 100 € la vincita si ferma a 50.000: conta come quota 500
    expect(report([leg], 100).a.combo.ev).toBeCloseTo(0.002 * (MAX_WIN / 100) - 1, 12);
    expect(report([leg], 10).a.combo.ev).toBeCloseTo(0.002 * 1000 - 1, 12);
    expect(report([{ ...leg, p: 0 }]).notes.some((n) => n.text.includes("Infinity"))).toBe(false);
  });
});

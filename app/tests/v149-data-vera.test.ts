// Data vera dei dati: si mostra l'ora in cui hanno risposto le fonti, non quella di pubblicazione.
import { describe, expect, it } from "vitest";
import { dataAge, lateText } from "../src/data/store";

const late = [{ lg: "SP2", src: "fd", at: "2026-12-17T00:41:00+00:00" }, { lg: "SP2", src: "om", at: null }];

describe("data vera dei dati", () => {
  it("mostra l'ora delle fonti e tiene quella di pubblicazione per riconoscere un indice nuovo", () => {
    expect(dataAge({ generatedAt: "2026-12-17T06:55:02Z", data: { at: "2026-12-17T06:30:07+00:00", late } }))
      .toEqual({ generatedAt: "2026-12-17T06:55:02Z", dataAt: "2026-12-17T06:30:07+00:00", late });
  });
  it("con un indice vecchio, o senza risposte registrate, resta l'ora di pubblicazione", () => {
    const g = "2026-12-17T06:55:02Z";
    expect(dataAge({ generatedAt: g })).toEqual({ generatedAt: g, dataAt: g, late: [] });
    expect(dataAge({ generatedAt: g, data: { at: null, late: [] } }).dataAt).toBe(g);
  });
  it("conta i campionati, non le fonti", () => {
    expect(lateText([])).toBe("");
    expect(lateText(late)).toBe("1 campionato in ritardo");
    expect(lateText([...late, { lg: "D2", src: "fd", at: null }])).toBe("2 campionati in ritardo");
  });
});

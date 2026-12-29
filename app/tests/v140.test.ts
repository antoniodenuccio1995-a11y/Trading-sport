// 1.40: la risposta a parole sulla quota che vedi.
import { describe, expect, it } from "vitest";
import { quoteSays } from "../src/stats/verdict";
import { breakEven } from "../src/stats/strategies";

describe("la quota che vedi", () => {
  it("bassa in rosso con la quota che serve, alta mai verde", () => {
    const be = breakEven("back", 0.5, 5)!; // 1 + 0,5 / (0,5 × 0,95) = 2,0526
    expect(be).toBeCloseTo(1 + 0.5 / (0.5 * 0.95), 6);
    expect(quoteSays(be, 1.95, true)).toEqual({ tone: "neg", text: "Quota troppo bassa: serve almeno 2,05." });
    for (const q of [2.05, 2.06, 2.2, 3, 10]) expect(quoteSays(be, q, true).tone).toBe("over");
    expect(quoteSays(be, 2.05, true).text).toMatch(/^In pari/);
  });
  it("lo scarto dal mercato: da 5 punti in su la risposta cambia", () => {
    // in pari a 2,00 (50%): 2,20 è il 45,5% (4,5 punti), 2,25 è il 44,4% (5,6 punti)
    expect(quoteSays(2, 2.2, true).text).toMatch(/^Sopra la stima/);
    expect(quoteSays(2, 2.25, true).text).toMatch(/^Molto sopra/);
  });
  it("non giudica senza quote di prima del via, senza stima o a campo vuoto", () => {
    expect(quoteSays(2, 1.5, false)).toMatchObject({ tone: "" });
    expect(quoteSays(null, 1.5, true)).toMatchObject({ tone: "" });
    expect(quoteSays(2, null, true)).toEqual({ tone: "", text: "Scrivi la quota che vedi." });
  });
});

import { describe, expect, it } from "vitest";
import type { Match } from "../src/data/types";
import { pinnacleFair } from "../src/stats/pinnacle";

const m = (o: Partial<Match>) => ({ ph: null, pd: null, pa: null, po: null, pu: null, pch: null, pcd: null, pca: null, pco: null, pcu: null, ...o }) as Match;

describe("pinnacleFair", () => {
  it("toglie il margine con il metodo proporzionale (ricalcolo a mano)", () => {
    // 1/2,10 + 1/3,50 + 1/3,60 = 0,47619 + 0,28571 + 0,27778 = 1,03968
    const f = pinnacleFair(m({ pch: 2.1, pcd: 3.5, pca: 3.6, pco: 1.88, pcu: 2.01 }))!;
    expect(f.home).toBeCloseTo(0.47619 / 1.03968, 4);
    expect(f.draw).toBeCloseTo(0.28571 / 1.03968, 4);
    expect(f.away).toBeCloseTo(0.27778 / 1.03968, 4);
    expect(f.home! + f.draw! + f.away!).toBeCloseTo(1, 10);
    // 1/1,88 + 1/2,01 = 0,53191 + 0,49751 = 1,02942
    expect(f.over).toBeCloseTo(0.53191 / 1.02942, 4);
    expect(f.over! + f.under!).toBeCloseTo(1, 10);
  });
  it("chiusura se c'è, altrimenti apertura; scelta esplicita", () => {
    const x = m({ ph: 2, pd: 4, pa: 4, pch: 3, pcd: 3, pca: 3, po: 2, pu: 2 });
    expect(pinnacleFair(x)!.home).toBeCloseTo(1 / 3, 10);
    expect(pinnacleFair(x, "open")!.home).toBeCloseTo(0.5, 10);
    expect(pinnacleFair(x)!.over).toBeCloseTo(0.5, 10); // Over/Under solo in apertura
    expect(pinnacleFair(x, "close")!.over).toBeNull();
  });
  it("gruppo incompleto o assente → null", () => {
    expect(pinnacleFair(m({ ph: 2, pd: 3.4 }))).toBeNull();
    expect(pinnacleFair(m({}))).toBeNull();
    const f = pinnacleFair(m({ po: 1.9, pu: 1.9 }))!;
    expect(f.home).toBeNull(); expect(f.over).toBeCloseTo(0.5, 10);
  });
});

import { describe, expect, it } from "vitest";
import { BORDERS, CONTINENTS, COUNTRIES, ICE, LAKES, RIVERS } from "../src/data/geo/mappa";
import { clipRing, parseRings, rotator, shortest, unproject } from "../src/ui/sections/globe";
import { continentFilters, countriesOnMap } from "../src/ui/sections/LeagueMap";
import type { League } from "../src/data/types";

const lg = (code: string, country: string, countryName: string): League => ({ code, name: code, country, countryName, tier: 1, sort: 0 });
const all = (d: string) => parseRings(d).flatMap((r) => Array.from({ length: r.length / 2 }, (_, i) => [r[2 * i], r[2 * i + 1]] as [number, number]));

describe("forme del globo", () => {
  it("sette continenti con coordinate geografiche valide", () => {
    expect(CONTINENTS.map((c) => c.name)).toEqual(["Europa", "Asia", "Africa", "Nord America", "Sud America", "Oceania", "Antartide"]);
    for (const c of CONTINENTS) {
      const pts = all(c.d);
      expect(pts.length).toBeGreaterThan(30);
      expect(pts.every(([x, y]) => x >= -180.05 && x <= 180.05 && y >= -90.05 && y <= 90.05)).toBe(true);
    }
  });
  it("dettagli: confini, fiumi, laghi e ghiacci con coordinate valide", () => {
    for (const d of [BORDERS, RIVERS, LAKES, ICE]) {
      const pts = all(d);
      expect(pts.length).toBeGreaterThan(20);
      expect(pts.every(([x, y]) => x >= -180.05 && x <= 180.05 && y >= -90.05 && y <= 90.05)).toBe(true);
    }
    // la Groenlandia (ghiaccio) sta tra 60° e 84° N
    expect(all(ICE).every(([, y]) => y > 58 && y < 84)).toBe(true);
  });
  it("continente di ogni paese (Turchia e Azerbaigian con l'Europa, come in UEFA)", () => {
    for (const [k, c] of Object.entries(COUNTRIES)) expect(c.cont, k).toBe("Europe");
  });
  it("i paesi stanno dove devono (centro e confini)", () => {
    // centri attesi (circa): lon, lat
    const near: Record<string, [number, number]> = { ITA: [12.5, 42.8], ESP: [-3.6, 40.3], ENG: [-1.5, 52.8], GER: [10.4, 51.1], FRA: [2.4, 46.6], NED: [5.5, 52.2], POR: [-8.0, 39.6], DNK: [9.6, 56.0], ROU: [25.0, 45.9], CRO: [16.4, 45.1] };
    for (const [code, [lon, lat]] of Object.entries(near)) {
      const c = COUNTRIES[code];
      expect(Math.hypot(c.lon - lon, c.lat - lat), code).toBeLessThan(1.6);
      // Roma (12,5° E 41,9° N) cade nel riquadro dell'Italia
      if (code === "ITA") {
        const pts = all(c.d), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
        expect(Math.min(...xs) < 12.5 && Math.max(...xs) > 12.5 && Math.min(...ys) < 41.9 && Math.max(...ys) > 41.9).toBe(true);
      }
    }
  });
});

describe("conti del globo", () => {
  it("lettura delle forme", () => {
    const [r] = parseRings("M10 20l1 0 0 1-1 0z");
    expect(Array.from(r)).toEqual([10, 20, 11, 20, 11, 21, 10, 21]);
    expect(parseRings("M1 2l1 0 0 1zM5 5l1 0 0 1z")).toHaveLength(2);
  });
  it("proiezione: centro, bordo, faccia nascosta e inverso", () => {
    const rot = rotator(10, 42);
    const [x, y, z] = rot(10, 42);
    expect(Math.abs(x) + Math.abs(y)).toBeLessThan(1e-12); expect(z).toBeCloseTo(1);
    expect(rot(-170, -42)[2]).toBeCloseTo(-1); // antipodo
    expect(rot(100, 0)[2]).toBeLessThan(0.01); // 90° più a est, vicino al bordo... (latitudine 0 e centro a 42° N)
    for (const [lon, lat] of [[12.5, 41.9], [-3.7, 40.4], [30, 60], [10, 42]]) {
      const p = rot(lon, lat);
      const back = unproject(p[0], p[1], 10, 42)!;
      expect(back[0]).toBeCloseTo(lon, 6); expect(back[1]).toBeCloseTo(lat, 6);
    }
    expect(unproject(0.8, 0.8, 0, 0)).toBeNull();
  });
  it("taglio sul bordo: anello tutto dietro sparisce, a metà resta dentro il disco", () => {
    const rot = rotator(0, 0);
    const back = new Float64Array([170, -10, 175, -10, 175, 10, 170, 10]);
    expect(clipRing(back, rot)).toBeNull();
    const half = new Float64Array([60, -20, 120, -20, 120, 20, 60, 20]);
    const xy = clipRing(half, rot)!;
    expect(xy.length).toBeGreaterThan(6);
    for (let i = 0; i < xy.length; i += 2) expect(Math.hypot(xy[i], xy[i + 1])).toBeLessThanOrEqual(1 + 1e-9);
    // tocca il bordo (arco)
    expect(Math.max(...xy.filter((_, i) => i % 2 === 0))).toBeCloseTo(1, 2);
  });
  it("strada più corta tra due longitudini", () => {
    expect(shortest(170, -170)).toBe(20);
    expect(shortest(-170, 170)).toBe(-20);
    expect(shortest(0, 90)).toBe(90);
  });
  it("raggruppa i campionati per paese e salta quelli senza forma (Champions League)", () => {
    const list = countriesOnMap([lg("I1", "ITA", "Italia"), lg("I2", "ITA", "Italia"), lg("CL", "UEFA", "Europa"), lg("E0", "ENG", "Inghilterra")], COUNTRIES);
    expect(list.map((c) => [c.code, c.cont, c.leagues.map((l) => l.code)])).toEqual([["ITA", "Europe", ["I1", "I2"]], ["ENG", "Europe", ["E0"]]]);
  });
  it("filtri per continente: conta i campionati, gli altri sono da sbloccare, niente Antartide", () => {
    const list = countriesOnMap([lg("I1", "ITA", "Italia"), lg("I2", "ITA", "Italia"), lg("E0", "ENG", "Inghilterra")], COUNTRIES);
    const f = continentFilters(CONTINENTS, list);
    expect(f.map((x) => x.key)).not.toContain("Antarctica");
    expect(f.find((x) => x.key === "Europe")!.n).toBe(3);
    expect(f.filter((x) => x.n === 0).map((x) => x.name)).toEqual(["Asia", "Africa", "Nord America", "Sud America", "Oceania"]);
  });
});

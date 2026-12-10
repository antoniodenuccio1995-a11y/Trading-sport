import { describe, expect, it } from "vitest";
import { BORDERS, CITIES, CONTINENTS, COUNTRIES, DOT_LAT0, DOT_STEP, ICE, LAKES, LAND_DOTS, RIVERS } from "../src/data/geo/mappa";
import { capRing, centerScale, clipCap, clipRing, parseRings, perspective, rotator, shortest, subsolar, unproject } from "../src/ui/sections/globe";
import { camDist, continentFilters, countriesOnMap, decodeDots, limbRadius, todayCounts } from "../src/ui/sections/LeagueMap";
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
  it("partite del giorno per campionato e per paese", () => {
    const L = [lg("I1", "ITA", "Italia"), lg("I2", "ITA", "Italia"), lg("E0", "ENG", "Inghilterra")];
    const t = todayCounts([{ lg: "I1" }, { lg: "I1" }, { lg: "I2" }, { lg: "XX" }], new Map(L.map((l) => [l.code, l])));
    expect([...t.byLeague]).toEqual([["I1", 2], ["I2", 1]]);
    expect([...t.byCountry]).toEqual([["ITA", 3]]);
  });
});

describe("notte e giorno", () => {
  it("Sole allo zenit: equinozio e solstizi a mezzogiorno UTC", () => {
    const [lon, lat] = subsolar(new Date(Date.UTC(2026, 2, 20, 12, 0)));
    expect(Math.abs(lat)).toBeLessThan(1); expect(Math.abs(lon)).toBeLessThan(3);
    expect(subsolar(new Date(Date.UTC(2026, 5, 21, 12, 0)))[1]).toBeCloseTo(23.4, 0);
    expect(subsolar(new Date(Date.UTC(2026, 11, 21, 12, 0)))[1]).toBeCloseTo(-23.4, 0);
    // alle 18 UTC il Sole è 90° più a ovest
    expect(subsolar(new Date(Date.UTC(2026, 2, 20, 18, 0)))[0]).toBeCloseTo(-90, -1);
  });
  it("cerchio sulla sfera: tutti i punti alla distanza giusta", () => {
    const r = capRing(10, 40, 30, 36), rot = rotator(10, 40);
    for (let i = 0; i < r.length; i += 2) expect(rot(r[i], r[i + 1])[2]).toBeCloseTo(Math.cos(Math.PI / 6), 6);
  });
  it("calotta della notte: tutta, niente o a metà, sempre dentro il disco", () => {
    const rot = rotator(0, 0);
    expect(clipCap([0, 0], 90, rot)!.length).toBeGreaterThan(100); // notte sul centro: tutto il disco
    expect(clipCap([180, 0], 80, rot)).toBeNull(); // notte dietro
    const half = clipCap([90, 0], 90, rot)!; // notte a destra: metà destra del disco
    let area = 0;
    for (let i = 0, j = half.length - 2; i < half.length; j = i, i += 2) area += half[j] * half[i + 1] - half[i] * half[j + 1];
    expect(Math.abs(area / 2)).toBeCloseTo(Math.PI / 2, 1);
    expect(half.filter((_, i) => i % 2 === 0).every((x) => x >= -1e-6)).toBe(true);
    for (let i = 0; i < half.length; i += 2) expect(Math.hypot(half[i], half[i + 1])).toBeLessThanOrEqual(1 + 1e-9);
  });
});

describe("terre a punti e luci delle città (1.18)", () => {
  const dots = decodeDots(LAND_DOTS, DOT_LAT0, DOT_STEP);
  const has = (lon: number, lat: number, tol = 1.5) => {
    for (let i = 0; i < dots.length; i += 2) if (Math.abs(dots[i] - lon) <= tol && Math.abs(dots[i + 1] - lat) <= 0.6) return true;
    return false;
  };
  it("i punti cadono sulla terra e non in mare", () => {
    expect(dots.length / 2).toBeGreaterThan(8000);
    expect(has(12.5, 42)).toBe(true); // Italia centrale
    expect(has(-60, -10)).toBe(true); // Amazzonia
    expect(has(-30, 30)).toBe(false); // Atlantico
    expect(has(-140, 0)).toBe(false); // Pacifico
  });
  it("la decodifica di una maschera nota", () => {
    // una sola riga (lat 0): 360 punti, accesi il primo e l'ultimo
    const bits = new Uint8Array(45); bits[0] = 1; bits[44] = 128;
    const d = decodeDots(btoa(String.fromCharCode(...bits)), 0, 1);
    expect(Array.from(d)).toEqual([-179.5, 0, 179.5, 0]);
  });
  it("città con coordinate valide, Roma compresa", () => {
    const c = CITIES.split(" ").map(Number);
    expect(c.length % 2).toBe(0);
    expect(c.length / 2).toBeGreaterThan(150);
    for (let i = 0; i < c.length; i += 2) { expect(Math.abs(c[i])).toBeLessThanOrEqual(180); expect(Math.abs(c[i + 1])).toBeLessThanOrEqual(90); }
    expect(c.some((_, i) => i % 2 === 0 && Math.abs(c[i] - 12.5) < 0.3 && Math.abs(c[i + 1] - 41.9) < 0.3)).toBe(true);
  });
});

describe("prospettiva: il globo come una palla vera (1.19)", () => {
  it("il centro resta al centro, l'orizzonte è il cerchio di raggio 1", () => {
    const D = 2.5, rot = perspective(10, 40, D);
    const c = rot(10, 40);
    expect(c[0]).toBeCloseTo(0, 9); expect(c[1]).toBeCloseTo(0, 9); expect(c[2]).toBeCloseTo(1, 9);
    // punto a distanza angolare acos(1/D) dal centro: sta sull'orizzonte
    const ang = Math.acos(1 / D) * 180 / Math.PI;
    const h = rot(10, 40 + ang);
    expect(Math.hypot(h[0], h[1])).toBeCloseTo(1, 6); expect(h[2]).toBeCloseTo(0, 6);
    // oltre l'orizzonte non si vede, anche se nella vista ortografica si vedrebbe
    expect(rot(10, 40 + ang + 3)[2]).toBeLessThan(0);
    expect(rotator(10, 40)(10, 40 + ang + 3)[2]).toBeGreaterThan(0);
  });
  it("il centro è ingrandito rispetto ai bordi come previsto", () => {
    const D = 2, rot = perspective(0, 0, D), p = rot(1, 0), o = rotator(0, 0)(1, 0);
    expect(p[0] / o[0]).toBeCloseTo(centerScale(D), 3);
  });
  it("avvicinandosi la macchina si avvicina alla Terra e il centro cresce come lo zoom", () => {
    expect(camDist(1)).toBeCloseTo(4.2, 9); expect(camDist(1)).toBeGreaterThan(camDist(2)); expect(camDist(6)).toBeGreaterThan(1);
    const cs = (z: number) => limbRadius(100, z) * centerScale(camDist(z));
    expect(cs(2) / cs(1)).toBeCloseTo(2, 9); expect(cs(6) / cs(1)).toBeCloseTo(6, 9);
  });
  it("calotta in prospettiva: la notte copre metà del disco quando il Sole è di lato", () => {
    const rot = perspective(0, 0, 3);
    const xy = clipCap([90, 0], 90, rot, 360)!;
    let a = 0; for (let i = 0; i < xy.length; i += 2) { const j = (i + 2) % xy.length; a += xy[i] * xy[j + 1] - xy[j] * xy[i + 1]; }
    expect(Math.abs(a / 2)).toBeCloseTo(Math.PI / 2, 1);
  });
});

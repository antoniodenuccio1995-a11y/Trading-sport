import { describe, expect, it } from "vitest";
import { CONTINENTS, COUNTRIES, VIEW_EUROPE, VIEW_WORLD } from "../src/data/geo/mappa";
import { countriesOnMap } from "../src/ui/sections/LeagueMap";
import type { League } from "../src/data/types";

const lg = (code: string, country: string, countryName: string): League => ({ code, name: code, country, countryName, tier: 1, sort: 0 });

/** Punti assoluti di un percorso "M x y l dx dy … z" come lo scrive tools/geo-gen. */
function points(d: string) {
  const out: [number, number][] = [];
  for (const ring of d.split("z").filter(Boolean)) {
    const m = ring.match(/^M(-?[\d.]+) (-?[\d.]+)l(.*)$/);
    expect(m, ring.slice(0, 40)).toBeTruthy();
    let x = +m![1], y = +m![2];
    out.push([x, y]);
    const nums = m![3].match(/-?(?:\d+\.?\d*|\.\d+)/g)!.map(Number);
    expect(nums.length % 2).toBe(0);
    for (let i = 0; i < nums.length; i += 2) { x += nums[i]; y += nums[i + 1]; out.push([x, y]); }
  }
  return out;
}
const inside = (p: [number, number], v: readonly number[]) => p[0] >= v[0] && p[0] <= v[0] + v[2] && p[1] >= v[1] && p[1] <= v[1] + v[3];

describe("mappa dei campionati", () => {
  it("sei continenti con forme valide dentro il mondo", () => {
    expect(CONTINENTS.map((c) => c.name)).toEqual(["Europa", "Asia", "Africa", "Nord America", "Sud America", "Oceania"]);
    for (const c of CONTINENTS) {
      const pts = points(c.d);
      expect(pts.length).toBeGreaterThan(50);
      const out = pts.filter((p) => !inside(p, [VIEW_WORLD[0] - 1, VIEW_WORLD[1] - 1, VIEW_WORLD[2] + 2, VIEW_WORLD[3] + 2]));
      expect(out.length).toBe(0);
      expect(inside([c.x, c.y], VIEW_WORLD)).toBe(true);
    }
  });
  it("i paesi dei campionati cadono nella vista Europa", () => {
    for (const code of ["ITA", "ENG", "ESP", "FRA", "GER", "NED", "POR", "DNK", "ROU", "CRO"]) {
      const pts = points(COUNTRIES[code].d);
      const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
      expect(inside([cx, cy], VIEW_EUROPE), code).toBe(true);
    }
    // controllo di posizione: Roma (12,5° E) è a est di Madrid (3,7° O) e a sud di Londra
    const mid = (code: string) => { const p = points(COUNTRIES[code].d); return [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length]; };
    expect(mid("ITA")[0]).toBeGreaterThan(mid("ESP")[0]);
    expect(mid("ITA")[1]).toBeGreaterThan(mid("ENG")[1]);
  });
  it("raggruppa i campionati per paese e salta quelli senza forma (Champions League)", () => {
    const list = countriesOnMap([lg("I1", "ITA", "Italia"), lg("I2", "ITA", "Italia"), lg("CL", "UEFA", "Europa"), lg("E0", "ENG", "Inghilterra")], COUNTRIES);
    expect(list.map((c) => [c.code, c.leagues.map((l) => l.code)])).toEqual([["ITA", ["I1", "I2"]], ["ENG", ["E0"]]]);
  });
});

// Genera le forme del globo dei campionati: app/src/data/geo/mappa.ts
//
// Fonte: Natural Earth 1:50m "admin 0 map units" (dominio pubblico, https://www.naturalearthdata.com),
// versione fissata qui sotto, così il risultato è sempre lo stesso.
//
// Cosa fa:
// 1. unisce i paesi per continente (Russia divisa agli Urali, 60° E: a ovest Europa, a est Asia; Antartide più grezza);
// 2. semplifica (Douglas-Peucker, in gradi), toglie le isole minuscole e scrive gli anelli come testo compatto
//    "M lon lat l dlon dlat … z" (gradi, latitudine positiva a nord, coordinate relative a 1 decimale = circa 11 km);
// 3. l'app li proietta da sola sul globo (proiezione ortografica, ui/sections/globe.ts);
// 4. a parte, la forma di ogni paese che ha (o può avere) un campionato, con i codici usati dall'app (ITA, ENG, GER…).
//
// Uso (dalla cartella tools/geo-gen):
//   npm install && node gen.mjs
// Il file scaricato resta in tools/geo-gen/cache/ (non va nel repository).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pc from "polygon-clipping";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, "../../app/src/data/geo/mappa.ts");
const NE_VERSION = "v5.1.2";
const SRC = `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${NE_VERSION}/geojson/ne_50m_admin_0_map_units.geojson`;

/** Codici dell'app (come nelle bandiere di badge.tsx) → unità Natural Earth (GU_A3, separate da spazi) e nome. */
const COUNTRIES = {
  ITA: ["ITA", "Italia"], ENG: ["ENG", "Inghilterra"], SCO: ["SCT", "Scozia"], ESP: ["ESP", "Spagna"], FRA: ["FXX", "Francia"],
  GER: ["DEU", "Germania"], NED: ["NLD", "Paesi Bassi"], POR: ["PRX", "Portogallo"], BEL: ["BFR BWR BCR", "Belgio"], DNK: ["DNK", "Danimarca"],
  NOR: ["NOR", "Norvegia"], AUT: ["AUT", "Austria"], CZE: ["CZE", "Repubblica Ceca"], SVK: ["SVK", "Slovacchia"], CRO: ["HRV", "Croazia"],
  ROU: ["ROU", "Romania"], GRE: ["GRC", "Grecia"], TUR: ["TUR", "Turchia"], UKR: ["UKR", "Ucraina"], AZE: ["AZE", "Azerbaigian"],
};

/** Continenti: nome italiano e punto (lon, lat) dove scrivere il nome. */
const CONTINENTS = {
  "Europe": ["Europa", 24, 55],
  "Asia": ["Asia", 95, 48],
  "Africa": ["Africa", 18, 6],
  "North America": ["Nord America", -100, 45],
  "South America": ["Sud America", -60, -15],
  "Oceania": ["Oceania", 134, -25],
  "Antarctica": ["Antartide", 0, -82],
};
const URALS = 60;


// ---------- Semplificazione ----------
function dp(pts, tol) {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1e-9;
    let best = -1, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / len;
      if (d > best) { best = d; idx = i; }
    }
    if (best > tol) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const area = (r) => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); return Math.abs(s / 2); };

/** Multipoligono (lon/lat) → percorso SVG compatto. */
function toPath(multi, tol, minArea) {
  let out = "";
  for (const poly of multi) {
    poly.forEach((ring, k) => {
      let pts = ring;
      if (area(pts) < (k === 0 ? minArea : minArea * 2)) return;
      // anello chiuso: lo divido nel punto più lontano dall'inizio e semplifico le due metà
      let far = 0, fd = -1;
      pts.forEach((p, i) => { const d = Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]); if (d > fd) { fd = d; far = i; } });
      pts = [...dp(pts.slice(0, far + 1), tol), ...dp(pts.slice(far), tol).slice(1)];
      if (pts.length < 4) return;
      // coordinate intere in decimi, poi relative
      const q = pts.slice(0, -1).map(([x, y]) => [Math.round(x * 10), Math.round(y * 10)]);
      const dedup = q.filter((p, i) => i === 0 || p[0] !== q[i - 1][0] || p[1] !== q[i - 1][1]);
      if (dedup.length < 3) return;
      const n = (v) => { const s = (v / 10).toString(); return s.replace(/^(-?)0\./, "$1."); };
      let d = `M${n(dedup[0][0])} ${n(dedup[0][1])}l`;
      let prev = dedup[0];
      const parts = [];
      for (const p of dedup.slice(1)) { parts.push(`${n(p[0] - prev[0])} ${n(p[1] - prev[1])}`); prev = p; }
      d += parts.join(" ").replace(/ -/g, "-") + "z";
      out += d;
    });
  }
  return out;
}

const asMulti = (g) => (g.type === "Polygon" ? [g.coordinates] : g.coordinates);
const box = (w, e) => [[[[w, -90], [e, -90], [e, 90], [w, 90], [w, -90]]]];

async function main() {
  const cache = path.join(HERE, "cache", `ne_50m_admin_0_map_units-${NE_VERSION}.geojson`);
  if (!fs.existsSync(cache)) {
    fs.mkdirSync(path.dirname(cache), { recursive: true });
    const r = await fetch(SRC);
    if (!r.ok) throw new Error(`Download non riuscito: ${r.status}`);
    fs.writeFileSync(cache, Buffer.from(await r.arrayBuffer()));
  }
  const geo = JSON.parse(fs.readFileSync(cache, "utf8"));

  // 1. continenti
  const parts = Object.fromEntries(Object.keys(CONTINENTS).map((k) => [k, []]));
  for (const f of geo.features) {
    const c = f.properties.CONTINENT, g = asMulti(f.geometry);
    if (f.properties.ADM0_A3 === "RUS") {
      parts.Europe.push(pc.intersection(g, box(-180, URALS)));
      parts.Asia.push(pc.intersection(g, box(URALS, 180)));
    } else if (parts[c]) parts[c].push(g);
  }
  const continents = [];
  for (const [k, [name, lon, lat]] of Object.entries(CONTINENTS)) {
    const merged = pc.union(...parts[k]);
    continents.push({ key: k, name, d: toPath(merged, k === "Europe" ? 0.08 : k === "Antarctica" ? 0.5 : 0.2, k === "Europe" ? 0.03 : k === "Antarctica" ? 2 : 0.3), lon, lat });
  }

  // 2. paesi con campionato
  const countries = {};
  for (const [code, [gu, name]] of Object.entries(COUNTRIES)) {
    const fs_ = gu.split(" ").map((u) => geo.features.find((x) => x.properties.GU_A3 === u));
    if (fs_.some((f) => !f)) throw new Error(`Paese non trovato: ${gu}`);
    // solo la parte europea / vicina (niente territori d'oltremare)
    const g = pc.intersection(pc.union(...fs_.map((f) => asMulti(f.geometry))), [[[[-32, 25], [60, 25], [60, 82], [-32, 82], [-32, 25]]]]);
    // punto verso cui girare il globo: baricentro del pezzo più grande
    const big = g.map((poly) => poly[0]).sort((a, b) => area(b) - area(a))[0];
    let cx = 0, cy = 0, a = 0;
    for (let i = 0, j = big.length - 1; i < big.length; j = i++) {
      const f = big[j][0] * big[i][1] - big[i][0] * big[j][1];
      a += f; cx += (big[j][0] + big[i][0]) * f; cy += (big[j][1] + big[i][1]) * f;
    }
    countries[code] = { name, d: toPath(g, 0.05, 0.01), lon: +(cx / (3 * a)).toFixed(1), lat: +(cy / (3 * a)).toFixed(1) };
  }

  const ts = `// File generato da tools/geo-gen/gen.mjs: non modificare a mano (rilancia lo script).
// Forme da Natural Earth ${NE_VERSION} (1:50m, dominio pubblico). Anelli "M lon lat l dlon dlat … z" in gradi.

/** lon, lat: dove scrivere il nome del continente. */
export interface ContinentShape { key: string; name: string; d: string; lon: number; lat: number }
/** lon, lat: centro del paese (verso cui gira il globo quando lo scegli). */
export interface CountryShape { name: string; d: string; lon: number; lat: number }

export const CONTINENTS: ContinentShape[] = ${JSON.stringify(continents, null, 1)};

/** Paesi con codice dell'app (ITA, ENG, GER…). */
export const COUNTRIES: Record<string, CountryShape> = ${JSON.stringify(countries, null, 1)};
`;
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, ts);
  const size = (s) => `${(Buffer.byteLength(s) / 1024).toFixed(1)} KB`;
  console.log(`Scritto ${path.relative(process.cwd(), OUT)}: ${size(ts)}`);
  for (const c of continents) console.log(`  ${c.name}: ${size(c.d)}`);
  console.log(`  paesi: ${size(JSON.stringify(countries))}`);
}
main().catch((e) => { console.error(e); process.exit(1); });

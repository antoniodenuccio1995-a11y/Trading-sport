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
// 4. dettagli per il realismo: confini di tutti i paesi, laghi, fiumi principali, Groenlandia come ghiaccio;
// 5. terre a punti (griglia quasi equidistante, 1°) e luci delle città principali;
// 6. a parte, la forma di ogni paese che ha (o può avere) un campionato, con i codici usati dall'app (ITA, ENG, GER…).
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
const BASE = `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${NE_VERSION}/geojson`;

/** Scarica (una volta, poi dalla cartella cache/) un file Natural Earth. */
async function load(name) {
  const cache = path.join(HERE, "cache", `${name}-${NE_VERSION}.geojson`);
  if (!fs.existsSync(cache)) {
    fs.mkdirSync(path.dirname(cache), { recursive: true });
    const r = await fetch(`${BASE}/${name}.geojson`);
    if (!r.ok) throw new Error(`Download non riuscito (${name}): ${r.status}`);
    fs.writeFileSync(cache, Buffer.from(await r.arrayBuffer()));
  }
  return JSON.parse(fs.readFileSync(cache, "utf8"));
}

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
const DOT_LAT0 = -84, DOT_STEP = 1;
/** Quanti punti nella riga a quella latitudine (lo stesso conto lo fa l'app). */
const dotsInRow = (lat) => Math.max(1, Math.round(360 * Math.cos((lat * Math.PI) / 180)));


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

/** Linea aperta (lon/lat) → "M lon lat l dlon dlat …z" (la z separa le linee, non chiude). */
function toLine(pts, tol) {
  pts = dp(pts, tol);
  const q = pts.map(([x, y]) => [Math.round(x * 10), Math.round(y * 10)]).filter((p, i, a) => i === 0 || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
  if (q.length < 2) return "";
  const n = (v) => (v / 10).toString().replace(/^(-?)0\./, "$1.");
  const parts = [];
  for (let i = 1; i < q.length; i++) parts.push(`${n(q[i][0] - q[i - 1][0])} ${n(q[i][1] - q[i - 1][1])}`);
  return `M${n(q[0][0])} ${n(q[0][1])}l` + parts.join(" ").replace(/ -/g, "-") + "z";
}

const asMulti = (g) => (g.type === "Polygon" ? [g.coordinates] : g.coordinates);
const box = (w, e) => [[[[w, -90], [e, -90], [e, 90], [w, 90], [w, -90]]]];

async function main() {
  const geo = await load("ne_50m_admin_0_map_units");

  // 1. continenti
  const parts = Object.fromEntries(Object.keys(CONTINENTS).map((k) => [k, []]));
  const ice = [];
  for (const f of geo.features) {
    const c = f.properties.CONTINENT, g = asMulti(f.geometry);
    if (f.properties.ADM0_A3 === "GRL") ice.push(g); // la Groenlandia si disegna come ghiaccio
    else if (f.properties.ADM0_A3 === "RUS") {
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
    // continente per i filtri: quello di Natural Earth, ma Turchia e Azerbaigian in Europa (giocano in UEFA)
    const cont = ["TUR", "AZE"].includes(code) ? "Europe" : fs_[0].properties.CONTINENT;
    countries[code] = { name, cont, d: toPath(g, 0.05, 0.01), lon: +(cx / (3 * a)).toFixed(1), lat: +(cy / (3 * a)).toFixed(1) };
  }

  // 3. dettagli: confini di tutti i paesi, laghi, fiumi principali, ghiacci della Groenlandia
  const lines = (fc, tol, keep = () => true) => fc.features.filter(keep).flatMap((f) => (f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.coordinates))
    .map((l) => toLine(l, tol)).filter(Boolean).join("");
  const borders = lines(await load("ne_50m_admin_0_boundary_lines_land"), 0.08);
  const rivers = lines(await load("ne_50m_rivers_lake_centerlines"), 0.12, (f) => f.properties.scalerank <= 4 && f.properties.featurecla !== "Lake Centerline");
  const lakesFc = await load("ne_110m_lakes");
  const lakes = toPath(lakesFc.features.flatMap((f) => asMulti(f.geometry)), 0.08, 0.05);
  const iceD = toPath(pc.union(...ice), 0.2, 0.3);

  // 4. terre "a punti" (stile Punti): una griglia di punti quasi equidistanti (1° in latitudine, in longitudine
  //    360·cos(lat) punti per riga); per ogni punto 1 se è terra. Bit di tutte le righe in fila, in base64.
  const polys = geo.features.flatMap((f) => asMulti(f.geometry)).map((poly) => {
    let w = 180, e = -180, s0 = 90, n0 = -90;
    for (const [x, y] of poly[0]) { w = Math.min(w, x); e = Math.max(e, x); s0 = Math.min(s0, y); n0 = Math.max(n0, y); }
    return { poly, w, e, s: s0, n: n0 };
  });
  const inRing = (x, y, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
  const isLand = (x, y) => polys.some((p) => x >= p.w && x <= p.e && y >= p.s && y <= p.n && inRing(x, y, p.poly[0]) && !p.poly.slice(1).some((h) => inRing(x, y, h)));
  const bits = [];
  let nDots = 0;
  for (let lat = DOT_LAT0; lat <= -DOT_LAT0; lat += DOT_STEP) {
    const n = dotsInRow(lat);
    for (let i = 0; i < n; i++) { const on = isLand(-180 + ((i + 0.5) * 360) / n, lat); bits.push(on ? 1 : 0); if (on) nDots++; }
  }
  const bytes = new Uint8Array(Math.ceil(bits.length / 8));
  bits.forEach((b, i) => { if (b) bytes[i >> 3] |= 1 << (i & 7); });
  const dots = Buffer.from(bytes).toString("base64");

  // 5. luci delle città (stile Contorni): città principali di Natural Earth, coppie lon lat a 1 decimale
  const pp = await load("ne_50m_populated_places_simple");
  const cities = pp.features.filter((f) => f.properties.scalerank <= 2) // solo le città più grandi: meno puntini (1.19)
    .map((f) => `${f.geometry.coordinates[0].toFixed(1)} ${f.geometry.coordinates[1].toFixed(1)}`.replace(/\.0\b/g, "")).join(" ");

  const ts = `// File generato da tools/geo-gen/gen.mjs: non modificare a mano (rilancia lo script).
// Forme da Natural Earth ${NE_VERSION} (1:50m, dominio pubblico). Anelli "M lon lat l dlon dlat … z" in gradi.

/** lon, lat: dove scrivere il nome del continente. */
export interface ContinentShape { key: string; name: string; d: string; lon: number; lat: number }
/** lon, lat: centro del paese (verso cui gira il globo quando lo scegli). */
export interface CountryShape { name: string; cont: string; d: string; lon: number; lat: number }

export const CONTINENTS: ContinentShape[] = ${JSON.stringify(continents, null, 1)};

/** Paesi con codice dell'app (ITA, ENG, GER…). */
export const COUNTRIES: Record<string, CountryShape> = ${JSON.stringify(countries, null, 1)};

/** Dettagli del globo. Linee aperte (confini, fiumi) con lo stesso formato, senza chiusura. */
export const BORDERS = ${JSON.stringify(borders)};
export const RIVERS = ${JSON.stringify(rivers)};
export const LAKES = ${JSON.stringify(lakes)};
/** Ghiacci (Groenlandia; l'Antartide è tra i continenti). */
export const ICE = ${JSON.stringify(iceD)};

/** Terre a punti: righe da ${DOT_LAT0}° a ${-DOT_LAT0}° ogni ${DOT_STEP}°, round(360·cos(lat)) punti per riga; bit 1 = terra (base64). ${nDots} punti. */
export const DOT_LAT0 = ${DOT_LAT0};
export const DOT_STEP = ${DOT_STEP};
export const LAND_DOTS = ${JSON.stringify(dots)};

/** Città principali: "lon lat lon lat …". */
export const CITIES = ${JSON.stringify(cities)};
`;
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, ts);
  const size = (s) => `${(Buffer.byteLength(s) / 1024).toFixed(1)} KB`;
  console.log(`Scritto ${path.relative(process.cwd(), OUT)}: ${size(ts)}`);
  for (const c of continents) console.log(`  ${c.name}: ${size(c.d)}`);
  console.log(`  paesi: ${size(JSON.stringify(countries))}`);
  console.log(`  punti: ${nDots} (${size(dots)}), città: ${size(cities)}`);
  console.log(`  confini: ${size(borders)}, fiumi: ${size(rivers)}, laghi: ${size(lakes)}, ghiacci: ${size(iceD)}`);
}
main().catch((e) => { console.error(e); process.exit(1); });

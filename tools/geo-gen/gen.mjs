// Genera le forme della mappa dei campionati: app/src/data/geo/mappa.ts
//
// Fonte: Natural Earth 1:50m "admin 0 map units" (dominio pubblico, https://www.naturalearthdata.com),
// versione fissata qui sotto, così il risultato è sempre lo stesso.
//
// Cosa fa:
// 1. unisce i paesi per continente (Russia divisa agli Urali, 60° E: a ovest Europa, a est Asia);
// 2. proietta con Equal Earth (aree giuste, forme naturali) su una larghezza di 1000 unità;
// 3. semplifica (Douglas-Peucker), toglie le isole minuscole e scrive percorsi SVG con coordinate relative a 1 decimale;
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
};
const SOUTH_LIMIT = -58; // niente Antartide
const URALS = 60;

// ---------- Proiezione Equal Earth ----------
const A1 = 1.340264, A2 = -0.081106, A3 = 0.000893, A4 = 0.003796, M = Math.sqrt(3) / 2;
const XMAX = (2 * Math.sqrt(3) * Math.PI) / (3 * A1);
const K = 500 / XMAX;
function project([lon, lat]) {
  const l = (lon * Math.PI) / 180, p = (Math.max(lat, SOUTH_LIMIT) * Math.PI) / 180;
  const t = Math.asin(M * Math.sin(p)), t2 = t * t, t6 = t2 * t2 * t2;
  const x = (2 * Math.sqrt(3) * l * Math.cos(t)) / (3 * (A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2)));
  const y = t * (A1 + A2 * t2 + t6 * (A3 + A4 * t2));
  return [x * K, -y * K];
}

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
      let pts = ring.map(project);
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
    const [x, y] = project([lon, lat]);
    continents.push({ key: k, name, d: toPath(merged, k === "Europe" ? 0.25 : 0.45, k === "Europe" ? 0.4 : 1.5), x: +x.toFixed(1), y: +y.toFixed(1) });
  }

  // 2. paesi con campionato
  const countries = {};
  for (const [code, [gu, name]] of Object.entries(COUNTRIES)) {
    const fs_ = gu.split(" ").map((u) => geo.features.find((x) => x.properties.GU_A3 === u));
    if (fs_.some((f) => !f)) throw new Error(`Paese non trovato: ${gu}`);
    // solo la parte europea / vicina (niente territori d'oltremare)
    const g = pc.intersection(pc.union(...fs_.map((f) => asMulti(f.geometry))), [[[[-32, 25], [60, 25], [60, 82], [-32, 82], [-32, 25]]]]);
    countries[code] = { name, d: toPath(g, 0.18, 0.15) };
  }

  // 3. viste (riquadri in unità proiettate)
  const bb = (w, s, e, n) => {
    const ps = [];
    for (let lon = w; lon <= e; lon += 1) for (const lat of [s, n]) ps.push(project([lon, lat]));
    for (let lat = s; lat <= n; lat += 1) for (const lon of [w, e]) ps.push(project([lon, lat]));
    const xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys);
    return [+x0.toFixed(1), +y0.toFixed(1), +(Math.max(...xs) - x0).toFixed(1), +(Math.max(...ys) - y0).toFixed(1)];
  };
  const world = bb(-180, SOUTH_LIMIT, 180, 84);
  const europe = bb(-11, 34, 46, 71.5);

  const ts = `// File generato da tools/geo-gen/gen.mjs: non modificare a mano (rilancia lo script).
// Forme da Natural Earth ${NE_VERSION} (1:50m, dominio pubblico), proiezione Equal Earth, larghezza del mondo 1000.

export interface ContinentShape { key: string; name: string; d: string; x: number; y: number }
export interface CountryShape { name: string; d: string }

/** Riquadri [x, y, larghezza, altezza] per il viewBox. */
export const VIEW_WORLD = ${JSON.stringify(world)} as const;
export const VIEW_EUROPE = ${JSON.stringify(europe)} as const;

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

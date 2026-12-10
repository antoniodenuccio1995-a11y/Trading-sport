// Il globo dei campionati: conti puri (lettura delle forme, proiezione ortografica, taglio sul bordo del globo)
// e disegno su canvas. Nessuna libreria: le forme arrivano da data/geo/mappa.ts (gradi).

/** Un anello: coppie lon, lat in gradi. */
export type Ring = Float64Array;

/** Legge "M lon lat l dlon dlat … z" (anche più anelli di fila) in anelli di coordinate assolute. */
export function parseRings(d: string): Ring[] {
  const out: Ring[] = [];
  for (const part of d.split("z")) {
    if (!part) continue;
    const nums = part.slice(1).replace("l", " ").match(/-?(?:\d+\.?\d*|\.\d+)/g);
    if (!nums || nums.length < 6) continue;
    const r = new Float64Array(nums.length);
    let x = 0, y = 0;
    for (let i = 0; i < nums.length; i += 2) {
      x = i === 0 ? +nums[0] : x + +nums[i];
      y = i === 0 ? +nums[1] : y + +nums[i + 1];
      r[i] = x; r[i + 1] = y;
    }
    out.push(r);
  }
  return out;
}

const RAD = Math.PI / 180;

/** Centro del globo (lon0, lat0 in gradi): restituisce la funzione che porta (lon, lat) in [x, y, z]
 *  sulla sfera unitaria vista di fronte; z ≥ 0 è la faccia visibile, x verso destra, y verso l'alto. */
export function rotator(lon0: number, lat0: number) {
  const sl = Math.sin(lat0 * RAD), cl = Math.cos(lat0 * RAD);
  return (lon: number, lat: number): [number, number, number] => {
    const p = lat * RAD, dl = (lon - lon0) * RAD, cp = Math.cos(p), sp = Math.sin(p), cd = Math.cos(dl);
    return [cp * Math.sin(dl), cl * sp - sl * cp * cd, sl * sp + cl * cp * cd];
  };
}

/** Punto dello schermo → (lon, lat), o null se fuori dal globo. Inverso di rotator. */
export function unproject(x: number, y: number, lon0: number, lat0: number): [number, number] | null {
  const r2 = x * x + y * y;
  if (r2 > 1) return null;
  const z = Math.sqrt(1 - r2), sl = Math.sin(lat0 * RAD), cl = Math.cos(lat0 * RAD);
  const sp = y * cl + z * sl;
  const lat = Math.asin(Math.max(-1, Math.min(1, sp))) / RAD;
  const lon = lon0 + Math.atan2(x, z * cl - y * sl) / RAD;
  return [((lon + 540) % 360) - 180, lat];
}

/** Proietta un anello sul disco unitario tagliandolo sul bordo: le parti dietro il globo diventano archi del bordo.
 *  Restituisce coppie x, y (y verso l'alto) oppure null se l'anello è tutto dietro. */
export function clipRing(ring: Ring, rot: ReturnType<typeof rotator>): number[] | null {
  const n = ring.length / 2;
  const pts: [number, number, number][] = [];
  let anyFront = false;
  for (let i = 0; i < n; i++) { const p = rot(ring[2 * i], ring[2 * i + 1]); pts.push(p); if (p[2] >= 0) anyFront = true; }
  if (!anyFront) return null;
  // parto da un punto visibile, così ogni uscita è seguita da un rientro
  const start = pts.findIndex((p) => p[2] >= 0);
  const out: number[] = [];
  let exitAng: number | null = null;
  const edge = (a: [number, number, number], b: [number, number, number]) => {
    const t = a[2] / (a[2] - b[2]);
    const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
    return Math.atan2(y, x);
  };
  const arc = (a0: number, a1: number) => {
    let d = a1 - a0;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    const steps = Math.max(1, Math.ceil(Math.abs(d) / 0.12));
    for (let k = 0; k <= steps; k++) { const a = a0 + (d * k) / steps; out.push(Math.cos(a), Math.sin(a)); }
  };
  for (let k = 0; k <= n; k++) {
    const i = (start + k) % n, prev = pts[(start + k - 1 + n) % n], cur = pts[i];
    if (k > 0 && (prev[2] >= 0) !== (cur[2] >= 0)) {
      const a = edge(prev, cur);
      if (cur[2] < 0) exitAng = a;
      else if (exitAng !== null) { arc(exitAng, a); exitAng = null; }
    }
    if (cur[2] >= 0 && k < n) out.push(cur[0], cur[1]);
  }
  return out.length >= 6 ? out : null;
}

/** Strada più corta da un angolo all'altro (gradi), per le animazioni. */
export const shortest = (from: number, to: number) => { let d = (to - from) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return d; };

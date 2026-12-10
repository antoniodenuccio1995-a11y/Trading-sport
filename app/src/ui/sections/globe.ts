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

export type Rot = ((lon: number, lat: number) => [number, number, number]) & { raw?: ReturnType<typeof rotator>; h?: number };

/** Vista in prospettiva, come da una macchina fotografica a distanza D (in raggi terrestri) dal centro della Terra.
 *  Stesso formato di rotator, ma normalizzato perché il bordo visibile sia ancora il cerchio di raggio 1:
 *  x, y sullo schermo (il centro è ingrandito rispetto ai bordi, come una palla vera) e z ≥ 0 per i punti visibili
 *  (z = 0 sull'orizzonte, che da vicino è più piccolo di mezzo globo). Con D molto grande torna la vista ortografica. */
export function perspective(lon0: number, lat0: number, D: number): Rot {
  const raw = rotator(lon0, lat0);
  const h = 1 / D, k = Math.sqrt(D * D - 1);
  const f = ((lon: number, lat: number) => {
    const p = raw(lon, lat), s = k / (D - p[2]);
    return [p[0] * s, p[1] * s, (p[2] - h) / (1 - h)] as [number, number, number];
  }) as Rot;
  f.raw = raw; f.h = h;
  return f;
}

/** Ingrandimento al centro della vista in prospettiva rispetto al bordo (che resta a raggio 1). */
export const centerScale = (D: number) => Math.sqrt((D + 1) / (D - 1));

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
export function clipRing(ring: Ring, rot: Rot): number[] | null {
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

/** Cerchio sulla sfera: i punti a `radius` gradi da (lon, lat). */
export function capRing(lon: number, lat: number, radius: number, n = 120): Ring {
  const r = new Float64Array(2 * n);
  const p = lat * RAD, l = lon * RAD, d = radius * RAD;
  for (let i = 0; i < n; i++) {
    const b = (2 * Math.PI * i) / n;
    const lat2 = Math.asin(Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(b));
    const lon2 = l + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p), Math.cos(d) - Math.sin(p) * Math.sin(lat2));
    r[2 * i] = ((lon2 / RAD + 540) % 360) - 180; r[2 * i + 1] = lat2 / RAD;
  }
  return r;
}

/** Calotta (tutti i punti entro `radius` gradi da center) proiettata sul disco: coppie x, y, oppure null se non si vede.
 *  Il bordo nascosto si chiude lungo il bordo del globo, dalla parte che sta dentro la calotta. */
export function clipCap(center: [number, number], radius: number, rot: Rot, n = 120): number[] | null {
  const ring = capRing(center[0], center[1], radius, n);
  const pts: [number, number, number][] = [];
  for (let i = 0; i < n; i++) pts.push(rot(ring[2 * i], ring[2 * i + 1]));
  const c3 = (rot.raw ?? rot)(center[0], center[1]), cosR = Math.cos(radius * RAD);
  // l'orizzonte in 3D è il cerchio z = hz (0 nella vista ortografica, 1/D in prospettiva) di raggio rho
  const hz = rot.h ?? 0, rho = Math.sqrt(1 - hz * hz);
  const vis = pts.map((p) => p[2] >= 0);
  if (vis.every(Boolean)) return pts.flatMap((p) => [p[0], p[1]]);
  if (!vis.some(Boolean)) {
    // bordo tutto dietro: la calotta copre tutta la faccia visibile se ne contiene il centro (0, 0, 1)
    if (c3[2] < cosR) return null;
    const out: number[] = []; for (let i = 0; i <= 64; i++) { const a = (2 * Math.PI * i) / 64; out.push(Math.cos(a), Math.sin(a)); }
    return out;
  }
  // inizio: primo punto visibile dopo uno nascosto
  let s = 0; while (!(vis[s] && !vis[(s - 1 + n) % n])) s++;
  const run: number[] = [];
  let k = 0;
  for (; k < n && vis[(s + k) % n]; k++) { const p = pts[(s + k) % n]; run.push(p[0], p[1]); }
  const edgeAng = (a: [number, number, number], b: [number, number, number]) => {
    const t = a[2] / (a[2] - b[2]);
    return Math.atan2(a[1] + (b[1] - a[1]) * t, a[0] + (b[0] - a[0]) * t);
  };
  const aIn = edgeAng(pts[(s - 1 + n) % n], pts[s]); // dove il bordo rientra
  const last = (s + k - 1) % n, aOut = edgeAng(pts[last], pts[(last + 1) % n]); // dove esce
  // arco del bordo da aOut a aIn: scelgo il verso il cui punto di mezzo sta nella calotta
  let d = aIn - aOut; while (d < 0) d += 2 * Math.PI; // verso antiorario
  const mid = aOut + d / 2;
  if ((Math.cos(mid) * c3[0] + Math.sin(mid) * c3[1]) * rho + hz * c3[2] < cosR) d -= 2 * Math.PI; // allora orario
  const out = [Math.cos(aIn), Math.sin(aIn), ...run];
  const steps = Math.max(2, Math.ceil(Math.abs(d) / 0.08));
  for (let i = 0; i <= steps; i++) { const a = aOut + (d * i) / steps; out.push(Math.cos(a), Math.sin(a)); }
  return out;
}

/** Punto della Terra con il Sole allo zenit (lon, lat in gradi) in un dato istante. */
export function subsolar(t: Date): [number, number] {
  const start = Date.UTC(t.getUTCFullYear(), 0, 1);
  const n = (t.getTime() - start) / 86400000; // giorni dall'inizio dell'anno (con la frazione)
  const g = (2 * Math.PI / 365) * n;
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g)); // minuti
  const utcMin = t.getUTCHours() * 60 + t.getUTCMinutes() + t.getUTCSeconds() / 60;
  const lon = -(utcMin + eqt - 720) / 4;
  return [((lon + 540) % 360) - 180, decl / RAD];
}

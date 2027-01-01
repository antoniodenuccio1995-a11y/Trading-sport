// Momentum (1.42): chi sta spingendo, dai tiri e dagli angoli salvati ogni 5 minuti. È un grafico: non entra nella stima.
import { modelMinute, type LiveRow, type LiveStats } from "../data/live";

type Pair = [number | null, number | null];
/** Una riga salvata dal server: totali dall'inizio della partita, presi all'inizio della fascia (45 e 90: a fine tempo). */
export interface LogRow { p: number; m5: number; sh: Pair; sot: Pair; co: Pair }
export interface Push { sh: number; sot: number; co: number }
export interface Bin { from: number; to: number; h: Push; a: Push }

/** Tiro 1, tiro in porta 2, angolo 1: i tiri in porta sono già dentro i tiri. */
export const pushOf = (x: Push) => x.sh + x.sot + x.co;
/** Altezza della barra: se manca una riga la fascia è più lunga e si conta la media ogni 5 minuti. */
export const pushRate = (b: Bin, x: Push) => (pushOf(x) * 5) / Math.max(5, b.to - b.from);

const ZERO: Push = { sh: 0, sot: 0, co: 0 };
// un totale che manca o che torna indietro (correzione della fonte) non è un tiro in meno
const next = (v: { sh: number | null; sot: number | null; co: number | null }, was: Push): Push =>
  ({ sh: Math.max(was.sh, v.sh ?? 0), sot: Math.max(was.sot, v.sot ?? 0), co: Math.max(was.co, v.co ?? 0) });
const minus = (x: Push, y: Push): Push => ({ sh: x.sh - y.sh, sot: x.sot - y.sot, co: x.co - y.co });
const side = (r: LogRow, i: 0 | 1) => ({ sh: r.sh[i], sot: r.sot[i], co: r.co[i] });
const known = (h: Pick<LiveStats, "sh">, a: Pick<LiveStats, "sh">) => h.sh !== null || a.sh !== null;

/** Fascia in corso: la riga salvata che serve per disegnarla. Nel recupero è l'ultima del tempo, non la nuova. */
export function currentRow(live: LiveRow): { p: number; m5: number } {
  const t = modelMinute(live), second = live.period >= 2;
  return { p: second ? 2 : 1, m5: !second && t >= 45 ? 40 : t >= 90 ? 85 : Math.floor(t / 5) * 5 };
}
/** C'è già la riga da cui parte la fascia in corso? A inizio ripresa vale quella di fine primo tempo. */
export function hasCurrent(log: LogRow[], live: LiveRow): boolean {
  const c = currentRow(live);
  return c.m5 === 0 || log.some((r) => r.m5 === c.m5 && (r.p === c.p || c.m5 === 45));
}

/** Le fasce dall'inizio a adesso, ognuna con quello che è successo lì dentro. */
export function momentum(log: LogRow[], live: LiveRow): Bin[] {
  const end45 = log.some((r) => r.p === 1 && r.m5 === 45 && known(side(r, 0), side(r, 1)));
  const rows = log
    .filter((r) => r.m5 > 0 && known(side(r, 0), side(r, 1)) && !(r.p === 2 && r.m5 === 45 && end45))
    .sort((x, y) => x.p - y.p || x.m5 - y.m5);
  const pts = [{ t: 0, h: ZERO, a: ZERO }];
  for (const r of rows) { const l = pts[pts.length - 1]; if (r.m5 > l.t) pts.push({ t: r.m5, h: next(side(r, 0), l.h), a: next(side(r, 1), l.a) }); }
  // adesso: i supplementari restano fuori (i totali della fonte continuano a salire)
  if (live.st !== "pre" && live.period <= 2 && known(live.sh, live.sa)) {
    const t = modelMinute(live), l = pts[pts.length - 1], now = { t, h: next(live.sh, l.h), a: next(live.sa, l.a) };
    if (t > l.t) pts.push(now);
    else if (t === l.t && t > 0 && (live.period === 1 || t === 90)) pts[pts.length - 1] = now; // recupero: vale l'ultimo dato
  }
  return pts.slice(1).map((x, i) => ({ from: pts[i].t, to: x.t, h: minus(x.h, pts[i].h), a: minus(x.a, pts[i].a) }));
}

/** Le ultime due fasce insieme: cosa sta succedendo adesso. */
export function lately(bins: Bin[]): Bin | null {
  const b = bins.slice(-2);
  if (!b.length) return null;
  const sum = (k: "h" | "a"): Push => b.reduce((s, x) => ({ sh: s.sh + x[k].sh, sot: s.sot + x[k].sot, co: s.co + x[k].co }), ZERO);
  return { from: b[0].from, to: b[b.length - 1].to, h: sum("h"), a: sum("a") };
}

/** "4 tiri, 2 in porta, 1 angolo" */
export function pushText(x: Push): string {
  const p = [x.sh && `${x.sh} ${x.sh === 1 ? "tiro" : "tiri"}`, x.sot && `${x.sot} in porta`, x.co && `${x.co} ${x.co === 1 ? "angolo" : "angoli"}`].filter(Boolean);
  return p.length ? p.join(", ") : "nessun tiro";
}

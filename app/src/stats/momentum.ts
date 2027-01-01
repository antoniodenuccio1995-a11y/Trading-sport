// Momentum (1.42, al minuto dalla 1.43): chi sta spingendo, dai totali salvati dal server. È un grafico: non entra nella stima.
import { clockParts, type LiveRow, type LiveStats } from "../data/live";

type Pair = [number | null, number | null];
/** Una riga salvata dal server: totali dall'inizio della partita. `m5` è il minuto (fino alla 1.42 uno ogni 5); il recupero va oltre: 47 nel 1° tempo è il 45'+2'. (2, 45) = intervallo. */
export interface LogRow { p: number; m5: number; sh: Pair; sot: Pair; co: Pair }
export interface Push { sh: number; sot: number; co: number }
/** Quello che è successo dopo il minuto `from` e fino a `to`, nello stesso tempo: di solito un minuto solo. */
export interface Bin { p: 1 | 2; from: number; to: number; h: Push; a: Push }
/** Un minuto del grafico: altezza delle due barre e fascia da cui viene. */
export interface Min { p: 1 | 2; m: number; h: number; a: number; bin: Bin }

/** Tiro 1, tiro in porta 2, angolo 1: i tiri in porta sono già dentro i tiri. */
export const pushOf = (x: Push) => x.sh + x.sot + x.co;
/** Quanto pesa ancora quello che è successo 0, 1, 2, 3 minuti fa: una spinta non finisce allo scadere del minuto. */
export const FADE = [1, 0.75, 0.5, 0.25];

const ZERO: Push = { sh: 0, sot: 0, co: 0 };
type Side = Record<keyof Push, number | null>;
const each = (f: (k: keyof Push) => number): Push => ({ sh: f("sh"), sot: f("sot"), co: f("co") });
// un totale che manca o che torna indietro (correzione della fonte) non è un tiro in meno
const next = (v: Side, was: Push) => each((k) => Math.max(was[k], v[k] ?? 0));
const plus = (x: Push, y: Push) => each((k) => x[k] + y[k]);
const side = (r: LogRow, i: 0 | 1): Side => ({ sh: r.sh[i], sot: r.sot[i], co: r.co[i] });
const known = (h: Side | LiveStats, a: Side | LiveStats) => h.sh !== null || a.sh !== null;

/** Tempo e minuto di adesso, con il recupero sommato ("45'+2'" → 1° tempo, 47); null se non si sta giocando un minuto dei 90. */
export function playMinute(r: Pick<LiveRow, "st" | "ht" | "period" | "clock">): { p: 1 | 2; m: number } | null {
  if (r.st === "pre" || r.period > 2) return null; // supplementari: i totali continuano a salire, restano fuori
  if (r.ht) return { p: 2, m: 45 };
  const c = clockParts(r.clock), p = r.period === 2 ? 2 : 1;
  if (!c) return r.st === "post" ? { p: 2, m: 90 } : null;
  return { p, m: (p === 1 ? Math.min(45, c.base) : Math.min(90, Math.max(45, c.base))) + c.plus };
}

/** Le fasce dall'inizio a adesso, ognuna con quello che è successo lì dentro. Se manca una riga la fascia è più lunga. */
export function momentum(log: LogRow[], live: LiveRow): Bin[] {
  const now = playMinute(live);
  const rows = log.map((r) => ({ p: r.p === 2 ? 2 as const : 1 as const, m: r.m5, h: side(r, 0), a: side(r, 1) }));
  if (now) rows.push({ ...now, h: live.sh, a: live.sa });
  const bins: Bin[] = [];
  let last = { p: 1 as 1 | 2, m: 0, h: ZERO, a: ZERO };
  for (const r of rows.filter((x) => known(x.h, x.a)).sort((x, y) => x.p - y.p || x.m - y.m)) {
    const h = next(r.h, last.h), a = next(r.a, last.a), dh = each((k) => h[k] - last.h[k]), da = each((k) => a[k] - last.a[k]);
    const from = r.p === last.p ? last.m : 45, prev = bins[bins.length - 1];
    if (r.m > from) bins.push({ p: r.p, from, to: r.m, h: dh, a: da });
    else if (prev) { prev.h = plus(prev.h, dh); prev.a = plus(prev.a, da); } // stesso minuto, o intervallo: vale per l'ultima fascia giocata
    last = { p: r.p, m: Math.max(r.m, from), h, a };
  }
  return bins;
}

/** Una barra al minuto: quello che è successo lì più una parte dei 3 minuti prima. Dopo l'intervallo si riparte da zero. */
export function curve(bins: Bin[]): Min[] {
  const mins = bins.flatMap((bin) => Array.from({ length: bin.to - bin.from }, (_, i) => ({ p: bin.p, m: bin.from + i + 1, bin, h: pushOf(bin.h) / (bin.to - bin.from), a: pushOf(bin.a) / (bin.to - bin.from) })));
  return mins.map((x, i) => {
    const sum = (k: "h" | "a") => FADE.reduce((s, w, j) => s + (mins[i - j]?.p === x.p ? w * mins[i - j][k] : 0), 0);
    return { ...x, h: sum("h"), a: sum("a") };
  });
}

/** Gli ultimi 10 minuti giocati, tutti insieme. */
export function lately(bins: Bin[], n = 10): Bin | null {
  const end = bins[bins.length - 1];
  if (!end) return null;
  const b = bins.filter((x) => x.p === end.p && x.to > end.to - n), sum = (k: "h" | "a") => b.reduce((s, x) => plus(s, x[k]), ZERO);
  return { p: end.p, from: b[0].from, to: end.to, h: sum("h"), a: sum("a") };
}

/** 47 del 1° tempo → "45'+2'" */
export const minText = (p: 1 | 2, m: number) => (m > p * 45 ? `${p * 45}'+${m - p * 45}'` : `${m}'`);

/** "4 tiri, 2 in porta, 1 angolo" */
export function pushText(x: Push): string {
  const p = [x.sh && `${x.sh} ${x.sh === 1 ? "tiro" : "tiri"}`, x.sot && `${x.sot} in porta`, x.co && `${x.co} ${x.co === 1 ? "angolo" : "angoli"}`].filter(Boolean);
  return p.length ? p.join(", ") : "nessun tiro";
}

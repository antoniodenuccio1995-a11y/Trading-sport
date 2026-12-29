// Gol attesi ricavati dalle quote prese prima del via (1.38).
// Ricontrollato su 10.322 partite 2024/25–2025/26: la stima in diretta che parte dalle quote sbaglia meno di quella che
// parte dalle statistiche (all'intervallo e al 60'); quando le due erano lontane, aveva ragione la quota.
import type { MatchQuotes } from "../data/personal";
import type { Match } from "../data/types";
import { implied, matrix } from "./poisson";

/** quote = 1X2 e Over/Under 2,5; quote1x2 = manca l'Over/Under (totale gol dalle statistiche); stat = nessuna quota. */
export type GoalSrc = "quote" | "quote1x2" | "stat";
export interface PreGoals {
  lh: number; la: number; src: GoalSrc;
  /** quote scritte da chi gioca (true) o media dei bookmaker */
  mine: boolean;
}
export interface PreOdds { h: number | null; d: number | null; a: number | null; o: number | null; u: number | null }

/** Punto in cui f, crescente, passa per il valore cercato. */
function solve(f: (x: number) => number, target: number, lo: number, hi: number) {
  for (let i = 0; i < 40; i++) { const x = (lo + hi) / 2; if (f(x) < target) lo = x; else hi = x; }
  return (lo + hi) / 2;
}
/** Gol totali attesi dalla probabilità dell'Over 2,5 (la correzione di Dixon-Coles non tocca l'Over 2,5: basta il totale). */
export const totalFromOver = (p: number) => solve((t) => 1 - Math.exp(-t) * (1 + t + (t * t) / 2), p, 0.05, 12);
/** Divide il totale tra le due squadre perché la differenza tra vittoria di casa e ospite sia quella delle quote. */
export function splitTotal(t: number, diff: number): [number, number] {
  const s = solve((x) => {
    let d = 0;
    matrix(t * x, t * (1 - x)).forEach((r, i) => r.forEach((p, j) => { d += i > j ? p : i < j ? -p : 0; }));
    return d;
  }, diff, 0.001, 0.999);
  return [t * s, t * (1 - s)];
}

const ok = (v: number | null | undefined): v is number => !!v && v > 1;
/** Un margine fuori da questi limiti vuol dire quote scritte male o di momenti diversi. */
const sane = (margin: number) => margin > -0.05 && margin < 0.25;

/** Gol attesi dalle quote. `total`: gol totali secondo le statistiche, usati solo se manca l'Over/Under. */
export function goalsFromOdds(q: PreOdds, total: number | null): { lh: number; la: number; src: GoalSrc } | null {
  if (!ok(q.h) || !ok(q.d) || !ok(q.a)) return null;
  const x = implied(q.h, q.d, q.a);
  if (!x || !sane(x.margin)) return null;
  const ou = ok(q.o) && ok(q.u) && sane(1 / q.o + 1 / q.u - 1);
  const t = ou ? totalFromOver(1 / q.o! / (1 / q.o! + 1 / q.u!)) : total;
  if (!t) return null;
  const [lh, la] = splitTotal(t, x.home - x.away);
  return { lh, la, src: ou ? "quote" : "quote1x2" };
}

/** Le ultime quote scritte a mano prima del calcio d'inizio: quelle scritte dopo sono già quote in diretta e non contano. */
export function writtenBefore(q: MatchQuotes | null | undefined, ko: number | null): PreOdds {
  const out: PreOdds = { h: null, d: null, a: null, o: null, u: null };
  if (!q || ko === null) return out;
  const lim = ko * 60000;
  const sets = [...q.snaps.map((s) => ({ t: s.t, q: s.q })), ...(q.draft && q.draftT !== undefined ? [{ t: q.draftT, q: q.draft }] : [])]
    .filter((s) => s.t <= lim).sort((a, b) => a.t - b.t);
  for (const s of sets) for (const [k, key] of [["h", "1"], ["d", "X"], ["a", "2"], ["o", "o25"], ["u", "u25"]] as const) {
    const e = s.q[key];
    // con back e lay il prezzo giusto sta in mezzo
    const v = ok(e?.b) && ok(e?.l) ? Math.sqrt(e.b * e.l) : e?.b;
    if (ok(v)) out[k] = v;
  }
  return out;
}

/** Da dove parte la stima minuto per minuto: le tue quote di prima del via, poi quelle scaricate, poi le statistiche. */
export function preGoals(m: Match, fc: { lh: number; la: number } | null, q?: MatchQuotes | null): PreGoals | null {
  const total = fc ? fc.lh + fc.la : null;
  const down: PreOdds = ok(m.oh) && ok(m.od) && ok(m.oa) ? { h: m.oh, d: m.od, a: m.oa, o: m.oo, u: m.ou } : { h: m.ch, d: m.cd, a: m.ca, o: m.co, u: m.cu };
  const w = writtenBefore(q, m.ko);
  const both = ok(w.o) && ok(w.u);
  // le tue 1X2 con l'Over/Under scaricato, se non l'hai scritto
  const mine = goalsFromOdds({ ...w, o: both ? w.o : down.o, u: both ? w.u : down.u }, total);
  if (mine) return { ...mine, mine: true };
  const dl = goalsFromOdds(both ? { ...down, o: w.o, u: w.u } : down, total);
  if (dl) return { ...dl, mine: false };
  return fc ? { lh: fc.lh, la: fc.la, src: "stat", mine: false } : null;
}

/** Si può dire se una quota è alta o bassa? Solo se la stima di quel mercato parte dalle quote. */
export const canJudge = (src: GoalSrc, market: string) => src === "quote" || (src === "quote1x2" && (market === "1" || market === "X" || market === "2"));

/** Una riga per dire da dove parte la stima. */
export function goalsNote(g: PreGoals): string {
  const who = g.mine ? "dalle quote che hai scritto prima del via" : "dalle quote dei bookmaker di prima del via";
  if (g.src === "quote") return `La stima parte ${who}.`;
  if (g.src === "quote1x2") return `La stima dell'1 X 2 parte ${who}. Manca la quota Over/Under 2,5: i gol vengono dalle statistiche, più imprecise.`;
  return "Mancano le quote di prima del via: la stima viene solo dalle statistiche, più imprecise.";
}

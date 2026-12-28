// Partite come questa, adesso (1.36): nell'archivio, le partite che a questo minuto avevano lo stesso punteggio
// (e la stessa favorita, nella stessa fascia di quota) e cosa è successo dopo. Solo partite giocate prima di questa.
import { played, type Match } from "../data/types";
import { goalTimes, type Goal } from "./minutes";
import { groupOf, type Group } from "./similar";

/** Sotto questo numero di partite le percentuali sono da leggere con molta cautela. */
export const SIT_MIN = 100;

/**
 * Il gol era già stato segnato al minuto t del conto in diretta (0 = via, 45 = intervallo, 90 = resta il recupero)?
 * Il recupero del 1° tempo vale come 45', quello del 2° come dopo il 90'.
 */
export const before = (x: Goal, t: number) => (x.half === 1 ? t >= 45 || x.min <= t : x.min <= t);
/** Il gol è arrivato entro il minuto T? Il 90' comprende il recupero (come in "Entro quando arriva il gol"). */
export const by = (x: Goal, T: number) => (x.half === 1 ? T >= 45 || x.min <= T : T >= 90 || x.min <= T);

export interface SitQuery { min: number; h: number; a: number }
export interface SitStats {
  /** partite nella stessa situazione */
  n: number;
  home: number; draw: number; away: number;
  /** almeno un altro gol */
  more: number;
  /** gol totali a fine partita oltre k, k = 0…5 */
  over: number[];
  btts: number;
  /** di chi è il prossimo gol: solo partite in cui la fonte dice chi ha segnato (nextN), quelle senza altri gol comprese */
  nextH: number; nextA: number; nextN: number;
  /** almeno un gol entro il minuto t */
  within: { t: number; k: number }[];
}
export interface Situation { group: Group | null; league: string | null; s: SitStats }

/** Minuti "entro" da mostrare: tra 10 e tra 20 minuti, se arrivano prima della fine. */
export const withinMarks = (min: number) => [min + 10, min + 20].filter((t) => t < 90);

const empty = (marks: number[]): SitStats => ({ n: 0, home: 0, draw: 0, away: 0, more: 0, over: [0, 0, 0, 0, 0, 0], btts: 0, nextH: 0, nextA: 0, nextN: 0, within: marks.map((t) => ({ t, k: 0 })) });

/** Una partita dell'archivio con i suoi gol (minuti completi). */
export interface Cand { x: Match; g: Goal[] }

/**
 * Le partite dell'archivio da guardare per questa: giocate prima, con tutti i minuti, dello stesso campionato
 * (league = null: tutti) e, se la partita ha le quote, con la stessa favorita (casa o ospite) nella stessa fascia di quota.
 * Si calcola una volta per partita; il conto per minuto e punteggio è poi veloce.
 */
export function candidates(m: Match, all: Match[], league: string | null): { group: Group | null; list: Cand[] } {
  const group = groupOf(m), list: Cand[] = [];
  for (const x of all) {
    if (x.id === m.id || x.d >= m.d || !played(x) || (league !== null && x.lg !== league)) continue;
    if (group) { const gx = groupOf(x); if (!gx || gx.fav !== group.fav || gx.band !== group.band) continue; }
    const g = goalTimes(x);
    if (g) list.push({ x, g });
  }
  return { group, list };
}

/** Il conto: le partite che al minuto q.min erano sul punteggio q.h–q.a e cosa è successo dopo. */
export function countAt(list: Cand[], q: SitQuery): SitStats {
  const s = empty(withinMarks(q.min));
  for (const { x, g } of list) {
    let k = 0;
    while (k < g.length && before(g[k], q.min)) k++;
    // punteggio a quel minuto: serve sapere chi ha segnato (o nessun gol)
    const sc = k ? g[k - 1].score : [0, 0] as [number, number];
    if (!sc || sc[0] !== q.h || sc[1] !== q.a) continue;
    const fh = x.fh!, fa = x.fa!, after = g.slice(k);
    s.n++;
    if (fh > fa) s.home++; else if (fh === fa) s.draw++; else s.away++;
    if (after.length) s.more++;
    for (let j = 0; j < 6; j++) if (fh + fa > j) s.over[j]++;
    if (fh > 0 && fa > 0) s.btts++;
    const nx = after[0];
    if (!nx) s.nextN++;
    else if (nx.side) { s.nextN++; if (nx.side === "h") s.nextH++; else s.nextA++; }
    for (const w of s.within) if (after.some((y) => by(y, w.t))) w.k++;
  }
  return s;
}

/** Candidati e conto insieme (league = null: tutti i campionati). */
export function situation(m: Match, all: Match[], q: SitQuery, league: string | null): Situation {
  const c = candidates(m, all, league);
  return { group: c.group, league, s: countAt(c.list, q) };
}

/** Quante volte è uscito un mercato del registro nelle partite come questa (null se il conto non lo copre). */
export function sitProb(key: string, s: SitStats): number | null {
  if (!s.n) return null;
  switch (key) {
    case "1": return s.home / s.n; case "X": return s.draw / s.n; case "2": return s.away / s.n;
    case "gg": return s.btts / s.n; case "ng": return 1 - s.btts / s.n;
  }
  const ou = /^([ou])(\d)5$/.exec(key);
  if (ou) { const v = s.over[Number(ou[2])]; return v === undefined ? null : ou[1] === "o" ? v / s.n : 1 - v / s.n; }
  return null;
}

/** Margine al 95% di una percentuale su n partite. */
export const margin = (p: number, n: number) => (n ? 1.96 * Math.sqrt((p * (1 - p)) / n) : 1);

/** Modello e archivio dicono la stessa cosa? Sì se la stima del modello sta dentro il margine dell'archivio. */
export function agree(model: number, p: number, n: number): "same" | "higher" | "lower" | "few" {
  if (n < SIT_MIN) return "few";
  return Math.abs(model - p) <= margin(p, n) ? "same" : p > model ? "higher" : "lower";
}

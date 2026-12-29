// Partite simili: stesso campionato (o tutti), stessa favorita (casa o ospite) e stessa fascia di quota.
// Per ogni esito: quante volte è uscito, rendimento ripetendo il back (quote medie in chiusura) o il lay
// (Betfair in chiusura, con commissione), e la quota di pareggio da confrontare con la quota di oggi.
import { played, type Match } from "../data/types";
import { breakEven, unitProfit } from "./strategies";

export const BANDS: { from: number; to: number; label: string }[] = [
  { from: 1, to: 1.5, label: "fino a 1,49" }, { from: 1.5, to: 2, label: "1,50–1,99" },
  { from: 2, to: 2.5, label: "2,00–2,49" }, { from: 2.5, to: 99, label: "da 2,50 (partita aperta)" },
];
export type Outcome = "1" | "X" | "2" | "o05" | "u05" | "o15" | "u15" | "o25" | "u25" | "o35" | "u35" | "gg" | "ng"
  | "o05h1" | "u05h1" | "o15h1" | "u15h1" | "o05h2" | "u05h2" | "o15h2" | "u15h2";
/** Mercati raggruppati come nella scheda (le chiavi sono le stesse della scheda Mercati) */
export const OUTCOME_GROUPS: { id: string; label: string; keys: Outcome[] }[] = [
  { id: "esito", label: "1 X 2", keys: ["1", "X", "2"] },
  { id: "gol", label: "Gol", keys: ["o05", "u05", "o15", "u15", "o25", "u25", "o35", "u35", "gg", "ng"] },
  { id: "h1", label: "1° tempo", keys: ["o05h1", "u05h1", "o15h1", "u15h1"] },
  { id: "h2", label: "2° tempo", keys: ["o05h2", "u05h2", "o15h2", "u15h2"] },
];
const ALL_OUT = OUTCOME_GROUPS.flatMap((g) => g.keys);
export interface Group { fav: "h" | "a"; band: number }

const q1 = (m: Match) => m.ch ?? m.oh ?? m.bh, q2 = (m: Match) => m.ca ?? m.oa ?? m.ba;
/** Favorita e fascia di quota di una partita (quote di chiusura, altrimenti le ultime medie, altrimenti Betfair o la quota lay scritta). */
export function groupOf(m: Match): Group | null {
  const h = q1(m), a = q2(m);
  if (!h || !a) return null;
  const fav = h <= a ? "h" : "a", f = Math.min(h, a);
  const band = BANDS.findIndex((b) => f >= b.from && f < b.to);
  return band < 0 ? null : { fav, band };
}

export interface OutcomeRow {
  k: Outcome; n: number; p: number; margin: number;
  /** p: quante volte la giocata è vincente (per ricalcolare la quota di pareggio con un'altra commissione) */
  back: { n: number; roi: number; err: number; be: number | null; p: number } | null;
  lay: { n: number; roi: number; err: number; be: number | null; p: number } | null;
  /** quota di oggi: back dalla media bookmaker, lay da Betfair (se ci sono) */
  nowBack: number | null; nowLay: number | null;
}
export interface Similar { group: Group; n: number; rows: OutcomeRow[] }

/** La giocata è uscita? null = manca il dato (risultato all'intervallo per i tempi). */
function won(k: Outcome, m: Match): boolean | null {
  const h = m.fh!, a = m.fa!;
  const ht = m.hh !== null && m.ha !== null ? m.hh + m.ha : null;
  const ou = (tot: number | null, over: boolean, line: number) => (tot === null ? null : over ? tot > line : tot < line);
  switch (k) {
    case "1": return h > a; case "X": return h === a; case "2": return h < a;
    case "gg": return h > 0 && a > 0; case "ng": return !(h > 0 && a > 0);
  }
  const mm = k.match(/^([ou])(\d)(\d)(h[12])?$/)!;
  const line = Number(mm[2]) + Number(mm[3]) / 10, over = mm[1] === "o";
  const tot = !mm[4] ? h + a : mm[4] === "h1" ? ht : ht === null ? null : h + a - ht;
  return ou(tot, over, line);
}
/** Quote storiche: l'archivio le ha solo per 1 X 2 (bookmaker e Betfair) e Over/Under 2,5 (bookmaker). */
const backOdds = (k: Outcome, m: Match) => ({ "1": m.ch, X: m.cd, "2": m.ca, o25: m.co, u25: m.cu } as Partial<Record<Outcome, number | null>>)[k] ?? null;
const layOdds = (k: Outcome, m: Match) => ({ "1": m.bh, X: m.bd, "2": m.ba } as Partial<Record<Outcome, number | null>>)[k] ?? null;
const nowBackOf = (k: Outcome, m: Match) => ({ "1": m.ch ?? m.oh, X: m.cd ?? m.od, "2": m.ca ?? m.oa, o25: m.co ?? m.oo, u25: m.cu ?? m.ou } as Partial<Record<Outcome, number | null>>)[k] ?? null;

function roiOf(xs: number[]) {
  const n = xs.length, mean = xs.reduce((s, x) => s + x, 0) / n;
  const sd = Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, n - 1));
  return { n, roi: 100 * mean, err: (100 * 1.96 * sd) / Math.sqrt(n) };
}

/** Partite simili giocate prima di questa (mai la partita stessa). league = null: tutti i campionati. */
export function similar(m: Match, all: Match[], league: string | null, commission: number): Similar | null {
  const group = groupOf(m);
  if (!group) return null;
  const list = all.filter((x) => x.id !== m.id && played(x) && x.d < m.d && (league === null || x.lg === league)
    && (() => { const g = groupOf(x); return !!g && g.fav === group.fav && g.band === group.band; })());
  const rows: OutcomeRow[] = ALL_OUT.map((k) => {
    const base = (k === "o25" || k === "u25" ? list.filter((x) => x.co || x.cu) : list).filter((x) => won(k, x) !== null);
    const n = base.length, w = base.filter((x) => won(k, x)!).length, p = n ? w / n : 0;
    const bs = base.filter((x) => (backOdds(k, x) ?? 0) > 1).map((x) => unitProfit("back", backOdds(k, x)!, won(k, x)!, 0));
    const ls = base.filter((x) => (layOdds(k, x) ?? 0) > 1).map((x) => unitProfit("lay", layOdds(k, x)!, !won(k, x)!, commission));
    const pb = bs.length ? base.filter((x) => (backOdds(k, x) ?? 0) > 1 && won(k, x)).length / bs.length : 0;
    const pl = ls.length ? base.filter((x) => (layOdds(k, x) ?? 0) > 1 && !won(k, x)).length / ls.length : 0;
    return {
      k, n, p, margin: n ? 1.96 * Math.sqrt((p * (1 - p)) / n) : 0,
      back: bs.length ? { ...roiOf(bs), be: breakEven("back", pb, 0), p: pb } : null,
      lay: ls.length ? { ...roiOf(ls), be: breakEven("lay", pl, commission), p: pl } : null,
      nowBack: nowBackOf(k, m), nowLay: layOdds(k, m),
    };
  });
  return { group, n: list.length, rows };
}

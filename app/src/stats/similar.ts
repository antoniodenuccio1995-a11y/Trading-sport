// Partite simili: stesso campionato (o tutti), stessa favorita (casa o ospite) e stessa fascia di quota.
// Per ogni esito: quante volte è uscito, rendimento ripetendo il back (quote medie in chiusura) o il lay
// (Betfair in chiusura, con commissione), e la quota di pareggio da confrontare con la quota di oggi.
import { played, type Match } from "../data/types";
import { breakEven, unitProfit } from "./strategies";

export const BANDS: { from: number; to: number; label: string }[] = [
  { from: 1, to: 1.5, label: "fino a 1,49" }, { from: 1.5, to: 2, label: "1,50–1,99" },
  { from: 2, to: 2.5, label: "2,00–2,49" }, { from: 2.5, to: 99, label: "da 2,50 (partita aperta)" },
];
export type Outcome = "1" | "X" | "2" | "o25" | "u25";
export interface Group { fav: "h" | "a"; band: number }

const q1 = (m: Match) => m.ch ?? m.oh, q2 = (m: Match) => m.ca ?? m.oa;
/** Favorita e fascia di quota di una partita (quote di chiusura, altrimenti le ultime medie). */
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

const won = (k: Outcome, m: Match) => {
  const h = m.fh!, a = m.fa!;
  return k === "1" ? h > a : k === "X" ? h === a : k === "2" ? h < a : k === "o25" ? h + a >= 3 : h + a <= 2;
};
const backOdds = (k: Outcome, m: Match) => (k === "1" ? m.ch : k === "X" ? m.cd : k === "2" ? m.ca : k === "o25" ? m.co : m.cu);
const layOdds = (k: Outcome, m: Match) => (k === "1" ? m.bh : k === "X" ? m.bd : k === "2" ? m.ba : null);
const nowBackOf = (k: Outcome, m: Match) => (k === "1" ? m.ch ?? m.oh : k === "X" ? m.cd ?? m.od : k === "2" ? m.ca ?? m.oa : k === "o25" ? m.co ?? m.oo : m.cu ?? m.ou);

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
  const rows: OutcomeRow[] = (["1", "X", "2", "o25", "u25"] as Outcome[]).map((k) => {
    const base = k === "o25" || k === "u25" ? list.filter((x) => x.co || x.cu) : list;
    const n = base.length, w = base.filter((x) => won(k, x)).length, p = n ? w / n : 0;
    const bs = base.filter((x) => (backOdds(k, x) ?? 0) > 1).map((x) => unitProfit("back", backOdds(k, x)!, won(k, x), 0));
    const ls = base.filter((x) => (layOdds(k, x) ?? 0) > 1).map((x) => unitProfit("lay", layOdds(k, x)!, !won(k, x), commission));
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

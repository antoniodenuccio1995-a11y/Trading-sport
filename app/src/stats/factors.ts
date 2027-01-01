// Pro e contro (1.39): scelta una giocata, quali statistiche della partita l'hanno resa più o meno frequente nel passato.
// Misurato su 26.678 partite di 17 campionati (dal 2021/22 al 28/12/2026) con le statistiche viste PRIMA di ogni partita:
// stagione in corso, almeno 6 gare a squadra. Per ogni statistica: il quinto di partite con il valore più basso e quello con il
// più alto, e quante volte la giocata è riuscita nei due casi. Conta solo se lo spostamento è oltre il caso (|z| ≥ 3), nello
// stesso verso nelle stagioni 2021–23 e 2024–26, e di almeno 3 punti. Scelto il verso sulle prime, regge nelle seconde in 99 casi
// su 101. Un pro dice "riesce più spesso", mai "conviene": tolta la quota, quasi nessuna aggiunge qualcosa.
import type { Match } from "../data/types";
import { played } from "../data/types";
import type { GoalSrc } from "./implied";
import { estimates } from "./highlights";
import { liveProbabilities, shareLeft } from "./live";
import { implied } from "./poisson";
import type { Side } from "./strategies";
import { teamAgg, type Agg } from "./team";

export type FKey = "fav" | "m1" | "mx" | "mo25" | "gap" | "gapH" | "sotGap" | "sotH" | "sot" | "corn" | "gf" | "hgf" | "hw" | "gt" | "gt5" | "lgGt"
  | "o25" | "gg" | "ht1" | "nil" | "dr" | "dr5" | "fts" | "cs" | "noX" | "lgX" | "h2hX" | "h2hO25" | "h2hGg"
  | "m2" | "agf" | "aw" | "hfts" | "afts" | "hcs" | "acs";
/** Nome da mostrare e come si scrive il valore. */
export const FACTOR: Record<FKey, { label: string; f: "pct" | "n1" | "n2" | "int" | "pp" | "pn" }> = {
  fav: { label: "Favorita, secondo le quote", f: "pct" }, m1: { label: "Vittoria in casa, secondo le quote", f: "pct" },
  mx: { label: "Pareggio, secondo le quote", f: "pct" }, mo25: { label: "Over 2,5, secondo le quote", f: "pct" },
  gap: { label: "Distacco in punti a partita", f: "n2" }, gapH: { label: "Punti a partita, casa meno ospite", f: "pp" },
  sotGap: { label: "Distacco nei tiri in porta", f: "n1" }, sotH: { label: "Tiri in porta, casa meno ospite", f: "pn" },
  sot: { label: "Tiri in porta a squadra", f: "n1" }, corn: { label: "Corner a squadra", f: "n1" },
  gf: { label: "Gol fatti a squadra", f: "n2" }, hgf: { label: "Gol fatti dalla squadra di casa", f: "n2" }, hw: { label: "Vittorie della squadra di casa", f: "pct" },
  gt: { label: "Gol totali a partita", f: "n2" }, gt5: { label: "Gol totali, ultime 5", f: "n1" }, lgGt: { label: "Gol a partita nel campionato", f: "n2" },
  o25: { label: "Over 2,5 in stagione", f: "pct" }, gg: { label: "Goal (GG) in stagione", f: "pct" }, ht1: { label: "Gol nel 1° tempo in stagione", f: "pct" },
  nil: { label: "0-0 in stagione", f: "pct" }, dr: { label: "Pareggi in stagione", f: "pct" }, dr5: { label: "Pareggi, ultime 5", f: "pct" },
  fts: { label: "Partite senza segnare", f: "pct" }, cs: { label: "Porta inviolata", f: "pct" }, noX: { label: "Partite di fila senza pareggio", f: "int" },
  lgX: { label: "Pareggi nel campionato", f: "pct" }, h2hX: { label: "Pareggi negli scontri diretti", f: "pct" },
  h2hO25: { label: "Over 2,5 negli scontri diretti", f: "pct" }, h2hGg: { label: "Goal (GG) negli scontri diretti", f: "pct" },
  m2: { label: "Vittoria in trasferta, secondo le quote", f: "pct" }, agf: { label: "Gol fatti dall'ospite", f: "n2" }, aw: { label: "Vittorie dell'ospite", f: "pct" },
  hfts: { label: "Partite senza segnare, casa", f: "pct" }, afts: { label: "Partite senza segnare, ospite", f: "pct" },
  hcs: { label: "Porta inviolata, casa", f: "pct" }, acs: { label: "Porta inviolata, ospite", f: "pct" },
};
/** Il nome della statistica con le squadre al posto di "casa" e "ospite". */
export function factorLabel(k: FKey, H: string, A: string): string {
  const own: Partial<Record<FKey, string>> = {
    m1: `Vittoria ${H}, secondo le quote`, m2: `Vittoria ${A}, secondo le quote`, hgf: `Gol fatti, ${H}`, agf: `Gol fatti, ${A}`,
    hw: `Vittorie, ${H}`, aw: `Vittorie, ${A}`, hfts: `Partite senza segnare, ${H}`, afts: `Partite senza segnare, ${A}`,
    hcs: `Porta inviolata, ${H}`, acs: `Porta inviolata, ${A}`, gapH: `Punti a partita, ${H} meno ${A}`, sotH: `Tiri in porta, ${H} meno ${A}`,
  };
  return own[k] ?? FACTOR[k].label;
}
const num = (v: number, d: number) => v.toFixed(d).replace(".", ",");
const sign = (v: number, d: number) => `${v < 0 ? "−" : "+"}${num(Math.abs(v), d)}`;
export function factorValue(k: FKey, v: number): string {
  const f = FACTOR[k].f;
  return f === "pct" ? `${Math.round(v * 100)}%` : f === "int" ? String(Math.round(v)) : f === "pp" ? sign(v, 2) : f === "pn" ? sign(v, 1) : num(v, f === "n1" ? 1 : 2);
}

/** [statistica, soglia bassa, soglia alta, riuscita % se è bassa, riuscita % se è alta] */
export type Row = [FKey, number, number, number, number];
export interface Table { n: number; avg: number; yes: Row[]; weak: Row[] }
type Base = "layDrawPre" | "over25" | "gg" | "ht05" | "homeFav" | "drawEven" | "layDrawLive" | "goalAt00" | "noMoreGoals";
const T: Record<Base, Table> = {
  layDrawPre: {
    n: 26678, avg: 73.6,
    yes: [["fav", 0.397, 0.592, 68.9, 81.9], ["mo25", 0.426, 0.582, 68.1, 80.2], ["sotGap", 0.5, 2.667, 71.3, 79.7], ["gap", 0.158, 0.833, 70.4, 77.2], ["sot", 3.65, 4.854, 70.5, 77.7], ["corn", 4.324, 5.499, 71, 77.2], ["gt", 2.353, 3.021, 71.7, 75.4], ["gt5", 2.2, 3.2, 71.6, 75.2], ["fts", 0.188, 0.353, 75.9, 71.8], ["h2hX", 0, 0.4, 75.9, 72.2]],
    weak: [["gg", 0.447, 0.609, 73.3, 74.2], ["nil", 0.031, 0.111, 75, 72.3], ["dr", 0.2, 0.333, 75, 72.3], ["cs", 0.192, 0.35, 72.6, 73.5], ["dr5", 0.1, 0.4, 73.8, 73.1], ["noX", 2, 9, 73.4, 74], ["h2hGg", 0.333, 0.667, 73.1, 74.1]],
  },
  over25: {
    n: 26678, avg: 50.7,
    yes: [["mo25", 0.426, 0.582, 38.5, 66.1], ["sot", 3.65, 4.854, 42.6, 61.1], ["gt", 2.353, 3.021, 43.4, 59.5], ["o25", 0.417, 0.6, 43.6, 58.3], ["lgGt", 2.459, 2.955, 44.2, 58.8], ["gt5", 2.2, 3.2, 45.4, 57.5], ["ht1", 0.636, 0.778, 47.5, 56.7], ["gg", 0.447, 0.609, 46, 55.1], ["nil", 0.031, 0.111, 55.9, 46.1], ["fts", 0.188, 0.353, 57, 45.7], ["h2hO25", 0.333, 0.667, 48.3, 55.4], ["gap", 0.158, 0.833, 47.6, 55.1]],
    weak: [["dr5", 0.1, 0.4, 52.2, 49.3], ["noX", 2, 9, 49.8, 52.2], ["h2hGg", 0.333, 0.667, 50.6, 53]],
  },
  gg: {
    n: 26678, avg: 53.2,
    yes: [["mo25", 0.426, 0.582, 47.7, 59.7], ["sot", 3.65, 4.854, 49.4, 58.9], ["gt", 2.353, 3.021, 48.3, 58.3], ["o25", 0.417, 0.6, 48.6, 57.4], ["gg", 0.447, 0.609, 48.9, 56.8], ["lgGt", 2.459, 2.955, 49.5, 57.8], ["gt5", 2.2, 3.2, 50.6, 57.3], ["ht1", 0.636, 0.778, 51.4, 58.2], ["fts", 0.188, 0.353, 57.3, 50.4], ["cs", 0.192, 0.35, 54.9, 50.4], ["h2hO25", 0.333, 0.667, 51.9, 55], ["gap", 0.158, 0.833, 54, 50.9]],
    weak: [["dr", 0.2, 0.333, 54.1, 52.3], ["dr5", 0.1, 0.4, 54, 52.9], ["noX", 2, 9, 53.1, 53.6], ["h2hX", 0, 0.4, 54, 54.4], ["h2hGg", 0.333, 0.667, 52.8, 54.9]],
  },
  ht05: {
    n: 25159, avg: 70.5,
    yes: [["mo25", 0.426, 0.582, 61.3, 79.2], ["sot", 3.65, 4.85, 64.6, 77], ["gt", 2.366, 3.038, 64.7, 75.3], ["o25", 0.421, 0.6, 65.6, 75.1], ["ht1", 0.636, 0.778, 67.4, 74.1], ["lgGt", 2.47, 2.969, 65.7, 74.9], ["gt5", 2.2, 3.2, 66.8, 74.3], ["nil", 0.03, 0.111, 74.1, 67.3], ["fts", 0.188, 0.352, 75.2, 67.1], ["gg", 0.45, 0.611, 67.5, 74], ["h2hO25", 0.333, 0.667, 68.7, 73], ["gap", 0.16, 0.833, 68.7, 72.9]],
    weak: [["dr", 0.2, 0.329, 72.5, 69.7], ["cs", 0.19, 0.349, 71.6, 69.6], ["dr5", 0.1, 0.4, 70.7, 70.3], ["noX", 2, 9, 70.5, 71.2], ["h2hX", 0, 0.4, 72.6, 70.4], ["h2hGg", 0.333, 0.667, 70.5, 71.8]],
  },
  homeFav: {
    n: 7137, avg: 65.9,
    yes: [["m1", 0.553, 0.706, 55.8, 79.8], ["sotH", 0.884, 3.4, 61.6, 76.7], ["gapH", 0.25, 1.004, 59.7, 75.3], ["hw", 0.355, 0.636, 60.5, 74.7], ["hgf", 1.273, 2.048, 61.5, 73], ["mo25", 0.485, 0.637, 59.5, 74.4], ["dr", 0.196, 0.32, 69.6, 64.2]],
    weak: [["o25", 0.433, 0.611, 64.9, 67], ["dr5", 0.1, 0.4, 67, 64.3]],
  },
  drawEven: {
    n: 6836, avg: 30.6,
    yes: [["mx", 0.278, 0.315, 29.4, 33.5], ["corn", 4.206, 5.333, 33.5, 27]],
    weak: [["gt", 2.269, 2.917, 31.6, 30.5], ["o25", 0.393, 0.574, 32.8, 29.9], ["gg", 0.438, 0.6, 31, 28.9], ["nil", 0.037, 0.125, 32.3, 31.2], ["dr", 0.212, 0.342, 31.9, 31.7], ["cs", 0.189, 0.351, 31, 32.2], ["dr5", 0.1, 0.4, 33, 30.6], ["noX", 2, 8, 29.8, 31.8], ["h2hGg", 0.333, 0.667, 31.7, 30.8]],
  },
  layDrawLive: {
    n: 8083, avg: 50.5,
    yes: [["fav", 0.393, 0.568, 45.4, 58.4], ["mo25", 0.415, 0.565, 44.9, 56.5], ["sotGap", 0.467, 2.412, 48, 55.7], ["gap", 0.143, 0.778, 47.9, 52.9], ["sot", 3.588, 4.75, 46.3, 55.8], ["corn", 4.284, 5.433, 48.4, 55.5], ["fts", 0.194, 0.359, 54.1, 48.2], ["gt5", 2.2, 3.1, 49.1, 53.6], ["h2hX", 0, 0.5, 54.3, 48.2], ["h2hO25", 0.333, 0.667, 48.3, 53]],
    weak: [["gg", 0.444, 0.605, 50.8, 51.6], ["dr", 0.206, 0.333, 52.1, 49.7], ["cs", 0.19, 0.35, 48.9, 50.3], ["dr5", 0.1, 0.4, 49.5, 50.1], ["noX", 2, 9, 50.1, 50.3], ["h2hGg", 0.333, 0.667, 49.2, 50.5]],
  },
  goalAt00: {
    n: 4744, avg: 63.1,
    yes: [["mo25", 0.408, 0.553, 58, 72.2], ["fav", 0.392, 0.566, 57.7, 71.8], ["sot", 3.556, 4.65, 61.5, 68.2], ["o25", 0.406, 0.583, 58.4, 67], ["corn", 4.267, 5.375, 61.9, 69.2], ["gt5", 2.1, 3.1, 60.6, 67], ["gap", 0.148, 0.783, 60.2, 65.6], ["gf", 1.041, 1.538, 61.9, 69]],
    weak: [["dr", 0.206, 0.333, 65.1, 62.4], ["cs", 0.193, 0.352, 61.8, 62.1], ["dr5", 0.1, 0.4, 62.4, 63.4], ["noX", 2, 9, 64.5, 63.1], ["h2hGg", 0.333, 0.667, 62, 64.3]],
  },
  noMoreGoals: {
    n: 24933, avg: 45.1,
    yes: [["mo25", 0.426, 0.581, 51.6, 37.7], ["sot", 3.648, 4.84, 50.1, 39.9], ["gt", 2.364, 3.033, 48.7, 40.3], ["o25", 0.421, 0.6, 48.2, 41.5], ["lgGt", 2.47, 2.961, 48.8, 40.2], ["gt5", 2.2, 3.2, 47.5, 41.6], ["ht1", 0.636, 0.778, 47.9, 41.8], ["corn", 4.321, 5.484, 48.1, 41.8], ["fts", 0.188, 0.353, 42.3, 47.5], ["nil", 0.031, 0.111, 43, 48.6], ["h2hO25", 0.333, 0.667, 47.2, 42], ["gap", 0.16, 0.838, 46, 42.3]],
    weak: [["cs", 0.19, 0.35, 44.5, 46.2], ["dr5", 0.1, 0.4, 44.3, 46.1], ["noX", 2, 9, 46.7, 44.3], ["h2hGg", 0.333, 0.667, 45.3, 43.5]],
  },
};
export const invert = (t: Table): Table => {
  const r = (x: Row): Row => [x[0], x[1], x[2], +(100 - x[3]).toFixed(1), +(100 - x[4]).toFixed(1)];
  return { n: t.n, avg: +(100 - t.avg).toFixed(1), yes: t.yes.map(r), weak: t.weak.map(r) };
};

export type PlayId = Base | "under25";
export interface Play {
  id: PlayId; name: string; side: Side; kind: "pre" | "live";
  /** quando la giocata riesce, detto in due parole */
  win: string;
  /**
   * Minuto di entrata (diretta) e minuti della tabella "quando entrare". Over, Under e GG si fermano al 45': dopo, sullo 0-0,
   * la stima è alta di 2–3 punti (fino al 45' lo scarto dal reale è sotto i 2).
   */
  minute?: number; steps: number[];
  /** quante volte riesce di solito sullo 0-0 a quel minuto (solo diretta) */
  avg00?: number;
}
export const PLAYS: Play[] = [
  { id: "layDrawPre", name: "Lay the draw", side: "lay", kind: "pre", win: "non finisce in parità", steps: [0, 15, 30, 45, 60, 70] },
  { id: "over25", name: "Over 2,5", side: "back", kind: "pre", win: "almeno 3 gol", steps: [0, 15, 30, 45] },
  { id: "under25", name: "Under 2,5", side: "back", kind: "pre", win: "al massimo 2 gol", steps: [0, 15, 30, 45] },
  { id: "gg", name: "Goal (GG)", side: "back", kind: "pre", win: "segnano tutte e due", steps: [0, 15, 30, 45] },
  { id: "ht05", name: "Gol nel 1° tempo", side: "back", kind: "pre", win: "almeno un gol entro l'intervallo", steps: [0, 10, 20, 30, 40] },
  { id: "homeFav", name: "Favorita in casa", side: "back", kind: "pre", win: "vince la squadra di casa", steps: [0, 15, 30, 45, 60, 70] },
  { id: "drawEven", name: "Pareggio, partite equilibrate", side: "back", kind: "pre", win: "finisce in parità", steps: [0, 15, 30, 45, 60, 70] },
  { id: "layDrawLive", name: "Lay the draw dal 65'", side: "lay", kind: "live", win: "non finisce in parità", minute: 65, avg00: 50, steps: [50, 55, 60, 65, 70, 75, 80] },
  { id: "goalAt00", name: "Gol nel finale sullo 0-0", side: "back", kind: "live", win: "arriva almeno un gol", minute: 60, avg00: 63, steps: [50, 55, 60, 65, 70, 75, 80] },
  { id: "noMoreGoals", name: "Nessun altro gol dal 70'", side: "back", kind: "live", win: "non arrivano altri gol", minute: 70, avg00: 49, steps: [55, 60, 65, 70, 75, 80, 85] },
];
export const tableOf = (id: PlayId): Table => (id === "under25" ? invert(T.over25) : T[id]);

const MIN = 6, MIN_LG = 40, MIN_H2H = 3;
const share = (...p: [number, number][]) => { const ok = p.filter(([, n]) => n > 0); return ok.length === p.length ? ok.reduce((s, [x, n]) => s + x / n, 0) / ok.length : null; };

/**
 * Le statistiche di una partita viste prima del via. `league`: partite del campionato; `meet`: precedenti dal più recente.
 * Quelle che non si possono calcolare (poche gare, dato assente) mancano dal risultato.
 */
export function factorValues(m: Match, league: Match[], meet: Match[]): Partial<Record<FKey, number>> {
  const o: Partial<Record<FKey, number>> = {};
  const set = (k: FKey, v: number | null | undefined) => { if (v !== null && v !== undefined && Number.isFinite(v)) o[k] = v; };
  const x = implied(m.ch ?? m.oh, m.cd ?? m.od, m.ca ?? m.oa), ov = m.co ?? m.oo, un = m.cu ?? m.ou;
  if (x) { set("fav", Math.max(x.home, x.away)); set("m1", x.home); set("mx", x.draw); set("m2", x.away); }
  if (ov && un) set("mo25", 1 / ov / (1 / ov + 1 / un));

  const season = league.filter((y) => y.lg === m.lg && y.s === m.s && y.d < m.d && played(y));
  const of = (t: number) => season.filter((y) => y.h === t || y.a === t), LH = of(m.h), LA = of(m.a);
  if (LH.length >= MIN && LA.length >= MIN) {
    const h = teamAgg(LH, m.h), a = teamAgg(LA, m.a), h5 = teamAgg(LH.slice(-5), m.h), a5 = teamAgg(LA.slice(-5), m.a);
    const s = (f: (g: Agg) => [number, number]) => share(f(h), f(a));
    const pt = h.pts / h.n - a.pts / a.n;
    set("gap", Math.abs(pt)); set("gapH", pt);
    if (h.soN && a.soN) { const d = (h.soF - h.soA) / h.soN - (a.soF - a.soA) / a.soN; set("sotGap", Math.abs(d)); set("sotH", d); }
    set("sot", s((g) => [g.soF, g.soN])); set("corn", s((g) => [g.coF, g.coN]));
    set("gf", s((g) => [g.gf, g.n])); set("hgf", h.gf / h.n); set("hw", h.w / h.n); set("agf", a.gf / a.n); set("aw", a.w / a.n);
    set("hfts", h.fts / h.n); set("afts", a.fts / a.n); set("hcs", h.cs / h.n); set("acs", a.cs / a.n);
    set("gt", s((g) => [g.gf + g.ga, g.n])); set("gt5", share([h5.gf + h5.ga, h5.n], [a5.gf + a5.ga, a5.n]));
    set("o25", s((g) => [g.o25, g.n])); set("gg", s((g) => [g.btts, g.n])); set("ht1", s((g) => [g.ht05, g.htN]));
    set("nil", s((g) => [g.nil, g.n])); set("dr", s((g) => [g.d, g.n])); set("dr5", share([h5.d, h5.n], [a5.d, a5.n]));
    set("fts", s((g) => [g.fts, g.n])); set("cs", s((g) => [g.cs, g.n]));
    const run = (g: Agg) => { const i = [...g.form].reverse().indexOf("N"); return Math.min(i < 0 ? g.n : i, 10); };
    set("noX", run(h) + run(a));
    if (season.length >= MIN_LG) {
      set("lgGt", season.reduce((t, y) => t + y.fh! + y.fa!, 0) / season.length);
      set("lgX", season.filter((y) => y.fh === y.fa).length / season.length);
    }
  }
  const hx = meet.filter((y) => played(y) && y.d < m.d).slice(0, 6);
  if (hx.length >= MIN_H2H) {
    const p = (f: (y: Match) => boolean) => hx.filter(f).length / hx.length;
    set("h2hX", p((y) => y.fh === y.fa)); set("h2hO25", p((y) => y.fh! + y.fa! > 2)); set("h2hGg", p((y) => y.fh! > 0 && y.fa! > 0));
  }
  return o;
}

export interface Factor {
  k: FKey; v: number;
  /** pro o contro: il valore è nel quinto più alto o più basso; mid = nella media, non dice niente */
  is: "pro" | "con" | "mid";
  /** riuscita % con un valore così (solo pro e contro), con il valore basso e con quello alto */
  p: number | null; pLo: number; pHi: number;
  /** posizione sulla scala 0–100: 20 = soglia bassa, 80 = soglia alta */
  at: number;
}
/** Le soglie sono arrotondate al terzo decimale: mezzo millesimo di tolleranza, come nella misura. */
const EPS = 0.0005;
function judge([k, lo, hi, pLo, pHi]: Row, v: number): Factor {
  const side = v <= lo + EPS ? "lo" : v >= hi - EPS ? "hi" : null, p = side === "lo" ? pLo : side === "hi" ? pHi : null;
  const good = pHi > pLo ? "hi" : "lo";
  return { k, v, is: !side ? "mid" : side === good ? "pro" : "con", p, pLo, pHi, at: Math.max(2, Math.min(98, 20 + (60 * (v - lo)) / (hi - lo))) };
}
export interface ProCon { n: number; avg: number; pro: Factor[]; con: Factor[]; mid: Factor[]; weak: Factor[] }
/** Divide le statistiche della partita in pro, contro, nella media e "contano poco" per la giocata scelta. */
export const proCon = (id: PlayId, vals: Partial<Record<FKey, number>>): ProCon => split(tableOf(id), vals);
export function split(t: Table, vals: Partial<Record<FKey, number>>): ProCon {
  const has = (r: Row) => vals[r[0]] !== undefined;
  // un pro che riesce meno della media (o un contro che riesce di più) non si mostra: succede quando conta solo l'altro estremo
  const fair = (x: Factor): Factor => (x.p !== null && (x.is === "pro" ? x.p <= t.avg : x.p >= t.avg) ? { ...x, is: "mid", p: null } : x);
  const f = t.yes.filter(has).map((r) => fair(judge(r, vals[r[0]]!))).sort((a, b) => Math.abs((b.p ?? t.avg) - t.avg) - Math.abs((a.p ?? t.avg) - t.avg));
  const by = (x: Factor["is"]) => f.filter((y) => y.is === x);
  return { n: t.n, avg: t.avg, pro: by("pro"), con: by("con"), mid: by("mid"), weak: t.weak.filter(has).map((r) => judge(r, vals[r[0]]!)) };
}

/**
 * Tolto il margine in proporzione, le quote dicono un po' troppo poco delle favorite in casa: 63,0% contro il 66,0% reale.
 * Correzione misurata sul 2021–23 prima del via e provata sul 2024–26: torna entro 1 punto a ogni minuto (0', 15', 30', 45', 60', 70').
 */
const HOME_FAV = 0.145;
const lift = (p: number) => 1 / (1 + ((1 - p) / p) * Math.exp(-HOME_FAV));

/** Quante volte riesce entrando al minuto t con la partita ancora 0-0 (0 = prima del via). Stessa stima del minuto per minuto. */
export function chance00(id: PlayId, g: { lh: number; la: number }, t: number): number {
  if (id === "ht05") return t ? 1 - Math.exp(-(g.lh + g.la) * (shareLeft(t) - shareLeft(45))) : estimates(g).ht05;
  if (!t) {
    const e = estimates(g);
    return id === "over25" ? e.o25 : id === "under25" ? e.u25 : id === "gg" ? e.gg : id === "homeFav" ? lift(e.home) : id === "drawEven" ? e.draw : 1 - e.draw;
  }
  const p = liveProbabilities(g.lh, g.la, { min: t, h: 0, a: 0 });
  switch (id) {
    case "over25": return p.over[2];
    case "under25": return 1 - p.over[2];
    case "gg": return p.btts;
    case "homeFav": return lift(p.home);
    case "drawEven": return p.draw;
    case "goalAt00": return p.more;
    case "noMoreGoals": return 1 - p.more;
  }
  return 1 - p.draw;
}
/** Dopo il primo gol, segnato al minuto t: quante volte finisce comunque in parità (gol della casa, gol dell'ospite). */
export const drawAfterGoal = (g: { lh: number; la: number }, t: number) => ({
  h: liveProbabilities(g.lh, g.la, { min: t, h: 1, a: 0 }).draw, a: liveProbabilities(g.lh, g.la, { min: t, h: 0, a: 1 }).draw,
});
/** La stima regge per questa giocata? Con le sole quote 1X2 solo le giocate sull'esito. */
export const playJudge = (id: PlayId, src: GoalSrc) => src === "quote" || (src === "quote1x2" && ["layDrawPre", "homeFav", "drawEven"].includes(id));

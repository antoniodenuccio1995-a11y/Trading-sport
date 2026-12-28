// Strategie: cosa succede nel passato a chi ripete sempre la stessa giocata.
// Prima della partita: rendimento con le quote di chiusura dell'archivio (bookmaker o Betfair).
// In diretta: l'archivio non ha le quote live, quindi si misura quante volte la giocata è vincente
// e si ricava la quota di pareggio (sotto o sopra la quale, in media, si perde).
// Ogni trade vale 1 di rischio (back: puntata 1; lay: responsabilità 1) e si tiene fino alla fine.
import { played, type Match } from "../data/types";
import { goalTimes } from "./minutes";

export type StratId = "over25" | "under25" | "layDrawPre" | "homeFav" | "drawEven" | "layDrawLive" | "goalAt00" | "noMoreGoals";
export type Side = "back" | "lay";
export type FavBand = "all" | "strong" | "mid" | "even";

export interface StratDef {
  id: StratId; kind: "pre" | "live"; side: Side; name: string; short: string;
  /** minuto di entrata predefinito (solo diretta) */
  minute?: number;
  /** quota usata (solo prima della partita) e se è di un exchange (commissione sulle vincite) */
  oddsLabel?: string; exchange?: boolean;
}

export const STRATS: StratDef[] = [
  { id: "over25", kind: "pre", side: "back", name: "Over 2,5 prima della partita", short: "Back Over 2,5", oddsLabel: "media bookmaker in chiusura", exchange: false },
  { id: "under25", kind: "pre", side: "back", name: "Under 2,5 prima della partita", short: "Back Under 2,5", oddsLabel: "media bookmaker in chiusura", exchange: false },
  { id: "layDrawPre", kind: "pre", side: "lay", name: "Lay del pareggio prima della partita", short: "Lay X", oddsLabel: "Betfair Exchange in chiusura (dal 2024/25)", exchange: true },
  { id: "homeFav", kind: "pre", side: "back", name: "Favorita in casa", short: "Back 1 a quota fino a 1,80", oddsLabel: "media bookmaker in chiusura", exchange: false },
  { id: "drawEven", kind: "pre", side: "back", name: "Pareggio nelle partite equilibrate", short: "Back X con 1 e 2 da 2,30 in su", oddsLabel: "media bookmaker in chiusura", exchange: false },
  { id: "layDrawLive", kind: "live", side: "lay", name: "Lay del pareggio in diretta", short: "Lay X con il punteggio in parità", minute: 65 },
  { id: "goalAt00", kind: "live", side: "back", name: "Gol nel finale sullo 0-0", short: "Back Over 0,5 sullo 0-0", minute: 60 },
  { id: "noMoreGoals", kind: "live", side: "back", name: "Nessun altro gol", short: "Back Under della linea successiva", minute: 70 },
];

export interface Filters {
  league: string | "all";
  /** quota più bassa tra 1 e 2 alla chiusura: favorita netta ≤ 1,60, media 1,61–2,20, equilibrata oltre 2,20 */
  fav: FavBand;
  /** minuto di entrata (diretta) */
  minute: number;
  /** solo 0-0 al minuto di entrata (lay del pareggio in diretta) */
  onlyNil: boolean;
  /** commissione dell'exchange sulle vincite, in % */
  commission: number;
}

export const favOdds = (m: Match) => {
  const h = m.ch ?? m.oh, a = m.ca ?? m.oa;
  return h && a ? Math.min(h, a) : null;
};
export function inBand(m: Match, b: FavBand) {
  if (b === "all") return true;
  const f = favOdds(m);
  if (f === null) return false;
  return b === "strong" ? f <= 1.6 : b === "mid" ? f > 1.6 && f <= 2.2 : f > 2.2;
}

/** Profitto di un trade con 1 di rischio. Back: puntata 1. Lay: responsabilità 1, quindi puntata 1/(quota−1). */
export function unitProfit(side: Side, odds: number, win: boolean, commission: number) {
  const k = 1 - commission / 100;
  if (side === "back") return win ? (odds - 1) * k : -1;
  return win ? k / (odds - 1) : -1;
}

/** Quota alla quale la giocata va in pari, se vince con probabilità p. Back: serve una quota più alta; lay: più bassa. */
export function breakEven(side: Side, p: number, commission: number): number | null {
  const k = 1 - commission / 100;
  if (p <= 0 || p >= 1) return null;
  return side === "back" ? 1 + (1 - p) / (p * k) : 1 + (p * k) / (1 - p);
}

/** Rendimento medio sul rischio (in %) alla quota scritta da chi gioca, se vince con probabilità p. */
export function roiAt(side: Side, odds: number, p: number, commission: number) {
  return 100 * (p * unitProfit(side, odds, true, commission) - (1 - p));
}

interface Entry { m: Match; win: boolean; odds: number | null }

/** Dove si entra e se la giocata è vincente (null = non si entra o il dato manca). */
export function entry(def: StratDef, m: Match, f: Filters): Entry | null {
  if (!played(m) || (f.league !== "all" && m.lg !== f.league) || !inBand(m, f.fav)) return null;
  const fh = m.fh!, fa = m.fa!, tot = fh + fa;
  switch (def.id) {
    case "over25": return m.co && m.co > 1 ? { m, win: tot >= 3, odds: m.co } : null;
    case "under25": return m.cu && m.cu > 1 ? { m, win: tot <= 2, odds: m.cu } : null;
    case "layDrawPre": return m.bd && m.bd > 1 ? { m, win: fh !== fa, odds: m.bd } : null;
    case "homeFav": return m.ch && m.ch > 1 && m.ch <= 1.8 ? { m, win: fh > fa, odds: m.ch } : null;
    case "drawEven": return m.cd && m.cd > 1 && m.ch && m.ca && m.ch >= 2.3 && m.ca >= 2.3 ? { m, win: fh === fa, odds: m.cd } : null;
  }
  // in diretta: punteggio al minuto di entrata (i gol del 1° tempo, recuperi compresi, sono tutti prima)
  const g = goalTimes(m);
  if (!g) return null;
  const before = g.filter((x) => x.half === 1 || x.min <= f.minute), after = g.length - before.length;
  switch (def.id) {
    case "goalAt00": return before.length === 0 ? { m, win: after > 0, odds: null } : null;
    case "noMoreGoals": return { m, win: after === 0, odds: null };
    case "layDrawLive": {
      // serve sapere chi ha segnato: senza la squadra dei gol il punteggio non è noto
      const sc = before.length ? before[before.length - 1].score : [0, 0];
      if (!sc || sc[0] !== sc[1] || (f.onlyNil && sc[0] !== 0)) return null;
      return { m, win: fh !== fa, odds: null };
    }
  }
  return null;
}

export type Trust = "few" | "noise" | "clear";
export interface SeasonRow { season: string; n: number; win: number; roi: number | null }
export interface StratResult {
  def: StratDef; n: number; wins: number;
  /** quota media delle entrate (prima della partita) */
  avgOdds: number | null;
  /** rendimento sul rischio in % e margine d'errore (±, circa 95%) */
  roi: number | null; roiMargin: number | null;
  /** profitto totale e calo massimo, in unità di rischio */
  units: number | null; maxDD: number | null;
  /** serie più lunga di trade perdenti di fila */
  lossRun: number;
  /** diretta: probabilità di vincita, quota di pareggio e sua forchetta */
  p: number; pLow: number; pHigh: number;
  be: number | null; beLow: number | null; beHigh: number | null;
  /** diretta: si arriva almeno a un altro gol dopo l'entrata (lay del pareggio) */
  goalAfter: number | null;
  /** prima e seconda metà delle entrate in ordine di data: la percentuale (diretta) o il rendimento (prima) restano simili? */
  halves: [number | null, number | null];
  seasons: SeasonRow[];
  trust: Trust;
  /** partite considerate (con i dati necessari), per dire su cosa si basa */
  base: number;
}

export const MIN_N = 150;

export function runStrategy(def: StratDef, matches: Match[], f: Filters): StratResult {
  const es: Entry[] = [];
  let base = 0, goalAfter = 0;
  for (const m of matches) {
    if (def.kind === "live" && played(m) && (f.league === "all" || m.lg === f.league) && goalTimes(m)) base++;
    const e = entry(def, m, f);
    if (!e) continue;
    es.push(e);
    if (def.id === "layDrawLive") {
      const g = goalTimes(m)!;
      if (g.some((x) => x.half === 2 && x.min > f.minute)) goalAfter++;
    }
  }
  if (def.kind === "pre") base = matches.filter((m) => played(m) && (f.league === "all" || m.lg === f.league)).length;
  const n = es.length, wins = es.filter((e) => e.win).length;
  let lossRun = 0;
  for (let k = 0, cur = 0; k < n; k++) { cur = es[k].win ? 0 : cur + 1; lossRun = Math.max(lossRun, cur); }
  const p = n ? wins / n : 0, se = n ? Math.sqrt((p * (1 - p)) / n) : 0;
  const pLow = Math.max(0, p - 1.96 * se), pHigh = Math.min(1, p + 1.96 * se);
  const c = def.kind === "live" || def.exchange ? f.commission : 0;
  const half = Math.floor(n / 2);

  let roi: number | null = null, roiMargin: number | null = null, units: number | null = null, maxDD: number | null = null, avgOdds: number | null = null;
  let halves: [number | null, number | null] = [null, null];
  const bySeason = new Map<string, Entry[]>();
  for (const e of es) (bySeason.get(e.m.s) ?? bySeason.set(e.m.s, []).get(e.m.s)!).push(e);

  const prof = (e: Entry) => unitProfit(def.side, e.odds!, e.win, c);
  const roiOf = (l: Entry[]) => (l.length ? (100 * l.reduce((s, e) => s + prof(e), 0)) / l.length : null);
  if (def.kind === "pre" && n) {
    const ps = es.map(prof), mean = ps.reduce((a, b) => a + b, 0) / n;
    const sd = Math.sqrt(ps.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, n - 1));
    roi = 100 * mean; roiMargin = (100 * 1.96 * sd) / Math.sqrt(n);
    let run = 0, peak = 0, dd = 0;
    for (const x of ps) { run += x; peak = Math.max(peak, run); dd = Math.max(dd, peak - run); }
    units = run; maxDD = dd;
    avgOdds = es.reduce((s, e) => s + e.odds!, 0) / n;
    halves = [roiOf(es.slice(0, half)), roiOf(es.slice(half))];
  } else if (n) {
    const pr = (l: Entry[]) => (l.length ? (100 * l.filter((e) => e.win).length) / l.length : null);
    halves = [pr(es.slice(0, half)), pr(es.slice(half))];
  }
  const seasons: SeasonRow[] = [...bySeason.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([season, l]) => ({
    season, n: l.length, win: (100 * l.filter((e) => e.win).length) / l.length, roi: def.kind === "pre" ? roiOf(l) : null,
  }));

  const be = n ? breakEven(def.side, p, c) : null;
  // forchetta della quota di pareggio: con la probabilità più bassa e più alta compatibili con i dati
  const b1 = n ? breakEven(def.side, pLow, c) : null, b2 = n ? breakEven(def.side, pHigh, c) : null;
  const beLow = b1 === null || b2 === null ? null : Math.min(b1, b2), beHigh = b1 === null || b2 === null ? null : Math.max(b1, b2);

  const trust: Trust = n < MIN_N ? "few" : def.kind === "pre" ? (Math.abs(roi!) > roiMargin! ? "clear" : "noise") : "clear";
  return {
    def, n, wins, avgOdds, roi, roiMargin, units, maxDD, lossRun, p, pLow, pHigh, be, beLow, beHigh,
    goalAfter: def.id === "layDrawLive" && n ? goalAfter / n : null, halves, seasons, trust, base,
  };
}

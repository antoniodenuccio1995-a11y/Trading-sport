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
  /** strategie fisse con il loro nome; quelle scritte da chi gioca hanno un id "mia-…" e la regola */
  id: StratId | `mia-${string}`; rule?: Rule; kind: "pre" | "live"; side: Side; name: string; short: string;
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

/** Strategia scritta da chi gioca: quando si entra, in che situazione, cosa si gioca. */
export type ScoreCond = "any" | "level" | "nil" | "favLead" | "favBehind" | "homeLead" | "awayLead";
export type Market = "1" | "X" | "2" | "fav" | "dog" | "over" | "under" | "more" | "none";
export interface Rule {
  id: string; name: string;
  when: "pre" | "live";
  /** minuto di entrata (diretta, 46–89: lo stato al minuto conta tutto il primo tempo) */
  minute: number;
  score: ScoreCond;
  /** favorita: da che parte gioca e fascia della sua quota in chiusura (null = nessun limite) */
  favSide: "any" | "h" | "a"; favMin: number | null; favMax: number | null;
  league: string | "all";
  side: Side; market: Market;
  /** linea dei gol per Over/Under (0,5 … 4,5) */
  line: number;
  /** stima di probabilità di chi gioca, in % (resta separata dai numeri del passato) */
  myP?: number | null;
  /** ora dell'ultima modifica (ms): mette d'accordo i dispositivi con lo stesso account */
  upd?: number;
}

export const SCORE_LABEL: Record<ScoreCond, string> = {
  any: "qualsiasi punteggio", level: "punteggio in parità", nil: "0-0", favLead: "favorita in vantaggio", favBehind: "favorita in svantaggio",
  homeLead: "casa in vantaggio", awayLead: "ospite in vantaggio",
};
const line = (x: number) => String(x).replace(".", ",");
export const marketLabel = (r: Pick<Rule, "market" | "line">) => ({
  "1": "1 (casa)", X: "X (pareggio)", "2": "2 (ospite)", fav: "la favorita", dog: "la sfavorita",
  over: `Over ${line(r.line)}`, under: `Under ${line(r.line)}`, more: "almeno un altro gol", none: "nessun altro gol",
}[r.market]);

/** Quota di chiusura dell'archivio per la giocata prima del via (null = l'archivio non l'ha: si misura solo la frequenza). */
function ruleOdds(r: Rule, m: Match, favH: boolean): number | null {
  const pick = (k: "1" | "X" | "2") => (r.side === "back" ? { "1": m.ch, X: m.cd, "2": m.ca }[k] : { "1": m.bh, X: m.bd, "2": m.ba }[k]) ?? null;
  switch (r.market) {
    case "1": case "X": case "2": return pick(r.market);
    case "fav": return pick(favH ? "1" : "2");
    case "dog": return pick(favH ? "2" : "1");
    case "over": return r.side === "back" && r.line === 2.5 ? m.co : null;
    case "under": return r.side === "back" && r.line === 2.5 ? m.cu : null;
  }
  return null;
}
/** Prima del via con quote nell'archivio: si misura il rendimento; altrimenti solo la frequenza. */
export const ruleHasOdds = (r: Rule) => r.when === "pre" && (["1", "X", "2", "fav", "dog"].includes(r.market) || (r.side === "back" && r.line === 2.5 && (r.market === "over" || r.market === "under")));

export function ruleDef(r: Rule): StratDef {
  const roi = ruleHasOdds(r), bf = roi && r.side === "lay";
  return {
    id: `mia-${r.id}`, rule: r, kind: roi ? "pre" : "live", side: r.side, name: r.name || "La mia strategia",
    short: `${r.side === "back" ? "Back" : "Lay"} ${marketLabel(r)}${r.when === "live" ? `, ${SCORE_LABEL[r.score]}` : ""}`,
    minute: r.when === "live" ? r.minute : undefined,
    oddsLabel: roi ? (bf ? "Betfair Exchange in chiusura (dal 2024/25)" : "media bookmaker in chiusura") : undefined, exchange: bf,
  };
}

function ruleEntry(r: Rule, m: Match): Entry | null {
  if (r.league !== "all" && m.lg !== r.league) return null;
  const h = m.ch ?? m.oh, a = m.ca ?? m.oa;
  const needFav = r.favSide !== "any" || r.favMin !== null || r.favMax !== null || ["fav", "dog", "favLead", "favBehind"].includes(r.market) || r.score === "favLead" || r.score === "favBehind";
  if (needFav && (!h || !a)) return null;
  const favH = !!h && !!a && h <= a, fo = h && a ? Math.min(h, a) : null;
  if (r.favSide === "h" && !favH) return null;
  if (r.favSide === "a" && favH) return null;
  if (r.favMin !== null && (fo === null || fo < r.favMin)) return null;
  if (r.favMax !== null && (fo === null || fo > r.favMax)) return null;
  const fh = m.fh!, fa = m.fa!;
  // stato al minuto di entrata (prima del via: 0-0)
  let sh = 0, sa = 0, before = 0;
  if (r.when === "live") {
    const g = goalTimes(m);
    if (!g) return null;
    const pre = g.filter((x) => x.half === 1 || x.min <= r.minute);
    before = pre.length;
    // il punteggio serve solo se la condizione lo chiede (senza la squadra dei gol non è noto)
    const sc = before ? pre[before - 1].score : [0, 0] as [number, number];
    if (sc) [sh, sa] = sc;
    else if (r.score !== "any" && r.score !== "nil") return null;
  }
  const lead = sh - sa, favLead = favH ? lead : -lead;
  const ok = { any: true, level: lead === 0, nil: before === 0, favLead: favLead > 0, favBehind: favLead < 0, homeLead: lead > 0, awayLead: lead < 0 }[r.score];
  if (!ok) return null;
  const res = fh - fa, tot = fh + fa;
  const happened = {
    "1": res > 0, X: res === 0, "2": res < 0, fav: favH ? res > 0 : res < 0, dog: favH ? res < 0 : res > 0,
    over: tot > r.line, under: tot < r.line, more: tot > before, none: tot === before,
  }[r.market];
  const odds = ruleHasOdds(r) ? ruleOdds(r, m, favH) : null;
  if (ruleHasOdds(r) && !(odds && odds > 1)) return null;
  return { m, win: r.side === "back" ? happened : !happened, odds };
}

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
  if (!played(m)) return null;
  if (def.rule) return ruleEntry(def.rule, m);
  if ((f.league !== "all" && m.lg !== f.league) || !inBand(m, f.fav)) return null;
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
    const lg = def.rule ? def.rule.league : f.league;
    if (def.kind === "live" && played(m) && (lg === "all" || m.lg === lg) && (def.rule?.when === "pre" || goalTimes(m))) base++;
    const e = entry(def, m, f);
    if (!e) continue;
    es.push(e);
    if (def.id === "layDrawLive") {
      const g = goalTimes(m)!;
      if (g.some((x) => x.half === 2 && x.min > f.minute)) goalAfter++;
    }
  }
  if (def.kind === "pre") { const lg = def.rule ? def.rule.league : f.league; base = matches.filter((m) => played(m) && (lg === "all" || m.lg === lg)).length; }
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

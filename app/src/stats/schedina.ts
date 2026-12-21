// Calcolatore di schedina come sui bookmaker: solo puntate a favore (niente bancate) e una giocata per partita,
// semplice o combo (più condizioni sulla stessa partita, con una sola quota). Probabilità di vincita (modello di
// Poisson), quota equa, quota totale inserita da chi gioca, value, peso dei margini. Funzioni pure, verificate in tests/schedina.test.ts.
import type { Match } from "../data/types";
import { compatible, implies, market, modelOf, prob, settle, type MatchModel } from "./markets";
import type { Forecast } from "./poisson";

export { pickLabel } from "./markets";

/** Probabilità del modello che escano insieme le giocate (della stessa partita). */
export function modelProb(evs: string | string[], fc: Forecast | MatchModel): number | null {
  const m = "halves" in fc ? modelOf(fc) : fc;
  return prob(typeof evs === "string" ? [evs] : evs, m);
}

/** Esito di una giocata a partita giocata: true uscita, false no, null se non si sa. */
export const outcome = (evs: string | string[], m: Pick<Match, "fh" | "fa" | "hh" | "ha">) => settle(typeof evs === "string" ? [evs] : evs, m);

export interface Leg {
  matchId?: number | null;
  /** giocate sulla stessa partita (una = semplice, più = combo); vuoto per le giocate scritte a mano */
  evs?: string[] | null;
  /** probabilità 0–1 (del modello o scritta a mano); null = non nota */
  p: number | null;
  /** quota decimale offerta (per una combo, la quota della combo); null = non scritta */
  odd: number | null;
  /** margine del mercato da cui viene la quota (0,05 = 5%), se noto */
  margin?: number | null;
}
export interface Combo {
  /** partite (una giocata per partita) */
  n: number;
  /** probabilità che la schedina sia vincente, secondo le probabilità delle giocate */
  p: number | null;
  /** quota equa = 1 / p */
  fair: number | null;
  /** quota offerta = prodotto delle quote */
  odd: number | null;
  /** probabilità implicita nella quota offerta (margini compresi) */
  implied: number | null;
  /** valore atteso per 1 € giocato (−0,22 = in media tornano 0,78 €) */
  ev: number | null;
  /** tutte giuste, una sola partita sbagliata, due o più sbagliate */
  dist: { all: number; one: number; more: number } | null;
  /** parte della vincita che se ne va nei margini dei bookmaker (0–1), se tutti i margini sono noti */
  marginCost: number | null;
  /** giocate combo (più condizioni sulla stessa partita) */
  combos: number;
  /** partite presenti più di una volta (sui bookmaker non si può) */
  dupes: number;
  missingP: number; missingOdd: number;
}

const valid = (x: number | null | undefined, lo: number, hi: number) => typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi;

/** Il conto della schedina. */
export function combine(legs: Leg[]): Combo {
  const n = legs.length;
  const ps = legs.map((l) => (valid(l.p, 0, 1) ? l.p! : null));
  const missingP = ps.filter((x) => x === null).length;
  const oddsOk = legs.map((l) => (valid(l.odd, 1.01, 1e6) ? l.odd! : null));
  const missingOdd = oddsOk.filter((x) => x === null).length;
  const p = n && !missingP ? ps.reduce((a, b) => a! * b!, 1)! : null;
  const odd = n && !missingOdd ? oddsOk.reduce((a, b) => a! * b!, 1)! : null;
  let dist: Combo["dist"] = null;
  if (n && !missingP) {
    // quante partite sbagliate: distribuzione con probabilità diverse per ogni partita
    let k = [1];
    for (const q of ps) {
      const next = new Array(k.length + 1).fill(0);
      k.forEach((x, i) => { next[i] += x * q!; next[i + 1] += x * (1 - q!); });
      k = next;
    }
    dist = { all: k[0], one: k[1] ?? 0, more: Math.max(0, 1 - k[0] - (k[1] ?? 0)) };
  }
  const margins = legs.map((l) => (valid(l.margin, 0, 1) ? l.margin! : null));
  const marginCost = n && !missingOdd && margins.every((x) => x !== null) ? 1 - margins.reduce((a, m) => a / (1 + m!), 1) : null;
  const ids = legs.map((l) => l.matchId).filter((x): x is number => x != null);
  return {
    n, p, fair: p ? 1 / p : null, odd, implied: odd ? 1 / odd : null,
    ev: p !== null && odd !== null ? p * odd - 1 : null, dist, marginCost,
    combos: legs.filter((l) => (l.evs?.length ?? 0) > 1).length, dupes: ids.length - new Set(ids).size, missingP, missingOdd,
  };
}

export interface Reading { tone: "info" | "value" | "warn" | "good"; text: string }
const pct = (x: number) => (x < 0.01 && x > 0 ? "meno dell'1%" : `${Math.round(x * 100)}%`);
const dec = (x: number, d = 2) => x.toFixed(d).replace(".", ",");
const signed = (x: number) => { const r = Math.round(x * 100); return r === 0 ? "0%" : `${r < 0 ? "−" : "+"}${Math.abs(r)}%`; };
/** "circa 1 volta su N" leggibile (N arrotondato in modo sensato). */
export function oneIn(p: number): string {
  if (!(p > 0)) return "mai, con queste probabilità";
  const n = 1 / p;
  if (n >= 1e6) return "meno di 1 volta su un milione";
  if (n < 1.05) return "quasi sempre";
  if (n < 10) return `circa 1 volta su ${dec(n, 1).replace(",0", "")}`;
  if (n < 100) return `circa 1 volta su ${Math.round(n)}`;
  return `circa 1 volta su ${Math.round(n / 10) * 10}`;
}

/** Letture brevi del riepilogo (le usano la pagina e il capitano): poche, sportive, prima il numero. */
export function readings(c: Combo): Reading[] {
  const out: Reading[] = [];
  if (!c.n) return [{ tone: "info", text: "Schedina vuota: aggiungi le giocate da una partita (tasto +) o a mano." }];
  if (c.p === null && c.missingP) out.push({ tone: "info", text: `Manca la probabilità di ${c.missingP === 1 ? "una giocata" : `${c.missingP} giocate`}: inseriscila per vedere la probabilità di vincita.` });
  if (c.missingOdd) out.push({ tone: "info", text: `Inserisci ${c.missingOdd === 1 ? "la quota mancante" : `le ${c.missingOdd} quote mancanti`} del tuo bookmaker per vedere quota totale, vincita e value.` });
  else if (c.ev !== null) out.push(c.ev < 0
    ? { tone: "info", text: `Value ${signed(c.ev)}: le tue quote pagano meno di quanto stimano i dati.` }
    : { tone: "info", text: `Value ${signed(c.ev)}: le tue quote pagano più di quanto stimano i dati. Quando stima e mercato sono lontani, di solito ha ragione il mercato.` });
  if (c.dupes) out.push({ tone: "warn", text: "La stessa partita compare due volte: sui bookmaker non si può, usa una combo." });
  return out;
}

// ---------- Giocata per giocata: valore, statistiche, punto debole ----------

/** Valore di una giocata secondo il modello: p × quota − 1 (+0,08 = quota offerta sopra l'equa dell'8%). */
export function legValue(p: number | null | undefined, odd: number | null | undefined): number | null {
  return valid(p, 0, 1) && p! > 0 && valid(odd, 1, 1e6) ? p! * odd! - 1 : null;
}

export interface Freq { hit: number; n: number }
/** Quante volte è successo in stagione, prima della partita: la squadra di casa nelle sue gare in casa e
 * l'ospite nelle sue gare fuori; p = media delle due frequenze (come nella lista partite). */
export interface LegStats { home: Freq; away: Freq; p: number | null }
export function legStats(evs: string | string[], m: Pick<Match, "h" | "a" | "s" | "d">, league: Match[]): LegStats {
  const list = typeof evs === "string" ? [evs] : evs;
  const count = (games: Match[]): Freq => {
    let hit = 0, n = 0;
    for (const x of games) { const r = settle(list, x); if (r === null) continue; n++; if (r) hit++; }
    return { hit, n };
  };
  const before = league.filter((x) => x.s === m.s && x.d < m.d && x.fh !== null && x.fa !== null);
  const home = count(before.filter((x) => x.h === m.h)), away = count(before.filter((x) => x.a === m.a));
  return { home, away, p: home.n && away.n ? (home.hit / home.n + away.hit / away.n) / 2 : null };
}

export interface LegCheck {
  value: number | null;
  /** il conto senza questa giocata */
  without: { p: number | null; odd: number | null };
}
export interface Analysis { combo: Combo; legs: LegCheck[]; weak: number | null }
/** Il conto, più per ogni giocata il valore e il conto senza di lei; il punto debole è la giocata che, tolta, fa salire di più la probabilità. */
export function analyze(legs: Leg[]): Analysis {
  const combo = combine(legs);
  const checks = legs.map((l, i) => {
    const rest = combine(legs.filter((_, k) => k !== i));
    return { value: legValue(l.p, l.odd), without: { p: rest.p, odd: rest.odd } };
  });
  let weak: number | null = null;
  if (combo.p !== null && combo.n >= 2) {
    checks.forEach((c, i) => { if (c.without.p !== null && (weak === null || c.without.p > checks[weak].without.p!)) weak = i; });
  }
  return { combo, legs: checks, weak };
}

/** Lettura giocata per giocata: solo la partita più a rischio (quella che, tolta, fa salire di più la probabilità). */
export function legReadings(a: Analysis, legs: (Leg & { name: string })[], _stats: (LegStats | null)[]): Reading[] {
  const c = a.combo;
  if (a.weak === null || c.p === null) return [];
  const w = legs[a.weak], wo = a.legs[a.weak].without;
  return [{ tone: "info", text: `Più a rischio: ${w.name}${w.p !== null ? ` (${pct(w.p)})` : ""}. Senza, la probabilità di vincita passa da ${pct(c.p)} a ${pct(wo.p!)}.` }];
}

/**
 * Una giocata nuova sulla stessa partita. Si guarda la logica delle giocate, non le probabilità:
 * - impossible: non può uscire insieme alle altre (es. "1" e "X");
 * - redundant: è già compresa nelle altre (es. "1X" quando c'è "1");
 * - replaces: giocate già presenti che con la nuova non servono più (es. "1X" quando si aggiunge "1"): vanno tolte.
 */
export function addToCombo(evs: string[], ev: string, m: MatchModel): { p: number | null; impossible: boolean; redundant: boolean; replaces: string[] } {
  if (!market(ev)) return { p: null, impossible: false, redundant: false, replaces: [] };
  if (!compatible([...evs, ev])) return { p: 0, impossible: true, redundant: false, replaces: [] };
  if (evs.length && implies(evs, ev)) return { p: prob(evs, m), impossible: false, redundant: true, replaces: [] };
  let keep = [...evs];
  const replaces: string[] = [];
  for (const e of evs) {
    const rest = keep.filter((x) => x !== e);
    if (implies([...rest, ev], e)) { keep = rest; replaces.push(e); }
  }
  return { p: prob([...keep, ev], m), impossible: false, redundant: false, replaces };
}

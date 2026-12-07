// Calcolatore di schedina: probabilità che entrino tutte le scelte (dal modello di Poisson), quota equa,
// quota offerta, valore atteso e peso dei margini dei bookmaker. Funzioni pure, verificate in tests/schedina.test.ts.
// Scelte della stessa partita: se sono sul risultato finale si calcola la probabilità esatta che escano insieme
// dalla tabella dei risultati esatti del modello; altrimenti si moltiplicano e si segnala che è un'approssimazione.
import type { Match } from "../data/types";
import { matrix, type Forecast } from "./poisson";

export type Ev = "1" | "X" | "2" | "1X" | "X2" | "12" | "o15" | "u15" | "o25" | "u25" | "o35" | "u35" | "gg" | "ng" | "ht05" | "ht15" | "h2goal";
export const EVS: Ev[] = ["1", "X", "2", "1X", "X2", "12", "o15", "u15", "o25", "u25", "o35", "u35", "gg", "ng", "ht05", "ht15", "h2goal"];
export const EV_LABEL: Record<Ev, string> = {
  "1": "1", X: "X", "2": "2", "1X": "1X", X2: "X2", "12": "12",
  o15: "Over 1,5", u15: "Under 1,5", o25: "Over 2,5", u25: "Under 2,5", o35: "Over 3,5", u35: "Under 3,5",
  gg: "Goal (GG)", ng: "No Goal (NG)", ht05: "Gol nel 1° tempo", ht15: "Over 1,5 nel 1° tempo", h2goal: "Gol nel 2° tempo",
};

/** L'evento esce con il risultato finale i–j (i gol in casa, j fuori)? null per gli eventi di un tempo solo. */
export function hitFT(ev: Ev, i: number, j: number): boolean | null {
  const t = i + j;
  switch (ev) {
    case "1": return i > j;
    case "X": return i === j;
    case "2": return i < j;
    case "1X": return i >= j;
    case "X2": return i <= j;
    case "12": return i !== j;
    case "o15": return t > 1;
    case "u15": return t <= 1;
    case "o25": return t > 2;
    case "u25": return t <= 2;
    case "o35": return t > 3;
    case "u35": return t <= 3;
    case "gg": return i > 0 && j > 0;
    case "ng": return i === 0 || j === 0;
    default: return null;
  }
}
export const isFT = (ev: Ev) => hitFT(ev, 0, 0) !== null;

/** Probabilità che più eventi sul risultato finale della stessa partita escano insieme (null se uno non è sul finale). */
export function jointFT(evs: Ev[], lh: number, la: number): number | null {
  if (!evs.length || !evs.every(isFT)) return null;
  let p = 0;
  matrix(lh, la).forEach((row, i) => row.forEach((q, j) => { if (evs.every((e) => hitFT(e, i, j))) p += q; }));
  return p;
}

/** Probabilità del modello per un evento della partita (la stessa della tabella "Previsione statistica"). */
export function modelProb(ev: Ev, fc: Forecast): number | null {
  if (ev === "ht05") return fc.ht05;
  if (ev === "ht15") return fc.ht15;
  if (ev === "h2goal") return fc.halves ? fc.halves.h2.goal : null;
  return jointFT([ev], fc.lh, fc.la);
}

/** Quota media dei bookmaker e margine del mercato, dove le fonti li danno (1X2 e Over/Under 2,5). */
export function marketOdds(ev: Ev, m: Pick<Match, "oh" | "od" | "oa" | "oo" | "ou" | "ch" | "cd" | "ca" | "co" | "cu">): { odd: number | null; margin: number | null } {
  const [h, d, a] = m.oh && m.od && m.oa ? [m.oh, m.od, m.oa] : m.ch && m.cd && m.ca ? [m.ch, m.cd, m.ca] : [null, null, null];
  const [o, u] = m.oo && m.ou ? [m.oo, m.ou] : m.co && m.cu ? [m.co, m.cu] : [null, null];
  const m1x2 = h && d && a ? 1 / h + 1 / d + 1 / a - 1 : null;
  const mou = o && u ? 1 / o + 1 / u - 1 : null;
  switch (ev) {
    case "1": return { odd: h, margin: m1x2 };
    case "X": return { odd: d, margin: m1x2 };
    case "2": return { odd: a, margin: m1x2 };
    case "o25": return { odd: o, margin: mou };
    case "u25": return { odd: u, margin: mou };
    default: return { odd: null, margin: null };
  }
}

/** Esito di una scelta a partita giocata: true uscita, false no, null se non si sa (non giocata o manca il 1° tempo). */
export function outcome(ev: Ev, m: Pick<Match, "fh" | "fa" | "hh" | "ha">): boolean | null {
  if (m.fh === null || m.fa === null) return null;
  const ft = hitFT(ev, m.fh, m.fa);
  if (ft !== null) return ft;
  if (m.hh === null || m.ha === null) return null;
  const h1 = m.hh + m.ha;
  if (ev === "ht05") return h1 > 0;
  if (ev === "ht15") return h1 > 1;
  return m.fh + m.fa - h1 > 0; // h2goal
}

export interface Leg {
  matchId?: number | null; ev?: Ev | null;
  /** probabilità 0–1 (del modello o scritta a mano); null = non nota */
  p: number | null;
  /** quota decimale offerta; null = non scritta */
  odd: number | null;
  /** margine del mercato da cui viene la quota (0,05 = 5%), se noto */
  margin?: number | null;
  /** gol attesi del modello, per le scelte sulla stessa partita */
  lh?: number | null; la?: number | null;
}
export interface Group { matchId: number | null; size: number; p: number | null; exact: boolean }
export interface Combo {
  n: number;
  /** partite diverse (le scelte della stessa partita contano una volta) */
  groups: Group[];
  /** probabilità che entri tutta, secondo le probabilità delle scelte */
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
  /** scelte sulla stessa partita: calcolate insieme (exact) o solo moltiplicate (approx) */
  sameMatch: { exact: number; approx: number };
  missingP: number; missingOdd: number;
}

const valid = (x: number | null | undefined, lo: number, hi: number) => typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi;

/** Il conto della schedina. */
export function combine(legs: Leg[]): Combo {
  const byMatch = new Map<number, Leg[]>();
  const groups: Group[] = [];
  for (const l of legs) {
    if (l.matchId != null) (byMatch.get(l.matchId) ?? byMatch.set(l.matchId, []).get(l.matchId)!).push(l);
    else groups.push({ matchId: null, size: 1, p: valid(l.p, 0, 1) ? l.p : null, exact: true });
  }
  const sameMatch = { exact: 0, approx: 0 };
  for (const [id, ls] of byMatch) {
    if (ls.length === 1) { groups.push({ matchId: id, size: 1, p: valid(ls[0].p, 0, 1) ? ls[0].p : null, exact: true }); continue; }
    const evs = ls.map((l) => l.ev).filter((e): e is Ev => !!e);
    const lh = ls.find((l) => valid(l.lh, 0, 20))?.lh, la = ls.find((l) => valid(l.la, 0, 20))?.la;
    const joint = evs.length === ls.length && lh != null && la != null ? jointFT(evs, lh, la) : null;
    if (joint !== null) { sameMatch.exact++; groups.push({ matchId: id, size: ls.length, p: joint, exact: true }); continue; }
    sameMatch.approx++;
    const ps = ls.map((l) => (valid(l.p, 0, 1) ? l.p! : null));
    groups.push({ matchId: id, size: ls.length, p: ps.every((x) => x !== null) ? ps.reduce((a, b) => a! * b!, 1)! : null, exact: false });
  }
  const n = legs.length;
  const missingP = groups.filter((g) => g.p === null).length;
  const oddsOk = legs.map((l) => (valid(l.odd, 1, 1e6) ? l.odd! : null));
  const missingOdd = oddsOk.filter((x) => x === null).length;
  const p = n && !missingP ? groups.reduce((a, g) => a * g.p!, 1) : null;
  const odd = n && !missingOdd ? oddsOk.reduce((a, b) => a! * b!, 1)! : null;
  let dist: Combo["dist"] = null;
  if (n && !missingP) {
    // quante partite sbagliate: distribuzione con probabilità diverse per ogni partita
    let k = [1];
    for (const g of groups) {
      const next = new Array(k.length + 1).fill(0);
      k.forEach((q, i) => { next[i] += q * g.p!; next[i + 1] += q * (1 - g.p!); });
      k = next;
    }
    dist = { all: k[0], one: k[1] ?? 0, more: Math.max(0, 1 - k[0] - (k[1] ?? 0)) };
  }
  const margins = legs.map((l) => (valid(l.margin, 0, 1) ? l.margin! : null));
  const marginCost = n && !missingOdd && margins.every((x) => x !== null) ? 1 - margins.reduce((a, m) => a / (1 + m!), 1) : null;
  return {
    n, groups, p, fair: p ? 1 / p : null, odd, implied: odd ? 1 / odd : null,
    ev: p !== null && odd !== null ? p * odd - 1 : null, dist, marginCost, sameMatch, missingP, missingOdd,
  };
}

export interface Reading { tone: "info" | "value" | "warn" | "good"; text: string }
const pct = (x: number) => (x < 0.01 && x > 0 ? "meno dell'1%" : `${Math.round(x * 100)}%`);
const dec = (x: number, d = 2) => x.toFixed(d).replace(".", ",");
const signed = (x: number) => { const r = Math.round(x * 100); return r === 0 ? "0%" : `${r < 0 ? "−" : "+"}${Math.abs(r)}%`; };
/** "circa 1 volta su N" leggibile (N arrotondato in modo sensato). */
export function oneIn(p: number): string {
  const n = 1 / p;
  if (n < 1.05) return "quasi sempre";
  if (n < 10) return `circa 1 volta su ${dec(n, 1).replace(",0", "")}`;
  if (n < 100) return `circa 1 volta su ${Math.round(n)}`;
  return `circa 1 volta su ${Math.round(n / 10) * 10}`;
}

/** Letture brevi del conto, con tono misurato (le usano la pagina e il capitano). */
export function readings(c: Combo): Reading[] {
  const out: Reading[] = [];
  if (!c.n) return [{ tone: "info", text: "La schedina è vuota: aggiungi le scelte da una partita (tasto + nella previsione) o a mano." }];
  if (c.p !== null) {
    const games = c.groups.length;
    out.push({ tone: c.p < 0.1 ? "warn" : "info", text: `Con ${games === 1 ? "una partita" : `${games} partite`} la probabilità che entri tutta è ${pct(c.p)}: ${oneIn(c.p)}.` });
    if (c.dist && games >= 3 && c.dist.one > 0.25) out.push({ tone: "info", text: `Nel ${pct(c.dist.one)} dei casi salta per una partita sola: è il modo più comune di perderla.` });
  } else if (c.missingP) out.push({ tone: "info", text: `Manca la probabilità di ${c.missingP === 1 ? "una scelta" : `${c.missingP} scelte`}: il conto del modello non si può fare.` });
  if (c.marginCost !== null && c.n >= 2) out.push({ tone: c.marginCost > 0.15 ? "warn" : "info", text: `I margini dei bookmaker si moltiplicano: qui si mangiano circa il ${pct(c.marginCost)} della vincita.` });
  if (c.ev !== null) {
    if (c.ev < 0) out.push({ tone: "info", text: `Secondo il modello, su molte schedine così per 1 € ne tornerebbero in media ${dec(1 + c.ev)} € (${signed(c.ev)}).` });
    else out.push({ tone: "value", text: `Il modello la stima più del bookmaker (${signed(c.ev)}), ma il modello sbaglia e legge solo il passato: non è una certezza.` });
  }
  if (c.sameMatch.exact) out.push({ tone: "info", text: "Scelte sulla stessa partita: la probabilità l'ho calcolata insieme sul risultato esatto del modello. La quota di solito il bookmaker la dà a parte (combo): scrivi quella." });
  if (c.sameMatch.approx) out.push({ tone: "warn", text: "Scelte sulla stessa partita che non si possono calcolare insieme: la probabilità è solo un'approssimazione." });
  return out;
}

// ---------- Scelta per scelta: valore, statistiche, punto debole ----------

/** Valore di una scelta secondo il modello: p × quota − 1 (+0,08 = quota offerta sopra l'equa dell'8%). */
export function legValue(p: number | null | undefined, odd: number | null | undefined): number | null {
  return valid(p, 0, 1) && p! > 0 && valid(odd, 1, 1e6) ? p! * odd! - 1 : null;
}

export interface Freq { hit: number; n: number }
/** Quante volte è successo in stagione, prima della partita: la squadra di casa nelle sue gare in casa e
 * l'ospite nelle sue gare fuori; p = media delle due frequenze (come nella lista partite). */
export interface LegStats { home: Freq; away: Freq; p: number | null }
export function legStats(ev: Ev, m: Pick<Match, "h" | "a" | "s" | "d">, league: Match[]): LegStats {
  const count = (list: Match[]): Freq => {
    let hit = 0, n = 0;
    for (const x of list) { const r = outcome(ev, x); if (r === null) continue; n++; if (r) hit++; }
    return { hit, n };
  };
  const before = league.filter((x) => x.s === m.s && x.d < m.d && x.fh !== null && x.fa !== null);
  const home = count(before.filter((x) => x.h === m.h)), away = count(before.filter((x) => x.a === m.a));
  return { home, away, p: home.n && away.n ? (home.hit / home.n + away.hit / away.n) / 2 : null };
}

export interface LegCheck {
  value: number | null;
  /** il conto senza questa scelta */
  without: { p: number | null; odd: number | null };
}
export interface Analysis { combo: Combo; legs: LegCheck[]; weak: number | null }
/** Il conto, più per ogni scelta il valore e il conto senza di lei; il punto debole è la scelta che, tolta, fa salire di più la probabilità. */
export function analyze(legs: Leg[]): Analysis {
  const combo = combine(legs);
  const checks = legs.map((l, i) => {
    const rest = combine(legs.filter((_, k) => k !== i));
    return { value: legValue(l.p, l.odd), without: { p: rest.p, odd: rest.odd } };
  });
  let weak: number | null = null;
  if (combo.p !== null && combo.groups.length >= 2) {
    checks.forEach((c, i) => { if (c.without.p !== null && (weak === null || c.without.p > checks[weak].without.p!)) weak = i; });
  }
  return { combo, legs: checks, weak };
}

/** Letture scelta per scelta: punto debole, quote sotto o sopra l'equa, modello e statistiche in disaccordo. */
export function legReadings(a: Analysis, legs: (Leg & { name: string })[], stats: (LegStats | null)[]): Reading[] {
  const out: Reading[] = [];
  const c = a.combo;
  if (a.weak !== null && c.p !== null) {
    const w = legs[a.weak], wo = a.legs[a.weak].without;
    const odds = wo.odd !== null && c.odd !== null ? ` e la quota scende da ${dec(c.odd)} a ${dec(wo.odd)}` : "";
    out.push({ tone: "info", text: `Il punto debole è ${w.name}${w.p !== null ? ` (${pct(w.p)})` : ""}: senza, la probabilità sale dal ${pct(c.p)} al ${pct(wo.p!)}${odds}.` });
  }
  const low = legs.map((l, i) => ({ l, v: a.legs[i].value })).filter((x) => x.v !== null && x.v < -0.1).sort((x, y) => x.v! - y.v!);
  for (const { l } of low.slice(0, 2)) out.push({ tone: "warn", text: `${l.name}: la quota offerta (${dec(l.odd!)}) è sotto quella equa del modello (${dec(1 / l.p!)}).` });
  const high = legs.map((l, i) => ({ l, v: a.legs[i].value })).filter((x) => x.v !== null && x.v > 0.1).sort((x, y) => y.v! - x.v!);
  for (const { l, v } of high.slice(0, 1)) out.push({ tone: "info", text: `${l.name}: la quota è sopra quella equa del modello (${signed(v!)}). Il mercato la vede diversamente: chiediti perché prima di fidarti.` });
  const off = legs.map((l, i) => ({ l, s: stats[i] })).filter((x) => x.l.p !== null && x.s?.p != null && x.s.home.n + x.s.away.n >= 8 && Math.abs(x.l.p! - x.s.p!) >= 0.15);
  for (const { l, s } of off.slice(0, 2)) out.push({ tone: "warn", text: `${l.name}: modello e statistiche non vanno d'accordo (${pct(l.p!)} contro ${pct(s!.p!)} in stagione). Prudenza.` });
  return out;
}

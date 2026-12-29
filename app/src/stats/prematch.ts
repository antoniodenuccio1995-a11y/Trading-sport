// Prima del via (1.37): regole sui numeri della vigilia di chi gioca, la lista delle partite di un giorno che le
// rispettano (con il tetto di partite al giorno) e il controllo sul passato: nelle partite già giocate che avrebbero
// rispettato la regola, quante volte è uscito davvero quello che i filtri guardano.
// Solo dati prima della partita: modello della vigilia (lo stesso della scheda Pronostico), quote della favorita e
// numeri delle squadre nelle ultime partite in casa / in trasferta.
import { played, type Match } from "../data/types";
import { cleanHist, type HistFilter } from "../../../supabase/functions/ta-alerts/rules";
import { forecastFrom, type Forecast } from "./poisson";

/** Probabilità del modello della vigilia che si possono filtrare (in percentuale). */
export type PreProbKey = "ht05" | "o15" | "o25" | "o35" | "u25" | "btts" | "home" | "draw" | "away" | "fav";
export const PRE_PROB_LABEL: Record<PreProbKey, string> = {
  ht05: "Gol nel 1° tempo",
  o15: "Over 1,5",
  o25: "Over 2,5",
  o35: "Over 3,5",
  u25: "Under 2,5",
  btts: "Goal (segnano entrambe)",
  home: "Vince la casa",
  draw: "Pareggio",
  away: "Vince l'ospite",
  fav: "Vince la favorita",
};
/** Numeri delle squadre: quante delle ultime partite (in casa per chi gioca in casa, in trasferta per l'ospite). */
export type TeamKey = "o15" | "o25" | "u25" | "btts" | "ht05";
export const TEAM_LABEL: Record<TeamKey, string> = {
  o15: "Over 1,5", o25: "Over 2,5", u25: "Under 2,5", btts: "Goal (GG)", ht05: "Gol nel 1° tempo",
};
export type TeamWho = "h" | "a" | "both";
export const WHO_LABEL: Record<TeamWho, string> = { h: "Casa in casa", a: "Ospite in trasferta", both: "Tutte e due" };
/** Partite delle squadre considerate (le ultime, stesso campionato) e il minimo per decidere. */
export const TEAM_N = 10, TEAM_MIN = 5;
export const MAX_PRE = 10;

export interface PctFilter<K extends string> { k: K; min: number | null; max: number | null }
export interface TeamFilter extends PctFilter<TeamKey> { who: TeamWho }
export interface PreRule {
  id: string;
  name: string;
  on: boolean;
  /** codici dei campionati; vuoto = tutti */
  leagues: string[];
  probs: PctFilter<PreProbKey>[];
  team: TeamFilter[];
  /** quota della favorita (la più bassa tra 1 e 2), compresa; null = nessun limite */
  favMin: number | null;
  favMax: number | null;
  /** numeri del passato di una strategia (gli stessi degli avvisi in diretta); null = nessuno */
  hist: HistFilter | null;
  /** al massimo tante partite al giorno (le più forti); null = tutte */
  cap: number | null;
  /** ultimo controllo sul passato (vale solo se sig è quella dei filtri di adesso) */
  check: PreCheck | null;
}

export interface PreCheckEvent {
  k: PreProbKey;
  /** partite con il risultato noto (per il 1° tempo servono i gol all'intervallo) */
  n: number;
  /** stima media del modello sulle stesse partite (in %; null se il modello non le aveva) */
  est: number | null;
  /** volte in cui è uscito, in % */
  hit: number;
}
export interface PreCheck {
  sig: string;
  at: string;
  /** giorni controllati (giorni dal 1/1/1970), compresi */
  from: number; to: number;
  /** partite entrate nella lista nei giorni controllati, e giorni con almeno una partita */
  n: number; days: number;
  ev: PreCheckEvent[];
  /** il filtro sul passato di una strategia non entra nel controllo (ha già i suoi numeri) */
  noHist: boolean;
}

// ---------------------------------------------------------------------------
// Esiti e numeri
// ---------------------------------------------------------------------------
const hasHT = (m: Match) => m.hh !== null && m.ha !== null && m.hh <= m.fh! && m.ha <= m.fa!;

/** Quota 1 e 2 al via: chiusura, altrimenti l'ultima media, altrimenti Betfair. */
export const q1 = (m: Match) => m.ch ?? m.oh ?? m.bh, q2 = (m: Match) => m.ca ?? m.oa ?? m.ba;
/** Favorita secondo le quote (null se mancano o sono uguali). */
export function favOf(m: Match): "h" | "a" | null {
  const h = q1(m), a = q2(m);
  return !h || !a || h === a ? null : h < a ? "h" : "a";
}
const favOdds = (m: Match) => { const f = favOf(m); return f === "h" ? q1(m) : f === "a" ? q2(m) : null; };

/** È uscito? null se la partita non è finita o manca il dato (es. risultato all'intervallo). */
export function outcome(m: Match, k: PreProbKey): boolean | null {
  if (!played(m)) return null;
  const h = m.fh!, a = m.fa!, g = h + a;
  switch (k) {
    case "ht05": return hasHT(m) ? m.hh! + m.ha! > 0 : null;
    case "o15": return g > 1;
    case "o25": return g > 2;
    case "o35": return g > 3;
    case "u25": return g < 3;
    case "btts": return h > 0 && a > 0;
    case "home": return h > a;
    case "draw": return h === a;
    case "away": return a > h;
    case "fav": { const f = favOf(m); return f === null ? null : f === "h" ? h > a : a > h; }
  }
}

/** Probabilità del modello della vigilia per un filtro, in % (null se non si può dire). */
export function modelPct(fc: Forecast, k: PreProbKey, fav: "h" | "a" | null): number | null {
  const v = { ht05: fc.ht05, o15: fc.o15, o25: fc.o25, o35: fc.o35, u25: 1 - fc.o25, btts: fc.btts, home: fc.home, draw: fc.draw, away: fc.away,
    fav: fav === "h" ? fc.home : fav === "a" ? fc.away : null }[k];
  return v === null ? null : v * 100;
}

/** Percentuale delle partite in cui è uscito (null sotto TEAM_MIN partite con il dato). */
export function teamPct(list: Match[], k: TeamKey): { v: number; n: number } | null {
  let n = 0, y = 0;
  for (const m of list) { const o = outcome(m, k); if (o === null) continue; n++; if (o) y++; }
  return n < TEAM_MIN ? null : { v: (100 * y) / n, n };
}

// ---------------------------------------------------------------------------
// Indice per campionato: lo stesso modello di forecast() e le ultime partite delle squadre, senza rifiltrare
// l'archivio a ogni partita (il controllo sul passato ne guarda migliaia)
// ---------------------------------------------------------------------------
export interface PreIndex {
  fc(m: Match): Forecast | null;
  /** ultime n partite giocate prima di m, stesso campionato: della casa in casa (h) o dell'ospite in trasferta (a) */
  venue(m: Match, side: "h" | "a", n: number): Match[];
}
const lb = (l: Match[], day: number) => { let lo = 0, hi = l.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (l[mid].d < day) lo = mid + 1; else hi = mid; } return lo; };

/** `leagueOf(lg)` = tutte le partite del campionato in ordine di data (come leagueAll). */
export function preIndex(leagueOf: (lg: string) => Match[]): PreIndex {
  const lgs = new Map<string, { L: Match[]; H: Map<number, Match[]>; A: Map<number, Match[]> }>();
  const fcs = new Map<number, Forecast | null>();
  const get = (lg: string) => {
    let x = lgs.get(lg);
    if (!x) {
      const L = leagueOf(lg).filter((m) => m.lg === lg && played(m)), H = new Map<number, Match[]>(), A = new Map<number, Match[]>();
      for (const m of L) {
        (H.get(m.h) ?? H.set(m.h, []).get(m.h)!).push(m);
        (A.get(m.a) ?? A.set(m.a, []).get(m.a)!).push(m);
      }
      x = { L, H, A };
      lgs.set(lg, x);
    }
    return x;
  };
  const last = (l: Match[] | undefined, day: number, n: number) => { if (!l) return []; const k = lb(l, day); return l.slice(Math.max(0, k - n), k); };
  return {
    fc(m) {
      if (fcs.has(m.id)) return fcs.get(m.id)!;
      const x = get(m.lg);
      const f = forecastFrom(x.L.slice(lb(x.L, m.d - 365), lb(x.L, m.d)), last(x.H.get(m.h), m.d, 19), last(x.A.get(m.a), m.d, 19));
      fcs.set(m.id, f);
      return f;
    },
    venue(m, side, n) { const x = get(m.lg); return last(side === "h" ? x.H.get(m.h) : x.A.get(m.a), m.d, n); },
  };
}

// ---------------------------------------------------------------------------
// Regola su una partita
// ---------------------------------------------------------------------------
export interface PreEval {
  ok: boolean;
  /** margine più piccolo sulle soglie in percentuale (punti): ordina le partite quando sono più del tetto */
  strength: number;
  /** i numeri che l'hanno fatta entrare, da mostrare */
  parts: string[];
}
const pc = (v: number) => `${Math.round(v)}%`;
const n2 = (v: number) => v.toFixed(2).replace(".", ",");
/** Passa le soglie? Confronta il numero arrotondato, come lo vede chi usa l'app. Restituisce il margine o null. */
function margin(v: number, f: { min: number | null; max: number | null }): number | null {
  const r = Math.round(v);
  if (f.min !== null && r < f.min) return null;
  if (f.max !== null && r > f.max) return null;
  return Math.min(f.min !== null ? v - f.min : Infinity, f.max !== null ? f.max - v : Infinity);
}

/**
 * La partita rispetta la regola? `histOk` = esito del filtro sul passato di una strategia (lo calcola chi chiama,
 * perché serve l'elenco delle strategie); con `ignoreHist` quel filtro non conta (controllo sul passato).
 */
export function preEval(r: PreRule, m: Match, ix: PreIndex, histOk: boolean | null = null, ignoreHist = false): PreEval {
  const no: PreEval = { ok: false, strength: 0, parts: [] };
  if (r.leagues.length && !r.leagues.includes(m.lg)) return no;
  const parts: string[] = [];
  let strength = Infinity;
  if (r.favMin !== null || r.favMax !== null) {
    const q = favOdds(m);
    if (q === null || (r.favMin !== null && q < r.favMin) || (r.favMax !== null && q > r.favMax)) return no;
    parts.push(`favorita ${favOf(m) === "h" ? "in casa" : "in trasferta"} a ${n2(q)}`);
  }
  if (r.probs.length) {
    const fc = ix.fc(m);
    if (!fc) return no;
    const fav = favOf(m);
    for (const f of r.probs) {
      const v = modelPct(fc, f.k, fav);
      const g = v === null ? null : margin(v, f);
      if (g === null) return no;
      strength = Math.min(strength, g);
      parts.push(`${PRE_PROB_LABEL[f.k]} ${pc(v!)}`);
    }
  }
  for (const f of r.team) {
    const sides: ("h" | "a")[] = f.who === "both" ? ["h", "a"] : [f.who];
    const vals: string[] = [];
    for (const side of sides) {
      const t = teamPct(ix.venue(m, side, TEAM_N), f.k);
      const g = t === null ? null : margin(t.v, f);
      if (g === null) return no;
      strength = Math.min(strength, g);
      vals.push(`${side === "h" ? "casa in casa" : "ospite in trasferta"} ${pc(t!.v)}`);
    }
    parts.push(`${TEAM_LABEL[f.k]}: ${vals.join(", ")}`);
  }
  if (r.hist && !ignoreHist && histOk !== true) return no;
  return { ok: true, strength: strength === Infinity ? 0 : strength, parts };
}

export interface PreHit { m: Match; ev: PreEval }
/** Partite di un giorno che rispettano la regola, le più forti prima (poi per orario), con il tetto; cut = rimaste fuori. */
export function preSelect(r: PreRule, day: Match[], ix: PreIndex, histOk: (m: Match) => boolean | null = () => null, ignoreHist = false): { list: PreHit[]; cut: number } {
  const all: PreHit[] = [];
  for (const m of day) {
    const ev = preEval(r, m, ix, r.hist && !ignoreHist ? histOk(m) : null, ignoreHist);
    if (ev.ok) all.push({ m, ev });
  }
  all.sort((x, y) => y.ev.strength - x.ev.strength || (x.m.ko ?? 0) - (y.m.ko ?? 0) || x.m.id - y.m.id);
  const cap = r.cap ?? Infinity;
  return { list: all.slice(0, cap), cut: Math.max(0, all.length - cap) };
}

/** Gli esiti che la regola guarda: i filtri in percentuale, poi i numeri delle squadre; solo quota → vince la favorita. */
export function eventsOf(r: PreRule): PreProbKey[] {
  const out: PreProbKey[] = [];
  for (const k of [...r.probs.map((f) => f.k), ...r.team.map((f) => f.k)]) if (!out.includes(k)) out.push(k);
  if (!out.length && (r.favMin !== null || r.favMax !== null)) out.push("fav");
  return out.slice(0, 4);
}

/** Firma dei filtri: il controllo salvato vale finché non cambiano. */
export function preSig(r: Pick<PreRule, "leagues" | "probs" | "team" | "favMin" | "favMax" | "hist" | "cap">): string {
  return JSON.stringify([[...r.leagues].sort(), r.probs, r.team, r.favMin, r.favMax, r.hist, r.cap]);
}

/** La regola ha almeno un filtro? (senza filtri entrerebbero tutte le partite) */
export const hasFilter = (r: PreRule) => r.probs.length > 0 || r.team.length > 0 || r.favMin !== null || r.favMax !== null || r.hist !== null;

/**
 * Controllo sul passato: le partite giocate negli ultimi 365 giorni prima di `today`, giorno per giorno con lo stesso
 * tetto della lista; per ogni esito guardato, quante volte è uscito e cosa stimava il modello. Il filtro sul passato
 * di una strategia non entra. Lavora a pezzi per non bloccare il telefono.
 */
export async function runPreCheck(r: PreRule, all: Match[], ix: PreIndex, today: number, onProgress?: (done: number, total: number) => void): Promise<PreCheck> {
  const from = today - 365, to = today - 1;
  const cand = all.filter((m) => played(m) && m.d >= from && m.d <= to && (!r.leagues.length || r.leagues.includes(m.lg)));
  const byDay = new Map<number, Match[]>();
  for (const m of cand) (byDay.get(m.d) ?? byDay.set(m.d, []).get(m.d)!).push(m);
  const keys = eventsOf(r);
  const acc = keys.map((k) => ({ k, n: 0, y: 0, e: 0, ne: 0 }));
  let n = 0, days = 0, done = 0, step = 0;
  for (const [, ms] of [...byDay].sort((a, b) => a[0] - b[0])) {
    const { list } = preSelect(r, ms, ix, () => null, true);
    if (list.length) days++;
    n += list.length;
    for (const { m } of list) {
      const fc = ix.fc(m), fav = favOf(m);
      for (const a of acc) {
        const o = outcome(m, a.k);
        if (o === null) continue;
        a.n++; if (o) a.y++;
        const e = fc ? modelPct(fc, a.k, fav) : null;
        if (e !== null) { a.e += e; a.ne++; }
      }
    }
    done += ms.length;
    if (done - step >= 400) { step = done; onProgress?.(done, cand.length); await new Promise((res) => setTimeout(res, 0)); }
  }
  onProgress?.(cand.length, cand.length);
  return {
    sig: preSig(r), at: new Date().toISOString(), from, to, n, days,
    ev: acc.map((a) => ({ k: a.k, n: a.n, est: a.ne ? a.e / a.ne : null, hit: a.n ? (100 * a.y) / a.n : 0 })),
    noHist: r.hist !== null,
  };
}

/** Margine d'errore (±, circa 95%) di una percentuale su n partite, in punti. */
export const errPts = (p: number, n: number) => (n ? 196 * Math.sqrt((p / 100) * (1 - p / 100) / n) : 0);

// ---------------------------------------------------------------------------
// Lettura da dati esterni (memoria del telefono, account)
// ---------------------------------------------------------------------------
const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);
function pct<K extends string>(x: unknown, labels: Record<K, string>): PctFilter<K> | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.k !== "string" || !(o.k in labels)) return null;
  const min = num(o.min, 0, 100), max = num(o.max, 0, 100);
  return min === null && max === null ? null : { k: o.k as K, min, max };
}
function cleanCheck(x: unknown): PreCheck | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.sig !== "string" || typeof o.at !== "string" || !Array.isArray(o.ev)) return null;
  const ev = o.ev.flatMap((e): PreCheckEvent[] => {
    const v = e as Record<string, unknown> | null;
    if (!v || typeof v.k !== "string" || !(v.k in PRE_PROB_LABEL)) return [];
    return [{ k: v.k as PreProbKey, n: num(v.n, 0, 1e7) ?? 0, est: num(v.est, 0, 100), hit: num(v.hit, 0, 100) ?? 0 }];
  }).slice(0, 4);
  return { sig: o.sig.slice(0, 4000), at: o.at.slice(0, 40), from: num(o.from, 0, 1e6) ?? 0, to: num(o.to, 0, 1e6) ?? 0, n: num(o.n, 0, 1e7) ?? 0, days: num(o.days, 0, 1e5) ?? 0, ev, noHist: o.noHist === true };
}
export function cleanPreRule(x: unknown): PreRule | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const id = typeof o.id === "string" && o.id ? o.id.slice(0, 40) : null;
  if (!id) return null;
  let favMin = num(o.favMin, 1.01, 20), favMax = num(o.favMax, 1.01, 20);
  if (favMin !== null && favMax !== null && favMin > favMax) [favMin, favMax] = [favMax, favMin];
  const cap = num(o.cap, 1, 50);
  return {
    id, name: typeof o.name === "string" && o.name.trim() ? o.name.trim().slice(0, 60) : "Prima del via",
    on: o.on !== false,
    leagues: Array.isArray(o.leagues) ? o.leagues.filter((l): l is string => typeof l === "string").slice(0, 60) : [],
    probs: Array.isArray(o.probs) ? o.probs.map((f) => pct(f, PRE_PROB_LABEL)).filter((f): f is PctFilter<PreProbKey> => !!f).slice(0, 4) : [],
    team: Array.isArray(o.team) ? o.team.flatMap((f): TeamFilter[] => {
      const p = pct(f, TEAM_LABEL), w = (f as Record<string, unknown> | null)?.who;
      return p ? [{ ...p, who: w === "h" || w === "a" ? w : "both" }] : [];
    }).slice(0, 3) : [],
    favMin, favMax,
    hist: cleanHist(o.hist),
    cap: cap === null ? null : Math.round(cap),
    check: cleanCheck(o.check),
  };
}

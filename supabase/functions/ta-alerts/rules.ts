// Avvisi sulle partite (1.26): le strategie di chi usa l'app e il controllo su una partita in diretta.
// Usato sia dall'app (lista "Adesso in diretta") sia dalla Edge Function ta-alerts (notifiche): nessuna dipendenza.

export type ScoreRule = "any" | "draw" | "nil" | "close" | "home" | "away" | "favBehind" | "favNotAhead" | "favAhead";

export interface AlertRule {
  id: string;
  name: string;
  on: boolean;
  /** codici dei campionati; vuoto = tutti */
  leagues: string[];
  /** minuto di gioco, compresi (0–90; l'intervallo vale 45, i recuperi 45 e 90) */
  from: number;
  to: number;
  score: ScoreRule;
  /** gol totali, compresi; null = nessun limite */
  gMin: number | null;
  gMax: number | null;
  /** tiri in porta, tiri e corner delle due squadre insieme, almeno */
  sotMin: number | null;
  shMin: number | null;
  coMin: number | null;
  /** nessuna espulsione */
  noRed: boolean;
  /** quota pre-partita della favorita al massimo (es. 1,80); null = qualsiasi partita */
  favMax: number | null;
}

/** I campi della diretta che servono (stessa forma di v1/live.json). */
export interface LiveSide { sh: number | null; sot: number | null; co: number | null }
export interface LiveLike {
  st: "pre" | "in" | "post"; ht: boolean; period: number; clock: string;
  h: number; a: number; rh: number; ra: number; sh: LiveSide; sa: LiveSide;
}
/** Dati pre-partita: campionato e quote 1 e 2 (media bookmaker; null se mancano). */
export interface PreMatch { lg: string; oh: number | null; oa: number | null }

export const SCORE_LABEL: Record<ScoreRule, string> = {
  any: "Qualsiasi risultato",
  draw: "In parità",
  nil: "Ancora 0-0",
  close: "Al massimo un gol di scarto",
  home: "Casa in vantaggio",
  away: "Ospite in vantaggio",
  favBehind: "Favorita in svantaggio",
  favNotAhead: "Favorita non in vantaggio",
  favAhead: "Favorita in vantaggio",
};

/** Minuto per il controllo: intervallo = 45, recupero del 1° tempo = 45, del 2° = 90; null fuori dai 90 minuti. */
export function ruleMinute(r: Pick<LiveLike, "st" | "ht" | "period" | "clock">): number | null {
  if (r.st !== "in" || r.period >= 3) return null;
  if (r.ht) return 45;
  const m = /^(\d{1,3})/.exec((r.clock ?? "").trim());
  const base = m ? Number(m[1]) : r.period === 2 ? 45 : 0;
  return r.period === 2 ? Math.min(90, Math.max(45, base)) : Math.min(45, Math.max(0, base));
}

/** Lato della favorita secondo le quote pre-partita (null se mancano o sono uguali). */
export function favSide(p: PreMatch): "h" | "a" | null {
  if (!p.oh || !p.oa || p.oh === p.oa) return null;
  return p.oh < p.oa ? "h" : "a";
}

const tot = (a: number | null, b: number | null) => (a === null || b === null ? null : a + b);
const atLeast = (v: number | null, min: number | null) => min === null || (v !== null && v >= min);

/** La partita rispetta la strategia adesso? */
export function ruleMatches(rule: AlertRule, live: LiveLike, pre: PreMatch): boolean {
  if (!rule.on) return false;
  if (rule.leagues.length && !rule.leagues.includes(pre.lg)) return false;
  const min = ruleMinute(live);
  if (min === null || min < rule.from || min > rule.to) return false;
  const g = live.h + live.a, diff = live.h - live.a;
  if (rule.gMin !== null && g < rule.gMin) return false;
  if (rule.gMax !== null && g > rule.gMax) return false;
  const fav = favSide(pre);
  const favOdds = fav === "h" ? pre.oh : fav === "a" ? pre.oa : null;
  const needsFav = rule.favMax !== null || rule.score === "favBehind" || rule.score === "favNotAhead" || rule.score === "favAhead";
  if (needsFav && (fav === null || favOdds === null)) return false;
  if (rule.favMax !== null && favOdds! > rule.favMax) return false;
  const favDiff = fav === "h" ? diff : -diff;
  switch (rule.score) {
    case "draw": if (diff !== 0) return false; break;
    case "nil": if (g !== 0) return false; break;
    case "close": if (Math.abs(diff) > 1) return false; break;
    case "home": if (diff <= 0) return false; break;
    case "away": if (diff >= 0) return false; break;
    case "favBehind": if (favDiff >= 0) return false; break;
    case "favNotAhead": if (favDiff > 0) return false; break;
    case "favAhead": if (favDiff <= 0) return false; break;
  }
  if (!atLeast(tot(live.sh.sot, live.sa.sot), rule.sotMin)) return false;
  if (!atLeast(tot(live.sh.sh, live.sa.sh), rule.shMin)) return false;
  if (!atLeast(tot(live.sh.co, live.sa.co), rule.coMin)) return false;
  if (rule.noRed && live.rh + live.ra > 0) return false;
  return true;
}

/** Testo dell'avviso: "Inter–Milan 0-0 al 62' · tiri in porta 7 · corner 5". */
export function alertText(live: LiveLike, home: string, away: string): string {
  const min = ruleMinute(live);
  const parts = [`${home}–${away} ${live.h}-${live.a}${live.ht ? " all'intervallo" : min !== null ? ` al ${live.clock || `${min}'`}` : ""}`];
  const sot = tot(live.sh.sot, live.sa.sot), co = tot(live.sh.co, live.sa.co);
  if (sot !== null) parts.push(`tiri in porta ${sot}`);
  if (co !== null) parts.push(`corner ${co}`);
  if (live.rh + live.ra > 0) parts.push(`espulsi ${live.rh + live.ra}`);
  return parts.join(" · ");
}

/** Regola letta da dati esterni (database, memoria del telefono): i campi sbagliati tornano ai valori neutri. */
export function cleanRule(x: unknown): AlertRule | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);
  const id = typeof o.id === "string" && o.id ? o.id.slice(0, 40) : null;
  if (!id) return null;
  const score = (typeof o.score === "string" && o.score in SCORE_LABEL ? o.score : "any") as ScoreRule;
  const from = num(o.from, 0, 90) ?? 0, to = num(o.to, 0, 90) ?? 90;
  return {
    id, name: typeof o.name === "string" && o.name.trim() ? o.name.trim().slice(0, 60) : "Strategia",
    on: o.on !== false,
    leagues: Array.isArray(o.leagues) ? o.leagues.filter((l): l is string => typeof l === "string").slice(0, 60) : [],
    from: Math.min(from, to), to: Math.max(from, to), score,
    gMin: num(o.gMin, 0, 15), gMax: num(o.gMax, 0, 15),
    sotMin: num(o.sotMin, 0, 60), shMin: num(o.shMin, 0, 80), coMin: num(o.coMin, 0, 40),
    noRed: o.noRed === true, favMax: num(o.favMax, 1.01, 20),
  };
}

/** Al massimo tante strategie per persona: il server le controlla tutte ogni minuto. */
export const MAX_RULES = 20;

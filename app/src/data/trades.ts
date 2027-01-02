// Registro trade: dati nel tuo account Supabase (servono l'accesso e le regole RLS).
import { getStore, leagueName, teamName } from "./store";
import { getSession, loadPersonal, supa, tradePL, type Trade } from "./personal";
import { planClosed } from "./plan";
import { played, type Match } from "./types";
import { marketProbs } from "../stats/market";
import type { Trial } from "./trial";

export type { Trade };

/** cap = saldo di partenza; from = giorno da cui contano i trade per il saldo (vuoto = tutti); pct = stake %; dl = limite di perdita giornaliero %. */
export interface TradeSettings { cap: number; pct: number; dl: number; from?: string }
export const DEFAULT_SETTINGS: TradeSettings = { cap: 100, pct: 2, dl: 10 };

/** Mercati gestiti (stesse chiavi del confronto con il mercato). */
export const MARKETS: { key: string; label: string }[] = [
  { key: "1", label: "1 · Vittoria casa" }, { key: "X", label: "X · Pareggio" }, { key: "2", label: "2 · Vittoria ospite" },
  { key: "o05", label: "Over 0,5" }, { key: "u05", label: "Under 0,5" }, { key: "o15", label: "Over 1,5" }, { key: "u15", label: "Under 1,5" },
  { key: "o25", label: "Over 2,5" }, { key: "u25", label: "Under 2,5" }, { key: "o35", label: "Over 3,5" }, { key: "u35", label: "Under 3,5" },
  { key: "o45", label: "Over 4,5" }, { key: "u45", label: "Under 4,5" }, { key: "gg", label: "Goal (GG)" }, { key: "ng", label: "No goal (NG)" },
  { key: "o05h1", label: "Over 0,5 1° tempo" }, { key: "u05h1", label: "Under 0,5 1° tempo" }, { key: "o15h1", label: "Over 1,5 1° tempo" },
  { key: "u15h1", label: "Under 1,5 1° tempo" }, { key: "o25h1", label: "Over 2,5 1° tempo" }, { key: "u25h1", label: "Under 2,5 1° tempo" },
  { key: "1h1", label: "1 · 1° tempo" }, { key: "Xh1", label: "X · 1° tempo" }, { key: "2h1", label: "2 · 1° tempo" },
  { key: "o05h2", label: "Over 0,5 2° tempo" }, { key: "u05h2", label: "Under 0,5 2° tempo" },
];
/** I mercati divisi come su un exchange: nel registro e in diretta. */
export const MARKET_GROUPS: { k: string; label: string; keys: string[] }[] = [
  { k: "esito", label: "Esito", keys: ["1", "X", "2"] },
  { k: "gol", label: "Gol", keys: ["u05", "o05", "u15", "o15", "u25", "o25", "u35", "o35", "u45", "o45"] },
  { k: "gg", label: "GG / NG", keys: ["gg", "ng"] },
  { k: "h1", label: "1° tempo", keys: ["u05h1", "o05h1", "u15h1", "o15h1", "u25h1", "o25h1", "1h1", "Xh1", "2h1"] },
  { k: "h2", label: "2° tempo", keys: ["u05h2", "o05h2"] },
];
export const marketLabel = (key?: string, fallback = "") => MARKETS.find((m) => m.key === key)?.label ?? fallback;

/** La selezione è uscita? null se il risultato non basta per deciderlo. */
export function selectionWon(key: string, m: Match): boolean | null {
  if (!played(m)) return null;
  const h = m.fh!, a = m.fa!, t = h + a;
  const ht = m.hh !== null && m.ha !== null && m.hh <= h && m.ha <= a ? m.hh + m.ha : null;
  const t2 = ht === null ? null : t - ht;
  switch (key) {
    case "1": return h > a; case "X": return h === a; case "2": return a > h;
    case "o15": return t > 1.5; case "u15": return t < 1.5; case "o25": return t > 2.5; case "u25": return t < 2.5;
    case "o05": return t > 0.5; case "u05": return t < 0.5; case "o45": return t > 4.5; case "u45": return t < 4.5;
    case "o35": return t > 3.5; case "u35": return t < 3.5; case "gg": return h > 0 && a > 0; case "ng": return !(h > 0 && a > 0);
    case "o05h1": return ht === null ? null : ht > 0; case "u05h1": return ht === null ? null : ht === 0;
    case "o15h1": return ht === null ? null : ht > 1; case "u15h1": return ht === null ? null : ht < 2;
    case "o25h1": return ht === null ? null : ht > 2; case "u25h1": return ht === null ? null : ht < 3;
    case "1h1": return ht === null ? null : m.hh! > m.ha!; case "Xh1": return ht === null ? null : m.hh === m.ha; case "2h1": return ht === null ? null : m.ha! > m.hh!;
    case "o05h2": return t2 === null ? null : t2 > 0; case "u05h2": return t2 === null ? null : t2 === 0;
  }
  return null;
}

/** Esito suggerito per un trade aperto collegato a una partita finita. */
export function suggestedResult(t: Trade): "won" | "lost" | null {
  if (!t.mid || !t.mkey) return null;
  const m = getStore().byId.get(t.mid);
  if (!m) return null;
  const w = selectionWon(t.mkey, m);
  if (w === null) return null;
  return (t.side === "lay" ? !w : w) ? "won" : "lost";
}

/** Aperto a partita iniziata: la quota dipende da minuto e punteggio, quella di prima del via non è un confronto. */
export const isLiveTrade = (t: Trade) => (t.em !== undefined && t.em !== null) || strategyOf(t) === "In diretta";

type Odd = number | null;
/** Quote di chiusura di tutto il mercato (servono tutte per togliere il margine): prima Betfair, poi la media dei bookmaker. */
function closingSets(key: string, m: Match): { i: number; sets: Odd[][] } {
  const x = ["1", "X", "2"].indexOf(key), ou = ["o25", "u25"].indexOf(key);
  return x >= 0 ? { i: x, sets: [[m.bh, m.bd, m.ba], [m.ch, m.cd, m.ca]] } : { i: ou, sets: ou >= 0 ? [[m.co, m.cu]] : [] };
}
/** Quota senza margine (metodo proporzionale); null se manca una quota del mercato o i numeri non tornano. */
function fairOdd(set: Odd[], i: number): Odd {
  const p = marketProbs(set.map((b) => ({ b })));
  return p.margin !== null && p.margin > -0.05 && p.margin < 0.15 ? Math.round(1000 / p.probs[i]!) / 1000 : null;
}
function closingMatch(t: Trade): Match | null {
  const m = t.mid && t.mkey && !isLiveTrade(t) ? getStore().byId.get(t.mid) : undefined;
  return m && played(m) ? m : null; // prima della fine la quota Betfair scaricata non è ancora la chiusura
}

/** Quota di chiusura dall'archivio senza margine (Betfair Exchange se c'è, altrimenti media bookmaker). */
export function archiveClosing(t: Trade): number | null {
  const m = closingMatch(t);
  if (!m) return null;
  const { i, sets } = closingSets(t.mkey!, m);
  return sets.map((s) => fairOdd(s, i)).find((x) => x !== null) ?? null;
}

/**
 * Quota di chiusura che vale per il CLV. Fino alla 1.44 si salvava quella dell'archivio con il margine del bookmaker dentro:
 * si riconosce perché è identica, e qui si corregge. Una quota scritta a mano resta com'è. In diretta: nessuna.
 */
export function closingOf(t: Trade): number | null {
  if (isLiveTrade(t)) return null;
  const m = t.cl ? closingMatch(t) : null;
  if (m) {
    const { i, sets } = closingSets(t.mkey!, m);
    if (sets.map((s) => s[i]).find((x) => x) === Number(t.cl)) return archiveClosing(t);
  }
  return t.cl ?? null;
}

/** Collega i trade importati dalla v0.3 (solo testo) a partita e mercato. */
export function guessMarket(label: string): string | undefined {
  const s = label.toLowerCase().replace(",", ".");
  const half = /primo tempo|1t|1° tempo|1st half/.test(s) ? "h1" : /secondo tempo|2t|2° tempo|2nd half/.test(s) ? "h2" : "";
  const ou = /(over|under)\s*([0-9.]+)/.exec(s);
  if (ou) {
    const k = `${ou[1] === "over" ? "o" : "u"}${ou[2].replace(".", "")}${half}`;
    return MARKETS.some((m) => m.key === k) ? k : undefined;
  }
  // mercati che il registro non gestisce: meglio nessun collegamento che uno sbagliato
  if (half || /handicap|doppia chance|\b(1x|x2|12)\b|\b\d+\s*[-–:]\s*\d+\b/.test(s)) return undefined;
  if (/no ?go(a)?l|\bng\b/.test(s)) return "ng";
  if (/entrambe|\bgg\b|\bgoal\b|\bgol\b/.test(s)) return "gg";
  if (/vittoria casa|^1\b|casa/.test(s)) return "1";
  if (/pareggio|^x\b/.test(s)) return "X";
  if (/vittoria (ospite|trasferta)|^2\b|ospite|trasferta/.test(s)) return "2";
  return undefined;
}
const norm = (x: string) => x.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export function guessMatch(t: Trade): Match | undefined {
  const s = getStore();
  const day = Date.UTC(+t.d.slice(0, 4), +t.d.slice(5, 7) - 1, +t.d.slice(8, 10)) / 86400000;
  const [hn, an] = t.m.split(/\s+[–-]\s+/).map(norm);
  if (!hn || !an) return undefined;
  const near = [day, day - 1, day + 1].flatMap((d) => s.byDay.get(d) ?? []);
  const like = (id: number, n: string) => { const x = norm(teamName(id)); return x === n || x.includes(n) || n.includes(x); };
  return near.find((m) => (!t.lg || norm(leagueName(m.lg)) === norm(t.lg)) && like(m.h, hn) && like(m.a, an))
    ?? near.find((m) => like(m.h, hn) && like(m.a, an));
}
export function enrich(t: Trade): Trade {
  if (t.mid && t.mkey) return t;
  const m = t.mid ? getStore().byId.get(t.mid) : guessMatch(t);
  return { ...t, mid: t.mid ?? m?.id, mkey: t.mkey ?? guessMarket(t.mk) };
}

export const risk = (t: Trade) => (t.side === "lay" ? Number(t.s) * (Number(t.q) - 1) : Number(t.s));
/** CLV: quanto la quota presa è migliore di quella di chiusura (positivo = buono). Solo per i trade di prima del via. */
export function clv(t: Trade): number | null {
  const cl = Number(closingOf(t)), q = Number(t.q);
  if (!(cl > 1) || !(q > 1)) return null;
  return t.side === "lay" ? cl / q - 1 : q / cl - 1;
}

/** Trade che contano per il saldo: reali e, se scelto, dal giorno di partenza in poi. */
export const balanceTrades = (list: Trade[], set: TradeSettings) => list.filter((t) => !t.sim && (!set.from || t.d >= set.from));
/** Saldo attuale = saldo di partenza + risultato dei trade che contano. */
export const currentBalance = (list: Trade[], set: TradeSettings) => set.cap + balanceTrades(list, set).reduce((s, t) => s + (tradePL(t) ?? 0), 0);

export interface Summary { n: number; open: number; closed: number; pl: number; risk: number; won: number; clvAvg: number | null; clvN: number }
export function summarize(list: Trade[]): Summary {
  const closed = list.filter((t) => tradePL(t) !== null);
  const clvs = list.map(clv).filter((x): x is number => x !== null);
  return {
    n: list.length, open: list.length - closed.length, closed: closed.length,
    pl: closed.reduce((s, t) => s + tradePL(t)!, 0), risk: closed.reduce((s, t) => s + risk(t), 0),
    won: closed.filter((t) => tradePL(t)! > 0).length, // comprese le chiusure parziali in attivo
    clvAvg: clvs.length ? clvs.reduce((a, b) => a + b, 0) / clvs.length : null, clvN: clvs.length,
  };
}

/** Calo massimo del profitto cumulato (dal punto più alto al più basso successivo), in euro. */
export function maxDrawdown(list: Trade[]): number {
  let cum = 0, peak = 0, dd = 0;
  for (const t of [...list].filter((x) => tradePL(x) !== null).sort((a, b) => a.d.localeCompare(b.d) || a.id - b.id)) {
    cum += tradePL(t)!;
    peak = Math.max(peak, cum);
    dd = Math.max(dd, peak - cum);
  }
  return dd;
}

// --- filtri del registro (gli stessi della v0.3, più lato e periodo) ---
export const NO_STRATEGY = "(senza strategia)";
export const strategyOf = (t: Trade) => (t.st ?? "").trim() || NO_STRATEGY;
export const marketOf = (t: Trade) => marketLabel(t.mkey, t.mk) || "—";

export type Period = "all" | "today" | "yday" | "7" | "30" | "month" | "year" | "custom";
export interface TradeFilter {
  stato: "all" | "open" | "closed"; res: string; tipo: "" | "real" | "sim"; side: "" | "back" | "lay";
  lg: string; st: string; mk: string; per: Period; from: string; to: string; q: string;
}
export const NO_FILTER: TradeFilter = { stato: "all", res: "", tipo: "", side: "", lg: "", st: "", mk: "", per: "all", from: "", to: "", q: "" };
export const PERIODS: [Period, string][] = [["all", "Tutto"], ["today", "Oggi"], ["yday", "Ieri"], ["7", "Ultimi 7 giorni"], ["30", "Ultimi 30 giorni"], ["month", "Mese corrente"], ["year", "Anno corrente"], ["custom", "Date a scelta"]];

/** Intervallo di date (yyyy-mm-dd, estremi inclusi) del periodo; stringa vuota = nessun limite. */
export function periodRange(f: Pick<TradeFilter, "per" | "from" | "to">, today: string): [string, string] {
  const back = (n: number) => new Date(Date.parse(`${today}T12:00:00Z`) - n * 86400000).toISOString().slice(0, 10);
  switch (f.per) {
    case "today": return [today, today];
    case "yday": return [back(1), back(1)];
    case "7": return [back(6), ""];
    case "30": return [back(29), ""];
    case "month": return [`${today.slice(0, 7)}-01`, ""];
    case "year": return [`${today.slice(0, 4)}-01-01`, ""];
    case "custom": return [f.from, f.to];
    default: return ["", ""];
  }
}

/** Filtri senza lo stato (aperti/chiusi): servono anche per contare i trade di ogni stato. */
export function filterTrades(list: Trade[], f: TradeFilter, today: string, withState = true): Trade[] {
  const [lo, hi] = periodRange(f, today);
  const q = f.q.trim().toLowerCase();
  return list.filter((t) => {
    const closed = tradePL(t) !== null;
    if (withState && f.stato !== "all" && (f.stato === "closed") !== closed) return false;
    if (f.res && t.res !== f.res) return false;
    if (f.tipo && (f.tipo === "sim") !== !!t.sim) return false;
    if (f.side && t.side !== f.side) return false;
    if (f.lg && t.lg !== f.lg) return false;
    if (f.st && strategyOf(t) !== f.st) return false;
    if (f.mk && marketOf(t) !== f.mk) return false;
    if (lo && t.d < lo) return false;
    if (hi && t.d > hi) return false;
    return !q || `${t.m} ${t.lg} ${t.mk} ${t.n ?? ""} ${t.st ?? ""}`.toLowerCase().includes(q);
  });
}
/** Quanti filtri sono attivi (lo stato aperti/chiusi non conta: è sempre visibile). */
export const activeFilters = (f: TradeFilter) =>
  (["res", "tipo", "side", "lg", "st", "mk", "q"] as const).filter((k) => f[k]).length + (f.per !== "all" ? 1 : 0);

// --- persistenza (solo account) ---
async function uid() {
  const s = await getSession();
  if (!s) throw new Error("Accedi per usare i trade.");
  return s.user.id;
}
/** Le prove del metodo salvate (data/trial.ts). */
export const trialsOf = (rows: { key: string; value: unknown }[]): Trial[] => { const v = rows.find((r) => r.key === "trials")?.value; return Array.isArray(v) ? (v as Trial[]) : []; };
export async function loadTrades(): Promise<{ trades: Trade[]; settings: TradeSettings; goals: Goals; trials: Trial[] }> {
  await uid();
  // a pagine: il server ne manda al massimo 1000 per volta e gli altri sparirebbero senza avviso
  const [rows, data] = await Promise.all([loadPersonal("trade"), loadPersonal("settings")]);
  const trades = rows.map((r) => r.value as Trade);
  const set = data.find((r) => r.key === "tradeset")?.value as Partial<TradeSettings> | undefined;
  const goals = data.find((r) => r.key === "goals")?.value as Goals | undefined;
  return { trades, settings: { ...DEFAULT_SETTINGS, ...(set ?? {}) }, goals: goals ?? {}, trials: trialsOf(data) };
}
/** Il trade è stato cambiato o eliminato su un altro dispositivo dopo che l'hai aperto qui. */
export class TradeConflict extends Error {}
/** Versioni scritte da questo dispositivo: ritrovarle sul server non è un conflitto (rete lenta, risposta persa). */
const mine = new Map<number, Set<number>>();
const queue = new Map<number, Promise<unknown>>();
/** I salvataggi dello stesso trade vanno uno alla volta, nell'ordine in cui sono stati chiesti. */
export function saveTrade(t: Trade): Promise<Trade> {
  const run = (queue.get(t.id) ?? Promise.resolve()).catch(() => {}).then(() => writeTrade(t));
  queue.set(t.id, run);
  return run;
}
/** Messaggio comprensibile quando manca la rete. */
export const netError = (msg: string) => (/failed to fetch|networkerror|load failed/i.test(msg) ? "rete assente o troppo lenta, riprova." : /[.!?]$/.test(msg) ? msg : `${msg}.`);
/** t = versione da salvare: `upd` è quello letto, così una copia vecchia non cancella una modifica fatta altrove. */
async function writeTrade(t: Trade): Promise<Trade> {
  const sb = await supa(), user = await uid();
  const cur = await sb.from("ta_user_data").select("key,value").eq("kind", "trade").eq("key", String(t.id));
  if (cur.error) throw new Error(cur.error.message);
  const old = (cur.data ?? []).find((r) => r.key === String(t.id))?.value as Trade | undefined;
  if (old && old.upd !== t.upd && !mine.get(t.id)?.has(old.upd ?? 0)) throw new TradeConflict("Questo trade è stato modificato da un altro dispositivo. Non l'ho sovrascritto: ora vedi la versione aggiornata nell'elenco.");
  if (!old && t.upd) throw new TradeConflict("Questo trade è stato eliminato da un altro dispositivo: non l'ho ricreato.");
  const v = { ...t, upd: Math.max(Date.now(), (old?.upd ?? 0) + 1) };
  (mine.get(t.id) ?? mine.set(t.id, new Set()).get(t.id)!).add(v.upd);
  const { error } = await sb.from("ta_user_data").upsert({ user_id: user, kind: "trade", key: String(t.id), value: v, updated_at: new Date().toISOString() }, { onConflict: "user_id,kind,key" });
  if (error) throw new Error(error.message);
  return v;
}
export async function deleteTrade(id: number) {
  const sb = await supa();
  await uid();
  const { error } = await sb.from("ta_user_data").delete().eq("kind", "trade").eq("key", String(id));
  if (error) throw new Error(error.message);
}
/** Obiettivi del proprietario (tutti facoltativi). Importi in euro o in % del saldo all'inizio del periodo. */
export interface GoalAmt { v: number; unit: "eur" | "pct" }
export interface Goals {
  week?: GoalAmt; month?: GoalAmt; balance?: number;          // risultato: settimana, mese, traguardo di saldo (€)
  monthStop?: GoalAmt; maxDD?: number;                        // protezione: perdita massima del mese, calo massimo dal punto più alto (%)
  winRate?: number; roi?: number; clv?: number;               // qualità del mese (%)
  maxTradesDay?: number; noChase?: boolean; noOverLimit?: boolean; // disciplina del mese
}
export async function saveGoals(g: Goals) {
  const sb = await supa(), user = await uid();
  const { error } = await sb.from("ta_user_data").upsert({ user_id: user, kind: "settings", key: "goals", value: g, updated_at: new Date().toISOString() }, { onConflict: "user_id,kind,key" });
  if (error) throw new Error(error.message);
}
export async function saveSettings(v: TradeSettings) {
  const sb = await supa(), user = await uid();
  const { error } = await sb.from("ta_user_data").upsert({ user_id: user, kind: "settings", key: "tradeset", value: v, updated_at: new Date().toISOString() }, { onConflict: "user_id,kind,key" });
  if (error) throw new Error(error.message);
}

export const RES_LABEL: Record<string, string> = { open: "Aperto", won: "Vinto", lost: "Perso", void: "Annullato (rimborso)", exit: "Parziale (importo)" };

/** Vincita e perdita "piene" del trade, per orientarsi quando si chiude in parte. */
export function fullOutcomes(t: Trade): { win: number; loss: number } {
  return { win: tradePL({ ...t, res: "won" }) ?? 0, loss: tradePL({ ...t, res: "lost" }) ?? 0 };
}

/** Numeri con la virgola, come li legge Excel in italiano. */
const dec = (x: unknown) => String(x ?? "").replace(".", ",");

export function tradesCsv(list: Trade[]): string {
  const head = ["data", "campionato", "partita", "mercato", "lato", "quota", "stake", "commissione_pct", "esito", "pl_netto", "quota_chiusura", "clv_pct", "simulato", "strategia", "note", "piano_obiettivo", "piano_stop", "piano_minuto", "piano_seguito", "prova", "stima_pct", "minuto_ingresso"];
  // un testo che inizia con = + - @ in Excel diventerebbe una formula: l'apostrofo lo lascia testo
  const q = (x: unknown) => {
    const s = String(x ?? ""), formula = /^\s*[=+\-@]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s);
    return `"${(formula ? "'" + s : s).replace(/"/g, '""')}"`;
  };
  const rows = list.map((t) => [t.d, t.lg, t.m, t.mk, t.side, dec(t.q), dec(t.s), dec(t.comm), RES_LABEL[t.res] ?? t.res, dec(tradePL(t)?.toFixed(2)), dec(closingOf(t)), clv(t) === null ? "" : dec((clv(t)! * 100).toFixed(1)), t.sim ? "sì" : "", t.st ?? "", t.n ?? "",
    dec(t.plan?.t), dec(t.plan?.s), dec(t.plan?.m), planClosed(t) ? (t.kept === 1 ? "sì" : t.kept === 0 ? "no" : "") : "",
    t.tr ? "sì" : "", t.p ? dec((t.p * 100).toFixed(1)) : "", dec(t.em)]);
  return [head, ...rows].map((r) => r.map(q).join(";")).join("\r\n");
}

// Dati personali su Supabase (login + RLS). Il client viene caricato solo quando serve.
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL } from "../config";
import type { ExitPlan } from "./plan";

let client: Promise<SupabaseClient> | null = null;
export function supa(): Promise<SupabaseClient> {
  client ??= import("@supabase/supabase-js").then(({ createClient }) =>
    createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }))
    .catch(() => { client = null; throw new Error("Collegamento non riuscito: controlla la rete e riprova. Se continua, ricarica l'app."); });
  return client;
}
export async function getSession(): Promise<Session | null> {
  const { data } = await (await supa()).auth.getSession();
  return data.session;
}

export interface UserRow { kind: string; key: string; value: unknown }

/** Estrae i dati personali da un backup JSON della v0.3 (TradingAnalyticsBackup). */
export function extractPersonal(doc: Record<string, unknown>): UserRow[] {
  if (!doc || (doc.format !== "TradingAnalyticsBackup" && !("v3" in doc))) throw new Error("Il file non è una copia di Trading Analytics.");
  const out: UserRow[] = [];
  const v3 = (doc.v3 ?? {}) as Record<string, unknown>;
  const list = (kind: string, arr: unknown, key: (x: Record<string, unknown>, i: number) => string) => {
    if (Array.isArray(arr)) arr.forEach((x, i) => out.push({ kind, key: key(x as Record<string, unknown>, i), value: x }));
  };
  const map = (kind: string, obj: unknown) => {
    if (obj && typeof obj === "object" && !Array.isArray(obj)) for (const [k, v] of Object.entries(obj)) out.push({ kind, key: k, value: v });
  };
  list("trade", v3.trades, (x, i) => String(x.id ?? x.nid ?? i));
  list("journal", v3.journal, (x, i) => String(x.id ?? i));
  map("quote", v3.quotes);
  map("forecast", v3.forecasts);
  map("context", v3.context);
  map("alias", v3.alias);
  if (v3.tradeset) out.push({ kind: "settings", key: "tradeset", value: v3.tradeset });
  if (Array.isArray(v3.distinct)) out.push({ kind: "settings", key: "distinct", value: v3.distinct });
  if (Array.isArray(v3.delnid)) out.push({ kind: "settings", key: "delnid", value: v3.delnid });
  list("manual", doc.manual, (x) => `${x.d}|${x.lg}|${x.H}|${x.A}`);
  list("manualUnassigned", doc.manualUnassigned, (x, i) => JSON.stringify(x).slice(0, 200) || String(i));
  list("strategy", doc.strategies, (x, i) => String(x.name ?? i));
  list("clubRule", doc.clubRules, (x) => `${x.alias}|${x.country}|${x.scope ?? ""}`);
  list("goalEvent", doc.goalEvents, (x, i) => `${x.d}|${x.H}|${x.A}|${i}`);
  // chiavi duplicate: tiene l'ultima occorrenza
  return [...new Map(out.map((r) => [`${r.kind}\u0000${r.key}`, r])).values()];
}

/** keep = true: gli elementi che nel frattempo esistono già restano com'erano. */
export async function uploadPersonal(rows: UserRow[], onProgress?: (done: number) => void, keep = false) {
  const sb = await supa();
  const session = await getSession();
  if (!session) throw new Error("Accedi prima di importare.");
  const uid = session.user.id;
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500).map((r) => ({ user_id: uid, kind: r.kind, key: r.key, value: r.value, updated_at: new Date().toISOString() }));
    const { error } = await sb.from("ta_user_data").upsert(chunk, { onConflict: "user_id,kind,key", ignoreDuplicates: keep });
    if (error) throw new Error(error.message);
    onProgress?.(Math.min(rows.length, i + 500));
  }
}

export async function loadPersonal(kind?: string): Promise<UserRow[]> {
  const sb = await supa();
  const out: UserRow[] = [];
  for (let from = 0; ; from += 1000) {
    let q = sb.from("ta_user_data").select("kind,key,value").order("kind").order("key").range(from, from + 999);
    if (kind) q = q.eq("kind", kind);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    out.push(...(data as UserRow[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export interface Trade {
  id: number; d: string; lg: string; m: string; mk: string; side: "back" | "lay"; q: number; s: number; comm: number;
  res: string; exitpl: number | null; st?: string; n?: string; sim?: number;
  /** quota di chiusura (per il CLV) */
  cl?: number | null;
  /** partita e mercato collegati (versione 1.3+) */
  mid?: number; mkey?: string; upd?: number;
  /** piano di uscita scritto prima di entrare; kept = l'hai seguito? (1 sì, 0 no, chiesto a trade chiuso) */
  plan?: ExitPlan; kept?: 0 | 1 | null;
  /** minuto di gioco all'ingresso, quando il trade è aperto dalla diretta (1.38); altrimenti si ricava dall'ora */
  em?: number;
  /** prova del metodo a cui appartiene; late = scritto quando il risultato si sapeva già; p = stima della selezione all'ingresso (0-1) */
  tr?: number; late?: 1; p?: number;
}
/**
 * Profitto netto di un trade chiuso, stessa formula della v0.3:
 * "won"/"lost" si riferiscono alla scommessa (per un lay, "won" = la bancata vince).
 * Commissione predefinita 5% sulle vincite. null se il trade è ancora aperto.
 */
export function tradePL(t: Trade): number | null {
  const c = (t.comm ?? 5) / 100, q = Number(t.q), s = Number(t.s);
  if (t.res === "won") return t.side === "lay" ? s * (1 - c) : s * (q - 1) * (1 - c);
  if (t.res === "lost") return t.side === "lay" ? -s * (q - 1) : -s;
  if (t.res === "void") return 0;
  // chiusura parziale (cash out): conta solo quando l'importo è stato scritto
  if (t.res === "exit" && t.exitpl !== null && t.exitpl !== undefined && String(t.exitpl) !== "" && Number.isFinite(Number(t.exitpl))) return Number(t.exitpl);
  return null;
}

// --- quote di mercato salvate per partita (bozza + istantanee) ---
export interface QuoteSnap { t: number; label: string; ex: string; comm: number; q: Record<string, { b?: number | null; l?: number | null }> }
export interface MatchQuotes {
  draft?: QuoteSnap["q"]; snaps: QuoteSnap[];
  /** quando è stata scritta l'ultima quota della bozza, su quale mercato e con che commissione (dalla 1.31) */
  draftT?: number; draftEx?: string; draftComm?: number;
}

const qKey = (id: number) => `ta.quotes.${id}`;
export function localQuotes(id: number): MatchQuotes {
  try { const v = JSON.parse(localStorage.getItem(qKey(id)) ?? "null"); if (v && Array.isArray(v.snaps)) return v; } catch { /* nessun dato */ }
  return { snaps: [] };
}
/** C'è una sessione salvata? (senza caricare il client Supabase) */
export function hasStoredSession(): boolean {
  try { return Object.keys(localStorage).some((k) => k.startsWith("sb-") && k.endsWith("-auth-token")); } catch { return false; }
}
/** Quote dell'account per una partita: ok = false se la lettura non è riuscita (da non confondere con "nessuna quota"). */
async function readRemoteQuotes(id: number): Promise<{ ok: boolean; snaps: QuoteSnap[] | null }> {
  const { data, error } = await (await supa()).from("ta_user_data").select("value").eq("kind", "quote").eq("key", `match:${id}`).maybeSingle();
  const v = data?.value as { snaps?: QuoteSnap[] } | undefined;
  return { ok: !error, snaps: Array.isArray(v?.snaps) ? v!.snaps : null };
}
/** Unisce le quote di due dispositivi (le ultime 10, in ordine di tempo). */
export function mergeSnaps(a: QuoteSnap[], b: QuoteSnap[]): QuoteSnap[] {
  const map = new Map<number, QuoteSnap>();
  for (const s of [...a, ...b]) map.set(s.t, s);
  return [...map.values()].sort((x, y) => x.t - y.t).slice(-10);
}
const DRAFT = "ta.trades.draft";
/** Il trade che si stava scrivendo, se il modulo si è chiuso prima di salvare (vale per la giornata). */
export function readDraft(day: string): Trade | null {
  try { const x = JSON.parse(localStorage.getItem(DRAFT) ?? "null") as { day: string; t: Trade } | null; return x && x.day === day && x.t ? x.t : null; } catch { return null; }
}
export function writeDraft(day: string, t: Trade | null) {
  try { if (t) localStorage.setItem(DRAFT, JSON.stringify({ day, t })); else localStorage.removeItem(DRAFT); } catch { /* memoria non disponibile: il modulo riparte vuoto */ }
}
/** Dati personali tenuti in questo browser: quote scritte, schedina, filtri del registro. */
export function clearLocalPersonal() {
  try {
    for (const k of Object.keys(localStorage))
      if (k.startsWith("ta.quotes.") || k.startsWith("ta.trades.") || k === "ta.schedina" || k === "ta.schedinaStake" || k === "ta.strat.mine" || k === "ta.strat.sync" || k.startsWith("ta.creator") || k.startsWith("ta.control.") || k.startsWith("ta.mkt.") || k === "ta.fulvio.disc" || k.startsWith("ta.alerts.") || k.startsWith("ta.live.manual.")) localStorage.removeItem(k);
  } catch { /* memoria non disponibile */ }
}

/** Le quote scritte di una partita sono cambiate: le schede aperte (Sintesi, Partite simili) le rileggono. */
export const QUOTES_EVENT = "ta-quotes";
export function storeLocalQuotes(id: number, data: MatchQuotes) {
  try { localStorage.setItem(qKey(id), JSON.stringify(data)); } catch { /* memoria piena */ }
  try { window.dispatchEvent(new CustomEvent(QUOTES_EVENT, { detail: id })); } catch { /* fuori dal browser */ }
}

/** Salva in locale e, se hai fatto l'accesso, anche su Supabase (le quote ti seguono su ogni dispositivo). */
export async function saveQuotes(id: number, data: MatchQuotes, removed?: number): Promise<"locale" | "cloud"> {
  storeLocalQuotes(id, data);
  if (!hasStoredSession()) return "locale";
  try {
    const session = await getSession();
    if (!session) return "locale";
    // prima si rilegge: le quote salvate da un altro dispositivo si uniscono, non si sostituiscono
    const cur = await readRemoteQuotes(id);
    if (!cur.ok) return "locale";
    const snaps = mergeSnaps(cur.snaps ?? [], data.snaps).filter((s) => s.t !== removed);
    const { error } = await (await supa()).from("ta_user_data").upsert(
      { user_id: session.user.id, kind: "quote", key: `match:${id}`, value: { snaps }, updated_at: new Date().toISOString() },
      { onConflict: "user_id,kind,key" });
    return error ? "locale" : "cloud";
  } catch { return "locale"; }
}
export async function remoteQuotes(id: number): Promise<QuoteSnap[] | null> {
  if (!hasStoredSession()) return null;
  try {
    if (!(await getSession())) return null;
    return (await readRemoteQuotes(id)).snaps;
  } catch { return null; }
}

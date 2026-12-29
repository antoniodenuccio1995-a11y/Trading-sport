// "Cosa vedere": le sezioni e le colonne che ognuno può nascondere per costruirsi l'app su misura.
// Si salva nel browser; se hai fatto l'accesso, anche nel tuo account (ta_user_data, kind "settings", key "layout"),
// così ti segue su telefono e computer. Vince sempre la modifica più recente.
// Dalla 1.40 si parte dalla vista semplice: i riquadri in SIMPLE_OFF sono spenti finché non li apri ("Vedi tutti i numeri",
// o uno alla volta). Le scelte fatte a mano (hidden) valgono in tutte e due le viste.
import { MATCH_PARTS } from "./matchTabs";
import { useEffect, useState } from "preact/hooks";
import { getSession, hasStoredSession, supa } from "./personal";

export type PageKey = "home" | "partita" | "lega" | "squadra";
export interface SectionDef { cid: string; page: PageKey; tab?: string; label: string }

export const LAYOUT_PAGES: { key: PageKey; label: string; tabs?: [string, string][] }[] = [
  { key: "home", label: "Partite del giorno" },
  {
    key: "partita", label: "Pagina partita",
    tabs: MATCH_PARTS,
  },
  { key: "lega", label: "Pagina campionato", tabs: [["gol", "Statistiche gol"], ["tempi", "Gol e tempi"]] },
  { key: "squadra", label: "Pagina squadra" },
];

const d = (page: PageKey, tab: string | undefined, cid: string, label: string): SectionDef => ({ cid, page, tab, label });
/** Tutte le sezioni nascondibili. L'identificativo (cid) non cambia mai: è quello salvato nelle preferenze. */
export const SECTIONS: SectionDef[] = [
  d("home", undefined, "home.col.1x2", "Colonne 1 · X · 2 della lista (solo computer)"),
  d("home", undefined, "home.seguire", "Da seguire: percentuali più alte del giorno"),
  d("home", undefined, "home.col.ht", "Colonna gol nel 1° tempo della lista"),
  d("home", undefined, "home.col.o25", "Colonna Over 2,5 della lista"),
  d("home", undefined, "home.col.gg", "Colonna GG della lista"),
  d("home", undefined, "home.mappa", "Campionati nel mondo (globo)"),

  d("partita", "sintesi", "partita.sintesi", "In breve"),
  d("partita", "sintesi", "partita.punti", "Punti chiave"),
  d("partita", "mercati", "partita.poisson", "Probabilità stimate"),
  d("partita", "mercati", "partita.risultati", "Mappa dei risultati esatti"),
  d("partita", "mercati", "partita.quote", "Quote dalle fonti"),
  d("partita", "mercati", "partita.tuttimercati", "Tutti i mercati (doppia chance, multigol, tempi…)"),
  d("partita", "mercati", "partita.movimenti", "Movimenti di quota"),
  d("partita", "mercati", "partita.mercato", "Confronta con il mercato"),
  d("partita", "simili", "partita.procontro", "Pro e contro della strategia scelta"),
  d("partita", "simili", "partita.simstrategie", "Strategie su questa partita"),
  d("partita", "simili", "partita.simconfronto", "Campionato, casa e trasferta"),
  d("partita", "simili", "partita.simminuti", "Gol fatti e subiti per fascia di minuti"),
  d("partita", "simili", "partita.simili", "Back e lay nelle partite simili"),
  d("partita", "minuti", "partita.diretta", "In diretta: entrare e uscire"),
  d("partita", "minuti", "partita.live", "Minuto per minuto e stadio"),
  d("partita", "minuti", "partita.reazione", "Come reagiscono"),
  d("partita", "statistiche", "partita.profili", "Profilo delle squadre"),
  d("partita", "statistiche", "partita.confronto", "Confronto tra le squadre"),
  d("partita", "statistiche", "partita.scala", "Scala degli Over"),
  d("partita", "statistiche", "partita.segnali", "Segnali"),
  d("partita", "statistiche", "partita.sede", "Casa in casa, ospite in trasferta"),
  d("partita", "statistiche", "partita.storico", "Questa stagione rispetto allo storico"),
  d("partita", "statistiche", "partita.periodo", "Tutte le partite del periodo"),
  d("partita", "tempi", "partita.tempimodello", "Probabilità per tempo"),
  d("partita", "tempi", "partita.tempisquadre", "Gol per tempo delle due squadre"),
  d("partita", "tempi", "partita.incrocio", "Incrocio attacco / difesa per tempo"),
  d("partita", "tempi", "partita.minuti", "Minuti dei gol"),
  d("partita", "forma", "partita.ultime", "Ultime 10 delle due squadre"),
  d("partita", "forma", "partita.h2h", "Scontri diretti"),
  d("partita", "forma", "partita.precedenti", "Precedenti"),
  d("partita", "forma", "partita.posizione", "Posizione nel corso della stagione"),
  d("partita", "forma", "partita.categoria", "Storico per stagione e categoria"),
  d("partita", "forma", "partita.classifica", "Classifica prima della partita"),

  d("lega", "gol", "lega.tre", "Il campionato in tre numeri"),
  d("lega", "gol", "lega.golsquadra", "Statistiche gol per squadra"),
  d("lega", "tempi", "lega.tempi", "Gol per tempo, squadra per squadra"),
  d("lega", "tempi", "lega.minuti", "Minuti dei gol"),

  d("squadra", undefined, "squadra.profilo", "Profilo della stagione"),
  d("squadra", undefined, "squadra.segnali", "Segnali"),
  d("squadra", undefined, "squadra.statistiche", "Statistiche"),
  d("squadra", undefined, "squadra.prossime", "Prossime partite"),
  d("squadra", undefined, "squadra.esatti", "Risultati esatti più frequenti"),
  d("squadra", undefined, "squadra.posizione", "Posizione nel corso della stagione"),
  d("squadra", undefined, "squadra.storico", "Stagione rispetto allo storico"),
  d("squadra", undefined, "squadra.tempi", "Gol e tempi"),
  d("squadra", undefined, "squadra.minuti", "Minuti dei gol"),
  d("squadra", undefined, "squadra.risultati", "Ultimi risultati"),
  d("squadra", undefined, "squadra.categoria", "Storico per stagione e categoria"),
  d("squadra", undefined, "squadra.stagioni", "Andamento per stagione"),
];
const BY_CID = new Map(SECTIONS.map((s) => [s.cid, s]));
/** Spenti nella vista semplice: restano a un tocco, in fondo alla pagina. */
export const SIMPLE_OFF = new Set([
  "partita.punti",
  "partita.poisson", "partita.risultati", "partita.quote", "partita.tuttimercati", "partita.movimenti",
  "partita.simstrategie", "partita.simconfronto", "partita.simminuti",
  "partita.reazione",
  "partita.scala", "partita.segnali", "partita.storico", "partita.periodo",
  "partita.tempisquadre", "partita.incrocio",
  "partita.precedenti", "partita.posizione", "partita.categoria", "partita.classifica",
  "lega.minuti",
  "squadra.segnali", "squadra.statistiche", "squadra.esatti", "squadra.posizione", "squadra.storico", "squadra.tempi", "squadra.minuti", "squadra.categoria", "squadra.stagioni",
]);
export const sectionDef = (cid: string) => BY_CID.get(cid) ?? null;

// ---------- Stato salvato ----------

/** hidden: nascosti a mano; full: "tutti i numeri"; shown: riquadri di SIMPLE_OFF aperti uno per uno nella vista semplice. */
export interface LayoutState { hidden: string[]; shown: string[]; full: boolean; t: number }
const EMPTY: LayoutState = { hidden: [], shown: [], full: false, t: 0 };
const KEY = "ta.layout";

/** Pulisce quello che arriva dal browser o dall'account: solo identificativi conosciuti, senza doppioni. */
export function cleanLayout(raw: unknown): LayoutState {
  if (!raw || typeof raw !== "object") return { ...EMPTY };
  const x = raw as Record<string, unknown>;
  const ids = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((c): c is string => typeof c === "string" && BY_CID.has(c)))] : []);
  const t = typeof x.t === "number" && Number.isFinite(x.t) && x.t >= 0 ? x.t : 0;
  return { hidden: ids(x.hidden), shown: ids(x.shown).filter((c) => SIMPLE_OFF.has(c)), full: x.full === true, t };
}
/** I riquadri che non si vedono adesso: quelli nascosti a mano e, nella vista semplice, quelli spenti in partenza. */
export function offNow(s: LayoutState): Set<string> {
  const off = new Set(s.hidden);
  if (!s.full) for (const c of SIMPLE_OFF) if (!s.shown.includes(c)) off.add(c);
  return off;
}

let state: LayoutState = (() => { try { return cleanLayout(JSON.parse(localStorage.getItem(KEY) ?? "null")); } catch { return { ...EMPTY }; } })();
let hiddenSet = offNow(state);
const subs = new Set<() => void>();
/** Ultima sezione nascosta (per il tasto "Annulla"). */
let last: { cid: string; at: number } | null = null;

function apply(next: LayoutState, push: boolean) {
  state = next;
  hiddenSet = offNow(next);
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* memoria non disponibile */ }
  subs.forEach((f) => f());
  if (push) schedulePush();
}

export const getLayout = () => state;
export const isHidden = (cid: string) => hiddenSet.has(cid);
export const lastHidden = () => last;
export function onLayout(fn: () => void) { subs.add(fn); return () => { subs.delete(fn); }; }

/** Nasconde o mostra una sezione. Gli identificativi sconosciuti vengono ignorati. */
export function setHidden(cid: string, hide: boolean) {
  if (!BY_CID.has(cid) || hiddenSet.has(cid) === hide) return;
  last = hide ? { cid, at: Date.now() } : last?.cid === cid ? null : last;
  // nella vista semplice un riquadro spento in partenza torna semplicemente spento: "tutti i numeri" lo mostrerà
  const opt = SIMPLE_OFF.has(cid) && !state.full, rest = state.hidden.filter((c) => c !== cid), shown = state.shown.filter((c) => c !== cid);
  apply({ ...state, hidden: hide && !opt ? [...rest, cid] : rest, shown: !hide && opt ? [...shown, cid] : opt ? shown : state.shown, t: Date.now() }, true);
}
/** Vista semplice (false) o tutti i numeri (true). Le sezioni nascoste a mano restano nascoste. */
export function setFull(full: boolean) {
  if (state.full === full) return;
  last = null;
  apply({ ...state, full, t: Date.now() }, true);
}
/** Mostra tutto (di una pagina, o di tutta l'app). */
export function showAll(page?: PageKey) {
  const mine = (c: string) => !page || BY_CID.get(c)?.page === page;
  if (![...hiddenSet].some(mine)) return;
  last = null;
  const hidden = state.hidden.filter((c) => !mine(c));
  apply(page ? { ...state, hidden, shown: state.full ? state.shown : [...new Set([...state.shown, ...[...SIMPLE_OFF].filter(mine)])], t: Date.now() } : { ...state, hidden, full: true, t: Date.now() }, true);
}
const inPage = (page: PageKey, tab?: string) => SECTIONS.filter((s) => s.page === page && (tab === undefined || s.tab === tab));
/** Sezioni che non si vedono in una pagina (e scheda, se indicata). */
export const hiddenIn = (page: PageKey, tab?: string) => inPage(page, tab).filter((s) => hiddenSet.has(s.cid));
/** Solo quelle nascoste a mano, e solo quelle spente dalla vista semplice. */
export const mineIn = (page: PageKey, tab?: string) => hiddenIn(page, tab).filter((s) => state.hidden.includes(s.cid));
export const extraIn = (page: PageKey, tab?: string) => hiddenIn(page, tab).filter((s) => !state.hidden.includes(s.cid));
/** In questa pagina la vista semplice cambia qualcosa? */
export const hasExtra = (page: PageKey, tab?: string) => inPage(page, tab).some((s) => SIMPLE_OFF.has(s.cid));

/** Si aggiorna quando cambia qualcosa (anche da un'altra pagina o dall'account). */
export function useLayout() {
  const [, force] = useState(0);
  useEffect(() => { pullOnce(); return onLayout(() => force((x) => x + 1)); }, []);
  return state;
}

export interface ListCols { x12: boolean; ht: boolean; o25: boolean; gg: boolean; desk: string | null; phone: string | null }
/**
 * Colonne della lista partite. desk/phone: colonne della griglia da usare quando se ne nasconde qualcuna
 * (null = nessuna nascosta: resta la griglia normale). Sul telefono 1 · X · 2 non ci stanno comunque.
 */
export function listColumns(hidden: Iterable<string>): ListCols {
  const h = new Set(hidden);
  const x12 = !h.has("home.col.1x2"), ht = !h.has("home.col.ht"), o25 = !h.has("home.col.o25"), gg = !h.has("home.col.gg");
  if (x12 && ht && o25 && gg) return { x12, ht, o25, gg, desk: null, phone: null };
  const np = Number(ht) + Number(o25) + Number(gg), n = (x12 ? 3 : 0) + np;
  return { x12, ht, o25, gg, desk: n ? Array(n).fill("54px").join(" ") : "0px", phone: np ? Array(np).fill("42px").join(" ") : "0px" };
}
export function useListColumns(): ListCols {
  const [, force] = useState(0);
  useEffect(() => { pullOnce(); return onLayout(() => force((x) => x + 1)); }, []);
  return listColumns(hiddenSet);
}

/** Per un componente: la sezione è nascosta? (si ridisegna quando cambia). Senza cid non è mai nascosta. */
export function useHiddenFlag(cid?: string): boolean {
  const [, force] = useState(0);
  useEffect(() => { if (!cid) return; pullOnce(); return onLayout(() => force((x) => x + 1)); }, [cid]);
  return !!cid && hiddenSet.has(cid);
}

// ---------- Account (solo se hai fatto l'accesso) ----------

let timer: ReturnType<typeof setTimeout> | null = null;
function schedulePush() {
  if (!hasStoredSession()) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { timer = null; void pushRemote(); }, 1200);
}
async function pushRemote() {
  try {
    const session = await getSession();
    if (!session) return;
    await (await supa()).from("ta_user_data").upsert(
      { user_id: session.user.id, kind: "settings", key: "layout", value: state, updated_at: new Date().toISOString() },
      { onConflict: "user_id,kind,key" });
  } catch { /* resta salvato nel browser */ }
}
/** All'uscita: la scelta resta su questo dispositivo ma non passa all'account di chi entra dopo. */
export function forgetAccountLayout() {
  if (timer) { clearTimeout(timer); timer = null; }
  pulled = false;
  apply({ ...state, t: 0 }, false);
}
let pulled = false;
function pullOnce() {
  if (pulled || !hasStoredSession()) return;
  pulled = true;
  void (async () => {
    try {
      if (!(await getSession())) return;
      const { data } = await (await supa()).from("ta_user_data").select("value").eq("kind", "settings").eq("key", "layout").maybeSingle();
      if (!data) { if (state.t > 0) schedulePush(); return; }
      const remote = cleanLayout(data.value);
      if (remote.t > state.t) apply(remote, false);
      else if (remote.t < state.t) schedulePush();
    } catch { /* nessuna rete: si usa quello del browser */ }
  })();
}

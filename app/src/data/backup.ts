// Copia completa dei dati personali: un file da conservare fuori dall'app e da cui ripartire.
// Il ripristino confronta il file con l'account prima di scrivere e non cancella mai niente.
import { APP_VERSION } from "../config";
import { extractPersonal, getSession, loadPersonal, supa, uploadPersonal, type UserRow } from "./personal";

export const COPY_FORMAT = "TradingAnalyticsCopia";
const COPY_VERSION = 1;
/** Limiti della tabella ta_user_data (migrazione ta_limiti). */
const MAX_VALUE = 200000, MAX_KEY = 300;

/** Righe che non vanno nella copia: i gol attesi per il server si ricalcolano da soli, la data dell'ultima copia non è un dato. */
const skip = (r: UserRow) => (r.kind === "alert" && r.key === "xg") || (r.kind === "settings" && r.key === "copia");

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const number = (v: unknown) => typeof v === "number" && Number.isFinite(v);
const rule = (v: unknown) => obj(v) && [v.id, v.name, v.when, v.score, v.favSide, v.league, v.side, v.market].every((x) => typeof x === "string") && number(v.minute) && number(v.line);
/** Scelte che stanno solo nel browser, con la forma che devono avere. Elenco chiuso: l'accesso e le risposte salvate dall'app non finiscono mai nel file. */
const LOCAL: Record<string, (v: unknown) => boolean> = {
  "ta.strat.mine": (v) => Array.isArray(v) && v.every(rule),
  "ta.strat.min": (v) => obj(v) && Object.values(v).every(number),
  "ta.schedina": Array.isArray,
  "ta.schedinaStake": number,
  "ta.favLeagues": (v) => Array.isArray(v) && v.every((x) => typeof x === "string"),
  "ta.comm": number,
};
const isLocal = (k: string, v: unknown) => (/^ta\.quotes\.\d+$/.test(k) ? obj(v) && Array.isArray(v.snaps) : Object.hasOwn(LOCAL, k) && LOCAL[k]!(v));

export interface Copy { rows: UserRow[]; local: Record<string, unknown>; at: string | null }

function readLocal(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  try {
    for (const k of Object.keys(localStorage).filter((x) => x.startsWith("ta.")).sort()) {
      try { const v = JSON.parse(localStorage.getItem(k)!) as unknown; if (isLocal(k, v)) out[k] = v; } catch { /* voce illeggibile */ }
    }
  } catch { /* memoria non disponibile */ }
  return out;
}

export function buildCopy(rows: UserRow[], local: Record<string, unknown>, now = new Date()): string {
  const list = rows.filter((r) => !skip(r)).map(({ kind, key, value }) => ({ kind, key, value }));
  return JSON.stringify({ format: COPY_FORMAT, version: COPY_VERSION, app: APP_VERSION, at: now.toISOString(), count: list.length, rows: list, local });
}

/** Legge una copia completa o un vecchio backup della v0.3. Se qualcosa non torna si ferma prima di scrivere. */
export function parseCopy(text: string): Copy {
  let doc: Record<string, unknown>;
  try { doc = JSON.parse(text) as Record<string, unknown>; } catch { throw new Error("Il file è rovinato o incompleto."); }
  if (!doc || typeof doc !== "object") throw new Error("Il file non è una copia di Trading Analytics.");
  if (doc.format !== COPY_FORMAT) return { rows: check(extractPersonal(doc)), local: {}, at: null };
  if (typeof doc.version !== "number" || doc.version > COPY_VERSION) throw new Error("La copia viene da una versione più recente: aggiorna l'app e riprova.");
  if (!Array.isArray(doc.rows) || doc.rows.length !== doc.count) throw new Error("Il file è rovinato o incompleto.");
  const local = obj(doc.local) ? Object.fromEntries(Object.entries(doc.local).filter(([k, v]) => isLocal(k, v))) : {};
  return { rows: check(doc.rows as UserRow[]), local, at: typeof doc.at === "string" ? doc.at : null };
}

function check(rows: UserRow[]): UserRow[] {
  const out = new Map<string, UserRow>();
  for (const r of rows) {
    if (!r || typeof r.kind !== "string" || typeof r.key !== "string" || !r.kind || r.key.length > MAX_KEY) throw new Error("Il file contiene un elemento non valido.");
    if (r.value === null || r.value === undefined || skip(r)) continue;
    if (new TextEncoder().encode(JSON.stringify(r.value)).length > MAX_VALUE) throw new Error("Il file contiene un elemento troppo grande.");
    out.set(id(r), { kind: r.kind, key: r.key, value: r.value });
  }
  return [...out.values()];
}

const id = (r: UserRow) => `${r.kind}\u0000${r.key}`;
/** Stesso contenuto anche se il database ha riordinato i campi. */
const canon = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) =>
  x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x);

export interface RestorePlan { missing: UserRow[]; changed: UserRow[]; same: number }
/** Cosa c'è nel file e non nell'account, cosa è diverso, cosa è già uguale. */
export function comparePlan(file: UserRow[], current: UserRow[]): RestorePlan {
  const now = new Map(current.map((r) => [id(r), canon(r.value)]));
  const plan: RestorePlan = { missing: [], changed: [], same: 0 };
  for (const r of file) {
    const c = now.get(id(r));
    if (c === undefined) plan.missing.push(r);
    else if (c === canon(r.value)) plan.same++;
    else plan.changed.push(r);
  }
  return plan;
}

/** Le scelte del browser si aggiungono: quelle che ci sono già restano; le strategie si uniscono una per una. */
export function mergeLocal(file: Record<string, unknown>, here: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(file)) {
    const mine = here[k];
    if (mine === undefined) out[k] = v;
    else if (k === "ta.strat.mine" && Array.isArray(v) && Array.isArray(mine)) {
      const ids = new Set(mine.map((r: { id?: unknown }) => r?.id)), add = v.filter((r: { id?: unknown }) => r?.id && !ids.has(r.id));
      if (add.length) out[k] = [...mine, ...add];
    }
  }
  return out;
}

// --- collegamento con l'account ---

/** Prepara il file con tutto quello che c'è nell'account e nel browser; segna la data dell'ultima copia. */
export async function makeCopy(): Promise<{ text: string; count: number }> {
  const text = buildCopy(await loadPersonal(), readLocal());
  return { text, count: parseCopy(text).rows.length };
}
/** Copie fatte di notte dal database (migrazione ta_copia_notturna), dalla più recente. Nessuna se la copia automatica è spenta. */
export async function autoCopies(): Promise<{ day: string; items: number }[]> {
  const { data, error } = await (await supa()).from("ta_user_backup").select("day,items").order("day", { ascending: false });
  return error ? [] : (data as { day: string; items: number }[]);
}
export async function readAutoCopy(day: string): Promise<Copy> {
  const { data, error } = await (await supa()).from("ta_user_backup").select("data").eq("day", day).single();
  if (error) throw new Error(error.message);
  return { rows: check((data as { data: UserRow[] }).data), local: {}, at: day };
}
export async function markCopy(at = new Date().toISOString()): Promise<void> {
  const s = await getSession();
  if (s) await (await supa()).from("ta_user_data").upsert({ user_id: s.user.id, kind: "settings", key: "copia", value: { at }, updated_at: at }, { onConflict: "user_id,kind,key" });
}
export const planRestore = async (c: Copy) => ({ ...comparePlan(c.rows, await loadPersonal()), local: Object.keys(mergeLocal(c.local, readLocal())).length });

/** Scrive e poi rilegge dall'account: il ripristino è riuscito solo se non manca più niente. */
export async function restoreCopy(c: Copy, overwrite: boolean, onProgress?: (done: number, all: number) => void): Promise<{ added: number; replaced: number }> {
  const plan = await planRestore(c), over = overwrite ? plan.changed : [], all = plan.missing.length + over.length;
  if (plan.missing.length) await uploadPersonal(plan.missing, (n) => onProgress?.(n, all), true);
  if (over.length) await uploadPersonal(over, (n) => onProgress?.(plan.missing.length + n, all));
  const left = await planRestore(c);
  if (left.missing.length || (overwrite && left.changed.length)) throw new Error(`Mancano ancora ${left.missing.length + (overwrite ? left.changed.length : 0)} elementi: riprova, quelli già scritti non si ripetono.`);
  try {
    for (const [k, v] of Object.entries(mergeLocal(c.local, readLocal()))) {
      const newValue = JSON.stringify(v);
      localStorage.setItem(k, newValue);
      window.dispatchEvent(new StorageEvent("storage", { key: k, newValue })); // la schedina già aperta si rilegge
    }
  } catch { /* memoria piena: i dati dell'account ci sono */ }
  return { added: plan.missing.length, replaced: over.length };
}

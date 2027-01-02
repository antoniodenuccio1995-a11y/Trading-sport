// Stato di Fulvio condiviso tra il menu (sempre caricato) e l'assistente (caricato dopo l'apertura):
// acceso/spento, giri già visti o proposti, posizione. Tutto nel browser, con ripiego se la memoria non c'è.
import type { Trade, TradeSettings } from "../data/trades";
import type { Trial } from "../data/trial";

const K = { on: "ta.fulvio.on", seen: "ta.fulvio.seen", offered: "ta.fulvio.offered", pos: "ta.fulvio.pos", quiet: "ta.fulvio.quiet", disc: "ta.fulvio.disc", auto: "ta.fulvio.auto" };
const read = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v === null ? d : (JSON.parse(v) as T); } catch { return d; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* memoria non disponibile */ } };

/** auto = il parere arriva da solo quando si apre una scheda (una volta per scheda a sessione) */
export interface FulvioPrefs { on: boolean; seen: string[]; offered: string[]; quiet: boolean; auto: boolean }
let prefs: FulvioPrefs = { on: read(K.on, true), seen: read(K.seen, []), offered: read(K.offered, []), quiet: read(K.quiet, false), auto: read(K.auto, true) };
const subs = new Set<() => void>();
export const getPrefs = () => prefs;
export function onPrefs(fn: () => void) { subs.add(fn); return () => { subs.delete(fn); }; }
function set(p: Partial<FulvioPrefs>) {
  prefs = { ...prefs, ...p };
  if (p.on !== undefined) write(K.on, prefs.on);
  if (p.seen) write(K.seen, prefs.seen);
  if (p.offered) write(K.offered, prefs.offered);
  if (p.auto !== undefined) write(K.auto, prefs.auto);
  subs.forEach((f) => f());
}
export const setFulvioOn = (on: boolean) => set({ on });
export const setAutoTalk = (auto: boolean) => set({ auto });
export const markSeen = (id: string) => { if (!prefs.seen.includes(id)) set({ seen: [...prefs.seen, id] }); };
export const markOffered = (id: string) => { if (!prefs.offered.includes(id)) set({ offered: [...prefs.offered, id] }); };
/** "Rivedi i tutorial": i giri tornano nuovi e vengono riproposti alla prima visita. */
export const resetTours = () => set({ seen: [], offered: [] });

/** Posizione di Fulvio come frazioni dello spazio libero (0 = sinistra/alto, 1 = destra/basso). */
export const readPos = (): { fx: number; fy: number } | null => {
  const p = read<{ fx: number; fy: number } | null>(K.pos, null);
  return p && Number.isFinite(p.fx) && Number.isFinite(p.fy) ? { fx: Math.min(1, Math.max(0, p.fx)), fy: Math.min(1, Math.max(0, p.fy)) } : null;
};
export const savePos = (p: { fx: number; fy: number }) => write(K.pos, p);

/** Avvisi di disciplina già mostrati oggi (uno per stato al giorno). */
export const discShown = (key: string) => read<string[]>(K.disc, []).includes(key);
export const markDisc = (key: string) => { const day = key.slice(0, 10); write(K.disc, [...read<string[]>(K.disc, []).filter((k) => k.startsWith(day)), key]); };

// Comandi verso l'assistente (dal menu laterale o da altre pagine).
export type FulvioCmd = { kind: "tour"; id: string } | { kind: "panel" };
const cmdSubs = new Set<(c: FulvioCmd) => void>();
export function onFulvioCmd(fn: (c: FulvioCmd) => void) { cmdSubs.add(fn); return () => { cmdSubs.delete(fn); }; }
export const fulvioCmd = (c: FulvioCmd) => cmdSubs.forEach((f) => f(c));

// Registro trade: chi lo ha già caricato (registro o control room) lo condivide, così Fulvio non fa altre richieste.
export interface TradesSnapshot { list: Trade[]; settings: TradeSettings; trials: Trial[]; at: number }
let trades: TradesSnapshot | null = null;
const tradeSubs = new Set<() => void>();
export const getTrades = () => trades;
export function publishTrades(list: Trade[], settings: TradeSettings, trials = trades?.trials ?? []) { trades = { list, settings, trials, at: Date.now() }; tradeSubs.forEach((f) => f()); }
/** Uscita dall'account: l'assistente dimentica i trade. */
export function forgetTrades() { trades = null; tradeSubs.forEach((f) => f()); }
export function onTrades(fn: () => void) { tradeSubs.add(fn); return () => { tradeSubs.delete(fn); }; }

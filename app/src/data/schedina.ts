// La schedina in costruzione, come sui bookmaker: una giocata per partita (semplice o combo), solo puntate a favore.
// Resta solo in questo browser (non va sul server e non entra nel registro trade).
import { useEffect, useState } from "preact/hooks";
import { compatible, implies, isMarket, market, MARKETS, modelOf, pickLabel, prob, type MatchModel } from "../stats/markets";
import { addToCombo, analyze, legReadings, legStats, readings } from "../stats/schedina";
import { leagueAll, matchForecast } from "../stats/derived";
import type { Forecast } from "../stats/poisson";
import type { Match } from "./types";
import { matchById, teamName } from "./store";

/** Una riga della schedina: una partita con la sua giocata (o una giocata scritta a mano). */
export interface SchedinaLeg {
  id: string;
  matchId: number | null;
  /** giocate sulla stessa partita: una = semplice, più = combo; vuoto se scritta a mano */
  evs: string[];
  /** partita ("Inter – Milan") o descrizione scritta a mano */
  label: string;
  /** giorno della partita (giorni dal 1/1/1970), per l'ordine e la data */
  d: number | null;
  /** probabilità 0–1 scritta a mano (per le giocate dal modello si ricalcola dai gol attesi) */
  p: number | null;
  /** quota inserita da chi gioca (per una combo, la quota della combo): l'app non la riempie mai da sola */
  odd: number | null;
  /** margine del mercato della quota (solo dati vecchi: dalla 1.14 è sempre null) */
  margin: number | null;
  /** gol attesi del modello quando la giocata è stata aggiunta */
  mm: MatchModel | null;
  src: "modello" | "manuale";
}

/** Limite usuale dei bookmaker italiani per il numero di partite in una schedina. */
export const MAX_EVENTS = 30;
/** Vincita massima per schedina indicata dai bookmaker italiani (va controllata nel regolamento di ciascuno). */
export const MAX_WIN = 50000;

const KEY = "ta.schedina";
const num = (x: unknown, lo: number, hi: number) => (typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi ? x : null);
const pair = (x: unknown): [number, number] | null => (Array.isArray(x) && x.length === 2 && num(x[0], 0, 20) !== null && num(x[1], 0, 20) !== null ? [x[0], x[1]] : null);
function cleanModel(x: unknown): MatchModel | null {
  if (!x || typeof x !== "object") return null;
  const r = x as Record<string, unknown>;
  const lh = num(r.lh, 0, 20), la = num(r.la, 0, 20), h1 = pair(r.h1), h2 = pair(r.h2);
  return lh !== null && la !== null && h1 && h2 ? { lh, la, h1, h2, halvesFromData: r.halvesFromData === true } : null;
}
const MARKET_ORDER = new Map(MARKETS.map((s, i) => [s.id, i]));
/** Le giocate di una combo senza doppioni, nell'ordine del palinsesto (1X2 prima di Under/Over, ecc.). */
const order = (evs: string[]) => [...new Set(evs.filter(isMarket))].sort((a, b) => MARKET_ORDER.get(a)! - MARKET_ORDER.get(b)!);
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Legge i dati salvati; quelli della versione 1.12 (una riga per giocata) diventano una riga per partita. */
export function clean(raw: unknown): SchedinaLeg[] {
  if (!Array.isArray(raw)) return [];
  const out: SchedinaLeg[] = [];
  const byMatch = new Map<number, SchedinaLeg>();
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const x = r as Record<string, unknown>;
    if (typeof x.id !== "string" || typeof x.label !== "string") continue;
    const old = !Array.isArray(x.evs);
    const evs = old ? (isMarket(x.ev) ? [x.ev] : []) : (x.evs as unknown[]).filter(isMarket);
    const matchId = num(x.matchId, 1, Number.MAX_SAFE_INTEGER);
    const src = x.src === "manuale" || matchId === null || !evs.length ? "manuale" : "modello";
    // fino alla 1.13 la quota media delle fonti riempiva da sola il campo (e allora c'era il margine): ora contano solo le quote inserite
    const fromSources = num(x.margin, 0, 1) !== null;
    const leg: SchedinaLeg = {
      id: x.id, matchId: src === "manuale" ? null : matchId, evs: src === "manuale" ? [] : evs, label: x.label.slice(0, 80),
      d: num(x.d, 0, 1e6), p: num(x.p, 0, 1), odd: fromSources ? null : num(x.odd, 1, 1e6), margin: null,
      mm: old ? null : cleanModel(x.mm), src,
    };
    if (leg.src === "manuale" && old && typeof x.pick === "string" && x.pick) leg.label = `${leg.label} · ${x.pick}`.slice(0, 80);
    const same = leg.matchId !== null ? byMatch.get(leg.matchId) : undefined;
    const merged = same ? [...new Set([...same.evs, ...leg.evs])] : [];
    if (same && compatible(merged)) {
      // due righe sulla stessa partita (versione 1.12): diventano una combo senza le giocate già comprese, la quota va riscritta
      same.evs = order(merged.filter((e, _, all) => !implies(all.filter((x) => x !== e), e)));
      same.odd = null; same.margin = null;
      continue;
    }
    // giocate che non possono uscire insieme (es. "1" e "X" della 1.12): restano due righe, la pagina avvisa
    if (leg.matchId !== null) byMatch.set(leg.matchId, leg);
    out.push(leg);
  }
  return out.slice(0, MAX_EVENTS + 10);
}

let legs: SchedinaLeg[] = (() => { try { return clean(JSON.parse(localStorage.getItem(KEY) ?? "[]")); } catch { return []; } })();
const subs = new Set<() => void>();
function save(next: SchedinaLeg[]) {
  legs = next;
  try { localStorage.setItem(KEY, JSON.stringify(legs)); } catch { /* memoria non disponibile */ }
  subs.forEach((f) => f());
}

// la schedina cambiata in un'altra finestra si vede anche qui (e non viene cancellata dal salvataggio successivo)
if (typeof window !== "undefined") window.addEventListener("storage", (e) => {
  if (e.key !== KEY) return;
  try { legs = clean(JSON.parse(e.newValue ?? "[]")); } catch { legs = []; }
  subs.forEach((f) => f());
});

export const getLegs = () => legs;
export function onLegs(fn: () => void) { subs.add(fn); return () => { subs.delete(fn); }; }
export const legFor = (matchId: number) => legs.find((l) => l.matchId === matchId) ?? null;
export const hasPick = (matchId: number, ev: string) => !!legFor(matchId)?.evs.includes(ev);
export const removeLeg = (id: string) => save(legs.filter((l) => l.id !== id));
export const updateLeg = (id: string, p: Partial<Pick<SchedinaLeg, "odd" | "p">>) =>
  save(legs.map((l) => (l.id === id ? { ...l, ...p, margin: p.odd !== undefined && p.odd !== l.odd ? null : l.margin } : l)));
export const clearLegs = () => save([]);
export function addManual(label: string, p: number | null, odd: number | null) {
  if (legs.length >= MAX_EVENTS) return false;
  save([...legs, { id: newId(), matchId: null, evs: [], label, d: null, p, odd, margin: null, mm: null, src: "manuale" }]);
  return true;
}

/** Il modello da usare per una riga: quello salvato quando è stata aggiunta, altrimenti quello attuale della partita. */
function modelFor(l: SchedinaLeg): MatchModel | null {
  if (l.mm) return l.mm;
  const m = l.matchId ? matchById(l.matchId) : null;
  const fc = m ? matchForecast(m) : null;
  return fc ? modelOf(fc) : null;
}
/** Probabilità della riga (del modello, o scritta a mano). */
export function legP(l: SchedinaLeg): number | null {
  if (l.src === "manuale") return l.p;
  const m = modelFor(l);
  return m ? prob(l.evs, m) : l.p;
}
export const legPick = (l: SchedinaLeg) => (l.src === "manuale" ? "" : pickLabel(l.evs));

export interface PickResult { ok: boolean; msg: string | null }
const q = (id: string) => `«${market(id)?.label ?? id}»`;
/**
 * Tocca una giocata della partita: se c'è la toglie, altrimenti la aggiunge. Se la partita è già in schedina con
 * un'altra giocata, diventano una combo (una sola riga, una sola quota), come sui bookmaker.
 */
export function togglePick(m: Match, fc: Forecast, ev: string): PickResult {
  const cur = legFor(m.id);
  const mm = modelOf(fc);
  if (cur && cur.evs.includes(ev)) {
    const evs = cur.evs.filter((e) => e !== ev);
    if (!evs.length) { removeLeg(cur.id); return { ok: true, msg: null }; }
    save(legs.map((l) => (l.id === cur.id ? { ...l, evs, mm, odd: null, margin: null, p: prob(evs, mm) } : l)));
    return { ok: true, msg: evs.length === 1 ? "Giocata cambiata: inserisci la nuova quota." : "Combo cambiata: inserisci la nuova quota." };
  }
  if (cur) {
    const r = addToCombo(cur.evs, ev, mm);
    if (r.impossible) return { ok: false, msg: `${q(ev)} e ${cur.evs.map(q).join(" + ")} non possono uscire insieme.` };
    if (r.redundant) return { ok: false, msg: `${q(ev)} è già compresa in ${cur.evs.map(q).join(" + ")}.` };
    const evs = order([...cur.evs.filter((e) => !r.replaces.includes(e)), ev]);
    const single = evs.length === 1;
    save(legs.map((l) => (l.id === cur.id ? { ...l, evs, mm, odd: null, margin: null, p: r.p } : l)));
    const swap = r.replaces.length ? `${q(ev)} sostituisce ${r.replaces.map(q).join(" e ")}.` : "";
    return { ok: true, msg: single ? `${swap} Inserisci la nuova quota.` : `${swap ? `${swap} ` : ""}Combo: ${pickLabel(evs)}. Inserisci la quota della combo.` };
  }
  if (legs.length >= MAX_EVENTS) return { ok: false, msg: `Massimo ${MAX_EVENTS} partite: è il limite dei bookmaker.` };
  save([...legs, {
    id: newId(), matchId: m.id, evs: [ev], label: `${teamName(m.h)} – ${teamName(m.a)}`, d: m.d,
    p: prob([ev], mm), odd: null, margin: null, mm, src: "modello",
  }]);
  return { ok: true, msg: null };
}
/** Toglie una giocata da una combo (dalla pagina Schedina). */
export function removePick(id: string, ev: string) {
  const l = legs.find((x) => x.id === id);
  if (!l) return;
  const evs = l.evs.filter((e) => e !== ev);
  if (!evs.length) { removeLeg(id); return; }
  save(legs.map((x) => (x.id === id ? { ...x, evs, odd: null, margin: null } : x)));
}

/** Le righe, aggiornate quando cambiano (anche da un'altra pagina). */
export function useLegs() {
  const [, force] = useState(0);
  useEffect(() => onLegs(() => force((x) => x + 1)), []);
  return legs;
}

/** Il conto completo (per la pagina e per il capitano): analisi, statistiche di stagione per riga, letture in ordine d'importanza. */
export function report(list: SchedinaLeg[], stake?: number) {
  const withP = list.map((l) => ({ ...l, p: legP(l) }));
  const a = analyze(withP);
  // la vincita si ferma a MAX_WIN: il valore atteso si calcola con la quota che conta davvero per questo importo
  const cap = stake && stake > 0 ? MAX_WIN / stake : null;
  if (cap !== null && a.combo.odd !== null && a.combo.odd > cap) a.combo = { ...a.combo, ev: a.combo.p !== null ? a.combo.p * cap - 1 : null };
  const stats = list.map((l) => { const m = l.matchId ? matchById(l.matchId) : null; return m && l.evs.length ? legStats(l.evs, m, leagueAll(m.lg)) : null; });
  const named = withP.map((l) => ({ ...l, name: l.src === "manuale" ? l.label : `${l.label} · ${pickLabel(l.evs)}` }));
  return { a, ps: withP.map((l) => l.p), stats, notes: [...readings(a.combo), ...legReadings(a, named, stats)] };
}

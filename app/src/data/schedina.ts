// La schedina in costruzione: resta solo in questo browser (non va sul server e non entra nel registro trade).
import { useEffect, useState } from "preact/hooks";
import { analyze, EVS, legReadings, legStats, readings, type Ev } from "../stats/schedina";
import { leagueAll } from "../stats/derived";
import { matchById } from "./store";

export interface SchedinaLeg {
  id: string;
  matchId: number | null;
  ev: Ev | null;
  /** partita ("Inter – Milan") o descrizione scritta a mano */
  label: string;
  /** giocata ("1", "Over 2,5"…) */
  pick: string;
  /** giorno della partita (giorni dal 1/1/1970), per l'ordine e la data */
  d: number | null;
  /** probabilità 0–1 (modello o a mano) */
  p: number | null;
  odd: number | null;
  margin: number | null;
  lh: number | null; la: number | null;
  src: "modello" | "manuale";
}

const KEY = "ta.schedina";
const num = (x: unknown, lo: number, hi: number) => (typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi ? x : null);
function clean(raw: unknown): SchedinaLeg[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r): SchedinaLeg[] => {
    if (!r || typeof r !== "object") return [];
    const x = r as Record<string, unknown>;
    if (typeof x.id !== "string" || typeof x.label !== "string" || typeof x.pick !== "string") return [];
    return [{
      id: x.id, label: x.label.slice(0, 80), pick: x.pick.slice(0, 40),
      matchId: num(x.matchId, 1, Number.MAX_SAFE_INTEGER), ev: EVS.includes(x.ev as Ev) ? (x.ev as Ev) : null, d: num(x.d, 0, 1e6),
      p: num(x.p, 0, 1), odd: num(x.odd, 1, 1e6), margin: num(x.margin, 0, 1), lh: num(x.lh, 0, 20), la: num(x.la, 0, 20),
      src: x.src === "manuale" ? "manuale" : "modello",
    }];
  }).slice(0, 40);
}
let legs: SchedinaLeg[] = (() => { try { return clean(JSON.parse(localStorage.getItem(KEY) ?? "[]")); } catch { return []; } })();
const subs = new Set<() => void>();
function save(next: SchedinaLeg[]) {
  legs = next;
  try { localStorage.setItem(KEY, JSON.stringify(legs)); } catch { /* memoria non disponibile */ }
  subs.forEach((f) => f());
}

export const getLegs = () => legs;
export function onLegs(fn: () => void) { subs.add(fn); return () => { subs.delete(fn); }; }
export const findLeg = (matchId: number, ev: Ev) => legs.find((l) => l.matchId === matchId && l.ev === ev) ?? null;
export function addLeg(l: Omit<SchedinaLeg, "id">) {
  if (l.matchId !== null && l.ev && findLeg(l.matchId, l.ev)) return;
  save([...legs, { ...l, id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` }]);
}
export const removeLeg = (id: string) => save(legs.filter((l) => l.id !== id));
export const updateLeg = (id: string, p: Partial<Pick<SchedinaLeg, "odd" | "p">>) =>
  save(legs.map((l) => (l.id === id ? { ...l, ...p, margin: p.odd !== undefined && p.odd !== l.odd ? null : l.margin } : l)));
export const clearLegs = () => save([]);

/** Le scelte, aggiornate quando cambiano (anche da un'altra pagina). */
export function useLegs() {
  const [, force] = useState(0);
  useEffect(() => onLegs(() => force((x) => x + 1)), []);
  return legs;
}

/** Il conto completo (per la pagina e per il capitano): analisi, statistiche di stagione per scelta, letture in ordine d'importanza. */
export function report(list: SchedinaLeg[]) {
  const a = analyze(list);
  const stats = list.map((l) => { const m = l.matchId ? matchById(l.matchId) : null; return m && l.ev ? legStats(l.ev, m, leagueAll(m.lg)) : null; });
  const named = list.map((l) => ({ ...l, name: l.pick ? `${l.label} · ${l.pick}` : l.label }));
  const base = readings(a.combo);
  return { a, stats, notes: [...base.slice(0, 1), ...legReadings(a, named, stats), ...base.slice(1)] };
}

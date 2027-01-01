// Quote lette sull'exchange e scritte durante la partita (1.42): vale sempre l'ultima, per entrare e per uscire.
// Solo su questo dispositivo. Non entrano nella stima: si confronterebbe la quota con sé stessa.
export type OddSide = "back" | "lay";
export interface LiveOdd { v: number; t: number; min: number; h: number; a: number }
type Saved = Record<string, Record<string, LiveOdd>>;

const KEY = "ta.liveq", DAY = 864e5;
export const ODD_FRESH = 5 * 60000;

/** La quota vale ancora? Con un gol, o dopo 5 minuti, il prezzo sull'exchange è un altro. */
export const freshOdd = (o: LiveOdd | null, at: { h: number; a: number }, now = Date.now()) => !!o && o.h === at.h && o.a === at.a && now - o.t < ODD_FRESH;

const read = (): Saved => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {}; } catch { return {}; } };
const subs = new Set<() => void>();
export const onLiveOdds = (fn: () => void) => { subs.add(fn); return () => { subs.delete(fn); }; };

export const liveOdd = (id: number, k: string, side: OddSide): LiveOdd | null => read()[id]?.[`${k}|${side}`] ?? null;
export function setLiveOdd(id: number, k: string, side: OddSide, o: LiveOdd | null) {
  const all = read(), one = { ...all[id] }, now = o?.t ?? Date.now();
  if (o) one[`${k}|${side}`] = o; else delete one[`${k}|${side}`];
  // le partite di ieri non servono più
  const keep = Object.fromEntries(Object.entries(all).filter(([x, r]) => x !== String(id) && Object.values(r).some((y) => now - y.t < DAY)));
  try { localStorage.setItem(KEY, JSON.stringify(Object.keys(one).length ? { ...keep, [id]: one } : keep)); } catch { /* memoria piena */ }
  subs.forEach((fn) => fn());
}

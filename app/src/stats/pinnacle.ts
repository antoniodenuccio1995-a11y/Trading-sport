// Probabilità senza margine dalle quote Pinnacle, usate solo come prezzo di riferimento (mai per giocarci).
import type { Match } from "../data/types";

export interface PinnacleFair { home: number | null; draw: number | null; away: number | null; over: number | null; under: number | null }
/** close = chiusura (solo a partita finita), open = al momento del file, best = chiusura se c'è, altrimenti apertura. */
export type PinnacleWhen = "best" | "open" | "close";

const ok = (x?: number | null): x is number => typeof x === "number" && Number.isFinite(x) && x > 1;

/** Metodo proporzionale: 1/quota diviso per la somma del gruppo. Serve il gruppo completo. */
function fair(qs: (number | null | undefined)[]): (number | null)[] {
  if (!qs.every(ok)) return qs.map(() => null);
  const inv = (qs as number[]).map((q) => 1 / q), s = inv.reduce((a, b) => a + b, 0);
  return inv.map((x) => x / s);
}

function pick(m: Match, when: PinnacleWhen) {
  const open = { x: [m.ph, m.pd, m.pa], ou: [m.po, m.pu] }, close = { x: [m.pch, m.pcd, m.pca], ou: [m.pco, m.pcu] };
  if (when === "open") return open;
  if (when === "close") return close;
  return { x: close.x.every(ok) ? close.x : open.x, ou: close.ou.every(ok) ? close.ou : open.ou };
}

/** Probabilità Pinnacle senza margine per 1X2 e Over/Under 2,5; null se mancano tutte le quote. */
export function pinnacleFair(m: Match, when: PinnacleWhen = "best"): PinnacleFair | null {
  const q = pick(m, when);
  const [home, draw, away] = fair(q.x), [over, under] = fair(q.ou);
  if (home === null && over === null) return null;
  return { home, draw, away, over, under };
}

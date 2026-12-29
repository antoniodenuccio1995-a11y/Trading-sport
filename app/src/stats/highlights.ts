// Quando una percentuale è alta davvero (1.38): stima ricavata dalle quote prese prima del via, confrontata con le altre partite.
// Verde = una partita su sette arriva così in alto; rosso = una su sette così in basso. Soglie e "uscito" misurati su
// 10.322 partite 2024/25–2025/26 (stesse conclusioni nelle due stagioni). La percentuale della stagione delle due squadre
// invece non basta: con il gol nel 1° tempo sopra il 75% è poi arrivato nel 71% delle partite, contro il 70% di media.
import { played, type Match } from "../data/types";
import { canJudge, preGoals, type PreGoals } from "./implied";
import { SECOND_HALF } from "./live";
import { probabilities } from "./poisson";

export type HiKey = "ht05" | "o15" | "o25" | "u25" | "gg";
export interface HiDef {
  k: HiKey; label: string;
  /** da qui in su verde, da qui in giù rosso */
  hi: number; lo: number;
  /** quante volte su 100 esce di solito, e quante quando è verde */
  avg: number; real: number;
}
export const HI: Record<HiKey, HiDef> = {
  ht05: { k: "ht05", label: "Gol nel 1° tempo", hi: 0.75, lo: 0.65, avg: 71, real: 79 },
  o15: { k: "o15", label: "Over 1,5", hi: 0.83, lo: 0.7, avg: 75, real: 87 },
  o25: { k: "o25", label: "Over 2,5", hi: 0.6, lo: 0.42, avg: 52, real: 66 },
  u25: { k: "u25", label: "Under 2,5", hi: 0.58, lo: 0.4, avg: 48, real: 59 },
  gg: { k: "gg", label: "Goal (GG)", hi: 0.59, lo: 0.465, avg: 54, real: 63 },
};

/** Le probabilità dei gol dalla stessa stima del minuto per minuto. */
export function estimates(g: Pick<PreGoals, "lh" | "la">): Record<HiKey, number> & { ht15: number; h2: number; h215: number; o35: number; home: number; draw: number; away: number; top: { score: string; p: number }[] } {
  const p = probabilities(g.lh, g.la), t1 = (g.lh + g.la) * (1 - SECOND_HALF), t2 = (g.lh + g.la) * SECOND_HALF;
  return {
    ht05: 1 - Math.exp(-t1), ht15: 1 - Math.exp(-t1) * (1 + t1), h2: 1 - Math.exp(-t2), h215: 1 - Math.exp(-t2) * (1 + t2),
    o15: p.o15, o25: p.o25, u25: 1 - p.o25, o35: p.o35, gg: p.btts, home: p.home, draw: p.draw, away: p.away, top: p.top,
  };
}

export type Level = "hi" | "lo" | "mid";
/** Alta, bassa o nella media; null se la stima non parte dalle quote (lì la percentuale è troppo imprecisa per colorarla). */
export function level(k: HiKey, p: number, src: PreGoals["src"]): Level | null {
  if (!canJudge(src, k)) return null;
  return p >= HI[k].hi ? "hi" : p <= HI[k].lo ? "lo" : "mid";
}
/** Classe colore delle caselle, la stessa delle altre tabelle. */
export const levelClass = (l: Level | null) => (l === "hi" ? "h5" : l === "lo" ? "h1" : "");

export interface Watch { m: Match; tags: { k: HiKey; p: number }[]; score: number }
/** Partite non ancora giocate con almeno una percentuale verde, dalla più staccata dalla media. */
export function watchlist(matches: Match[], goals: (m: Match) => PreGoals | null = (m) => preGoals(m, null)): Watch[] {
  const out: Watch[] = [];
  for (const m of matches) {
    if (played(m)) continue;
    const g = goals(m);
    if (!g || g.src !== "quote") continue;
    const e = estimates(g), tags = (["ht05", "o25", "gg", "u25"] as HiKey[]).filter((k) => level(k, e[k], g.src) === "hi").map((k) => ({ k, p: e[k] }));
    if (tags.length) out.push({ m, tags, score: Math.max(...tags.map((t) => (100 * t.p - HI[t.k].avg) / (100 * HI[t.k].hi - HI[t.k].avg))) });
  }
  return out.sort((a, b) => b.score - a.score || (a.m.ko ?? 0) - (b.m.ko ?? 0));
}

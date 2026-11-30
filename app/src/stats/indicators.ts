// Indicatori in più rispetto alle percentuali: forma relativa, dominio dei tiri in porta, indice di fortuna, serie in corso.
// Sono letture descrittive dei dati passati, non previsioni: il testo nell'app lo dice sempre.
import { played, type Match } from "../data/types";
import type { Agg } from "./team";

/** Forma relativa (come SoccerSTATS): punti a partita nelle ultime `last` partite meno quelli di tutto il periodo. */
export function relativeForm(list: Match[], team: number, last = 8): { all: number; recent: number; diff: number; n: number } | null {
  const pl = list.filter(played);
  if (pl.length < last + 2) return null;
  const pts = (m: Match) => { const f = m.h === team ? m.fh! : m.fa!, a = m.h === team ? m.fa! : m.fh!; return f > a ? 3 : f === a ? 1 : 0; };
  const all = pl.reduce((s, m) => s + pts(m), 0) / pl.length;
  const r = pl.slice(-last), recent = r.reduce((s, m) => s + pts(m), 0) / r.length;
  return { all, recent, diff: recent - all, n: r.length };
}

/** Quota dei tiri in porta a favore (SoTR): sopra 0,5 la squadra tira in porta più degli avversari. */
export const sotr = (g: Agg) => (g.soN >= 3 && g.soF + g.soA > 0 ? g.soF / (g.soF + g.soA) : null);

/**
 * Indice di fortuna (PDO): % di tiri in porta trasformati + % di tiri in porta parati, × 1000.
 * Intorno a 1000 è la norma; molto sopra o molto sotto tende a tornare verso 1000 (fortuna o sfortuna che non dura).
 */
export function pdo(g: Agg): number | null {
  if (g.soN < 5 || g.soF <= 0 || g.soA <= 0) return null;
  return Math.round(((g.soGf / g.soF) + (1 - g.soGa / g.soA)) * 1000);
}

export interface Streak { key: string; label: string; n: number; good: boolean | null }
const RULES: { key: string; label: string; ok: (f: number, a: number) => boolean; good: boolean | null }[] = [
  { key: "unbeaten", label: "risultati utili di fila", ok: (f, a) => f >= a, good: true },
  { key: "wins", label: "vittorie di fila", ok: (f, a) => f > a, good: true },
  { key: "winless", label: "partite senza vincere", ok: (f, a) => f <= a, good: false },
  { key: "losses", label: "sconfitte di fila", ok: (f, a) => f < a, good: false },
  { key: "o25", label: "partite di fila con Over 2,5", ok: (f, a) => f + a > 2, good: null },
  { key: "u25", label: "partite di fila con Under 2,5", ok: (f, a) => f + a < 3, good: null },
  { key: "btts", label: "partite di fila con GG", ok: (f, a) => f > 0 && a > 0, good: null },
  { key: "nobtts", label: "partite di fila senza GG", ok: (f, a) => !(f > 0 && a > 0), good: null },
  { key: "scored", label: "partite di fila a segno", ok: (f) => f > 0, good: true },
  { key: "cs", label: "partite di fila a porta inviolata", ok: (_f, a) => a === 0, good: true },
  { key: "fts", label: "partite di fila senza segnare", ok: (f) => f === 0, good: false },
];

/** Serie in corso (dalla partita più recente all'indietro), solo quelle di almeno `min` partite, le più lunghe prima. */
export function streaks(list: Match[], team: number, min = 3): Streak[] {
  const pl = list.filter(played);
  const out: Streak[] = [];
  for (const r of RULES) {
    let n = 0;
    for (let i = pl.length - 1; i >= 0; i--) {
      const m = pl[i], f = m.h === team ? m.fh! : m.fa!, a = m.h === team ? m.fa! : m.fh!;
      if (!r.ok(f, a)) break;
      n++;
    }
    if (n >= min) out.push({ key: r.key, label: r.label, n, good: r.good });
  }
  // "risultati utili" contiene già le vittorie, "senza vincere" le sconfitte: si tiene la più informativa se uguali
  const drop = new Set<string>();
  const get = (k: string) => out.find((x) => x.key === k)?.n ?? 0;
  if (get("wins") && get("wins") === get("unbeaten")) drop.add("unbeaten");
  if (get("losses") && get("losses") === get("winless")) drop.add("winless");
  return out.filter((x) => !drop.has(x.key)).sort((a, b) => b.n - a.n);
}

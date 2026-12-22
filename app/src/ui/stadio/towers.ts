// Torri dello stadio: quanto è alta ognuna e cosa c'è scritto sopra. Solo conti, senza grafica (provati nei test).
import type { LiveProb, NextGoal } from "../../stats/live";

export type StageView = "esito" | "gol" | "risultati";
export type Side = "h" | "x" | "a";
/** Quello che la scena deve mostrare: i numeri arrivano già calcolati, gli stessi della tabella. */
export interface StageState { view: StageView; min: number; h: number; a: number; p: LiveProb; next: NextGoal }
/** v = altezza sul campo; `on` = torre su cui è appoggiata; `label` = targhetta. */
export interface Tower { k: string; x: number; z: number; w: number; side: Side; v: number; on?: string; label?: string; big?: boolean }

export const pct = (v: number) => (v > 0 && v < 0.005 ? "<1%" : `${Math.round(v * 100)}%`);
/** Nomi lunghi su due righe, divisi allo spazio più vicino a metà. */
export function twoLines(name: string): string[] {
  if (name.length <= 13 || !name.includes(" ")) return [name];
  const cuts = [...name].flatMap((c, i) => (c === " " ? [i] : [])), mid = name.length / 2;
  const at = cuts.reduce((a, b) => (Math.abs(b - mid) < Math.abs(a - mid) ? b : a));
  return [name.slice(0, at), name.slice(at + 1)];
}
/** Altezza di una probabilità del 100% nelle prime due viste. */
export const FULL = { esito: 56, gol: 46 };
const top = (s: StageState) => Math.max(0.14, s.p.top[0].p);
/** Distanza tra due tacche: 10 punti (5 nei risultati esatti, dove le torri si adattano alla più alta). */
export const notch = (s: StageState) => (s.view === "risultati" ? (32 * 0.05) / top(s) : FULL[s.view] / 10);
/** Partita iniziata: le squadre giocano. Alla vigilia sono schierate. */
export const playing = (s: Pick<StageState, "min" | "h" | "a">) => s.min > 0 || s.h + s.a > 0;

export function towers(s: StageState): Tower[] {
  const { p } = s;
  if (s.view === "esito") {
    return ([["1", -31, "h", p.home], ["x", 0, "x", p.draw], ["2", 31, "a", p.away]] as [string, number, Side, number][])
      .map(([k, x, side, v]) => ({ k: `e${k}`, x, z: -7, w: 13, side, v: v * FULL.esito, label: pct(v), big: true }));
  }
  if (s.view === "gol") {
    return s.next.marks.flatMap((m, i): Tower[] => {
      if (!m.p) return []; // quarto d'ora già passato
      const at = { x: -43.75 + i * 17.5, z: -8 };
      return [{ ...at, k: `gh${i}`, w: 10.6, side: "h", v: m.h * FULL.gol }, { ...at, k: `ga${i}`, w: 10.4, side: "a", v: m.a * FULL.gol, on: `gh${i}`, label: pct(m.p) }];
    });
  }
  // risultati finali ancora possibili: da zero a quattro gol in più per squadra
  const best = p.top.slice(0, 3).map((x) => x.score), mx = top(s);
  return Array.from({ length: 25 }, (_, n): Tower => {
    const i = Math.floor(n / 5), j = n % 5, h = s.h + i, a = s.a + j, v = p.grid[i][j];
    return { k: `r${i}${j}`, x: -34 + i * 17, z: 11 - j * 10.4, w: 7.4, side: h > a ? "h" : h === a ? "x" : "a", v: (v / mx) * 32, label: best.includes(`${h}-${a}`) ? `${h}–${a} · ${pct(v)}` : undefined };
  });
}

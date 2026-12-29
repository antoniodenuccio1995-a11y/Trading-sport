// Elenco unico delle statistiche di squadra, in gruppi: lo usano le tabelle e la vista a barre.
import { pdo, sotr } from "../../stats/indicators";
import { avg, pct, type Agg } from "../../stats/team";

/** pct = percentuale (0–100), num = media con due decimali, int = numero intero. heat: verde se alto ("up") o se basso ("down"). */
export interface Metric {
  label: string; f: (g: Agg) => number | null; unit: "pct" | "num" | "int"; heat?: "up" | "down" | null; hint?: string;
  /** nel confronto tra squadre non c'è un lato "migliore" (Over, GG, totali: più alto non vuol dire meglio) */
  neutral?: boolean;
  /** quota sui tiri, non sulle partite: colore a soglie fisse */
  share?: boolean;
}
export interface Group { title: string; rows: Metric[] }

const P = (label: string, f: (g: Agg) => number | null, heat: "up" | "down" | null = "up", hint?: string): Metric => ({ label, f, unit: "pct", heat, hint });
const N = (label: string, f: (g: Agg) => number | null, heat: "up" | "down" | null = null, hint?: string): Metric => ({ label, f, unit: "num", heat, hint });

export const GROUPS: Group[] = [
  { title: "Risultati", rows: [
    N("Punti a partita", (g) => avg(g.pts, g.n), "up"),
    P("Vittorie", (g) => pct(g.w, g.n)),
    P("Pareggi", (g) => pct(g.d, g.n), null),
    P("Sconfitte", (g) => pct(g.l, g.n), "down"),
    P("Vince con 2+ gol di scarto", (g) => pct(g.w2, g.n), null),
    P("Vince a porta inviolata", (g) => pct(g.wtn, g.n), null),
  ] },
  { title: "Gol", rows: [
    N("Gol fatti (media)", (g) => avg(g.gf, g.n), "up"),
    N("Gol subiti (media)", (g) => avg(g.ga, g.n), "down"),
    N("Gol totali (media)", (g) => avg(g.gf + g.ga, g.n)),
    P("Segna almeno 2 gol", (g) => pct(g.f2, g.n), null),
    P("Subisce almeno 2 gol", (g) => pct(g.a2, g.n), null),
    P("Entrambe segnano (GG)", (g) => pct(g.btts, g.n)),
    P("GG + Over 2,5", (g) => pct(g.bttsO25, g.n), null),
    P("Porta inviolata", (g) => pct(g.cs, g.n)),
    P("Non ha segnato", (g) => pct(g.fts, g.n), "down"),
    P("Finite 0-0", (g) => pct(g.nil, g.n), null),
  ] },
  { title: "Scala degli Over", rows: [
    P("Over 0,5", (g) => pct(g.o05, g.n)),
    P("Over 1,5", (g) => pct(g.o15, g.n)),
    P("Over 2,5", (g) => pct(g.o25, g.n)),
    P("Over 3,5", (g) => pct(g.o35, g.n)),
    P("Over 4,5", (g) => pct(g.o45, g.n), null),
    P("Over 5,5", (g) => pct(g.o55, g.n), null),
    P("Over 6,5", (g) => pct(g.o65, g.n), null),
  ] },
  { title: "Primo e secondo tempo", rows: [
    N("1° tempo: gol medi", (g) => avg(g.htGf + g.htGa, g.htN)),
    P("1° tempo: Over 0,5", (g) => pct(g.ht05, g.htN)),
    P("1° tempo: Over 1,5", (g) => pct(g.ht15, g.htN)),
    P("1° tempo: GG", (g) => pct(g.btts1, g.htN), null),
    P("In vantaggio all'intervallo", (g) => pct(g.htW, g.htN)),
    P("2° tempo: Over 0,5", (g) => pct(g.sh05, g.htN)),
    P("2° tempo: Over 1,5", (g) => pct(g.sh15, g.htN)),
    P("Segna in entrambi i tempi", (g) => pct(g.sBoth, g.htN), null),
  ] },
  { title: "Gioco", rows: [
    N("Tiri a favore (media)", (g) => avg(g.shF, g.shN), "up"),
    N("Tiri contro (media)", (g) => avg(g.shA, g.shN), "down"),
    N("Tiri in porta a favore", (g) => avg(g.soF, g.soN), "up"),
    N("Tiri in porta contro", (g) => avg(g.soA, g.soN), "down"),
    { ...P("Quota dei tiri in porta (SoTR)", (g) => { const v = sotr(g); return v === null ? null : v * 100; }, "up",
      "Tiri in porta della squadra sul totale dei tiri in porta della partita: sopra il 50% domina."), share: true },
    { label: "Indice di fortuna (PDO)", f: (g) => pdo(g), unit: "int",
      hint: "Gol sui tiri in porta + parate, × 1000. Normale intorno a 1000: molto sopra = sta andando meglio di quanto gioca (tende a calare), molto sotto = il contrario." },
    N("Corner a favore (media)", (g) => avg(g.coF, g.coN), "up"),
    N("Corner contro (media)", (g) => avg(g.coA, g.coN), "down"),
    N("Corner totali (media)", (g) => avg(g.coF + g.coA, g.coN)),
    N("Cartellini gialli (media)", (g) => avg(g.yeF, g.yeN)),
    N("Gialli totali (media)", (g) => avg(g.yeF + g.yeA, g.yeN)),
  ] },
];

export const ALL_METRICS = GROUPS.flatMap((g) => g.rows);

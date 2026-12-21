import { teamName } from "../../data/store";
import type { Match } from "../../data/types";
import { matrix } from "../../stats/poisson";
import { Card, fmtNum } from "../components/common";

const MAX = 5; // l'ultima riga e l'ultima colonna raccolgono "5 o più"
/** Probabilità dei risultati esatti in una griglia 0…5+ (casa in riga, ospite in colonna). La somma resta 1. */
export function scoreGrid(lh: number, la: number): number[][] {
  const g = Array.from({ length: MAX + 1 }, () => new Array<number>(MAX + 1).fill(0));
  matrix(lh, la).forEach((row, i) => row.forEach((p, j) => { g[Math.min(i, MAX)][Math.min(j, MAX)] += p; }));
  return g;
}
const lab = (i: number) => (i === MAX ? `${MAX}+` : String(i));

export function ScoreMap({ m, fc }: { m: Match; fc: { lh: number; la: number } }) {
  const g = scoreGrid(fc.lh, fc.la), top = Math.max(...g.flat());
  const H = teamName(m.h), A = teamName(m.a);
  return (
    <Card title="Mappa dei risultati esatti" cid="partita.risultati">
      <div class="smap-col">Gol {A}</div>
      <table class="smap" aria-label={`Probabilità dei risultati esatti: ${H} in riga, ${A} in colonna`}>
        <thead><tr><td />{g.map((_, j) => <th key={j} scope="col">{lab(j)}</th>)}</tr></thead>
        <tbody>{g.map((row, i) => (
          <tr key={i}><th scope="row">{lab(i)}</th>{row.map((p, j) => (
            <td key={j} class={i === j ? "x" : ""} title={`${H} ${lab(i)} – ${lab(j)} ${A}: ${`${fmtNum(p * 100, 1)}%`}`} style={`--k:${Math.round((p / top) * 45)}%`}>{p < 0.005 ? "·" : Math.round(p * 100)}</td>
          ))}</tr>
        ))}</tbody>
      </table>
      <p class="note">In riga i gol di {H}, in colonna quelli di {A}; valori in %, il punto vuol dire meno di 0,5%. Più è acceso, più è probabile. Bordo = pareggi. Anche il risultato più probabile esce circa {Math.round(top * 100)} volte su 100.</p>
    </Card>
  );
}

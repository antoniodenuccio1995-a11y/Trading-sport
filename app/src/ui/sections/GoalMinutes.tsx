// Minuti dei gol: in quali fasce di gioco arrivano i gol (stagione in corso, dove la fonte li ha).
import { useMemo, useState } from "preact/hooks";
import { dateShort } from "../../data/dates";
import { getStore, teamName } from "../../data/store";
import { played, type Match } from "../../data/types";
import { BANDS, goalTimes, median, minuteAgg, minuteLeagues, minuteStatus, type Goal, type MinuteAgg } from "../../stats/minutes";
import { pct } from "../../stats/team";
import { Card, PctTd, Seg } from "../components/common";
import { CompLegend, CompTag, VenueTag } from "../components/comp";
import { href } from "../router";

/** Una colonna: con `team` le partite sono di quella squadra (si possono filtrare casa/trasferta). */
export interface MinCol { label: string; list: Match[]; team?: number }
type Venue = "all" | "h" | "a";

export const MINUTES_NOTE = "Minuti della stagione in corso, da ESPN e Open Matchday: contano solo le partite con tutti i minuti (oggi mancano Romania e Croazia). Per una squadra: gol fatti e subiti, in tutte le competizioni.";

const byVenue = (list: Match[], team: number | undefined, v: Venue) =>
  team === undefined || v === "all" ? list : list.filter((m) => (v === "h" ? m.h === team : m.a === team));

function useMinuteLeagues() {
  const s = getStore();
  return useMemo(() => minuteLeagues(s.matches), [s.matches]);
}

/** Sei barre: quota dei gol in ogni fascia, con la linea dell'intervallo. */
function Bars({ a }: { a: MinuteAgg }) {
  const max = Math.max(1, ...a.byBand);
  return (
    <svg class="mbars" viewBox="0 0 96 30" role="img" aria-label={`Gol per fascia: ${a.byBand.join(", ")}`}>
      {a.byBand.map((v, i) => {
        const h = Math.max(1.5, (v / max) * 26);
        return <rect key={i} x={i * 16 + (i > 2 ? 2 : 0)} y={28 - h} width={12} height={h} rx={2} />;
      })}
      <line x1="48" x2="48" y1="0" y2="30" class="ht-line" />
    </svg>
  );
}

export function GoalMinutes({ cols: all, title = "Minuti dei gol", cid }: { cols: MinCol[]; title?: string; cid?: string }) {
  const lgs = useMinuteLeagues();
  const [venue, setVenue] = useState<Venue>("all");
  const hasTeam = all.some((c) => c.team !== undefined);
  const cols = all.map((c) => ({ ...c, list: byVenue(c.list, c.team, venue) }));
  const aggs = cols.map((c) => minuteAgg(c.list, lgs));
  const tools = hasTeam && (
    <div class="min-tools">
      <Seg label="Partite della squadra" value={venue} onChange={setVenue} options={[["all", "Tutte"], ["h", "In casa"], ["a", "In trasferta"]]} />
    </div>
  );
  if (aggs.every((a) => a.n === 0) && venue === "all") {
    return <Card title={title} cid={cid}><p class="muted">Minuti dei gol non disponibili per queste partite.</p><p class="note">{MINUTES_NOTE}</p></Card>;
  }
  const row = (label: string, f: (a: MinuteAgg) => number, invert = false) => (
    <tr><td class="l">{label}</td>{aggs.map((a, i) => <PctTd key={i} v={a.n ? pct(f(a), a.n) : null} n={a.n} invert={invert} />)}</tr>
  );
  const playedN = cols.map((c) => c.list.filter(played).length);
  return (
    <Card flush title={title} cid={cid}>
      {tools}
      <div class="tw"><table class="t mint">
        <thead><tr><th class="l">Nelle partite di…</th>{cols.map((c) => <th key={c.label}>{c.label}</th>)}</tr></thead>
        <tbody>
          <tr><td class="l">Distribuzione dei gol <span class="muted">(1° | 2° tempo)</span></td>{aggs.map((a, i) => <td key={i}>{a.n ? <Bars a={a} /> : "—"}</td>)}</tr>
          {BANDS.map((b, k) => row(`Gol tra ${b.label}`, (a) => a.matchBand[k]))}
          {row("Primo gol entro il 30'", (a) => a.firstBy30)}
          {row("Almeno un gol dopo il 75'", (a) => a.after75)}
          {row("Gol nel recupero", (a) => a.stoppage)}
          {row("Finite 0-0", (a) => a.noGoal, true)}
          <tr><td class="l">Minuto del primo gol (mediana)</td>{aggs.map((a, i) => { const md = median(a.first); return <td key={i}>{md === null ? "—" : `${Math.round(md)}'`}</td>; })}</tr>
          <tr class="ref"><td class="l">Partite con tutti i minuti</td>{aggs.map((a, i) => <td key={i} class="muted" title={`${a.n} partite con tutti i minuti su ${playedN[i]} giocate`}>{a.n} <span class="hide-s">su {playedN[i]}</span></td>)}</tr>
        </tbody>
      </table></div>
      {hasTeam && <MinuteCheck cols={cols.filter((c) => c.team !== undefined)} />}
      <p class="note" style="padding:0 14px 12px">{MINUTES_NOTE}{venue !== "all" && hasTeam ? ` Filtro ${venue === "h" ? "in casa" : "in trasferta"}: vale per le squadre, non per il campionato.` : ""}</p>
    </Card>
  );
}

/** Controllo partita per partita: quali partite contano e perché le altre no. */
function MinuteCheck({ cols }: { cols: MinCol[] }) {
  const lists = cols.map((c) => ({ ...c, rows: c.list.filter(played).slice().reverse() }));
  const tot = lists.reduce((s, c) => s + c.rows.length, 0);
  if (!tot) return null;
  const ok = lists.reduce((s, c) => s + c.rows.filter((m) => minuteStatus(m).kind === "ok").length, 0);
  return (
    <details class="min-check">
      <summary>Controlla le partite ({ok} su {tot} con tutti i minuti)</summary>
      {lists.map((c) => (
        <div key={c.label}>
          {lists.length > 1 && <h3>{c.label}</h3>}
          <div class="tw"><table class="t"><tbody>{c.rows.map((m) => {
            const st = minuteStatus(m), home = m.h === c.team;
            const opp = home ? m.a : m.h;
            return (
              <tr key={m.id}>
                <td class="l"><span class="lm-date">{dateShort(m.d)}<CompTag code={m.lg} /></span></td>
                <td class="l"><VenueTag home={home} /></td>
                <td class="l fixture">{teamName(opp)}</td>
                <td><a href={href(["partita", m.id])}><b>{m.fh}–{m.fa}</b></a></td>
                <td class={`l st ${st.kind}`}>{st.kind === "ok" ? "✓ tutti" : st.kind === "part" ? `${st.have} su ${st.goals}` : "nessuno"}</td>
              </tr>
            );
          })}</tbody></table></div>
          <CompLegend codes={c.rows.map((m) => m.lg)} />
        </div>
      ))}
    </details>
  );
}

const minLabel = (x: Goal) => (x.half === 1 && x.min > 45 ? `45+${x.min - 45}` : x.min > 90 ? `90+${x.min - 90}` : `${x.min}`) + "'";

/**
 * Linea del tempo dei gol di una partita giocata (se la fonte ha i minuti): gol della casa sopra la linea,
 * dell'ospite sotto, nei colori delle due squadre; sotto, il tabellino con punteggio progressivo e marcatore.
 * Se la squadra non si può sapere il gol resta neutro.
 */
export function GoalTimeline({ m }: { m: Match }) {
  const g = goalTimes(m);
  if (!g || !g.length) return null;
  const pos = (x: Goal) => Math.min(99, (x.half === 1 ? Math.min(x.min, 47) / 95 : (Math.max(x.min, 46) + 2) / 95) * 100);
  // etichette vicine sullo stesso lato: una più in alto (o più in basso) dell'altra
  const last: Record<string, { p: number; l: number }> = {}, lvl: number[] = [];
  g.forEach((x, i) => {
    const k = x.side === "a" ? "a" : "h", p = pos(x), prev = last[k];
    lvl[i] = prev && p - prev.p < 7 && prev.l === 0 ? 1 : 0;
    last[k] = { p, l: lvl[i] };
  });
  const team = (x: Goal) => (x.side === "h" ? teamName(m.h) : x.side === "a" ? teamName(m.a) : "squadra non indicata");
  const desc = (x: Goal) => `${minLabel(x)} ${team(x)}${x.score ? ` ${x.score[0]}–${x.score[1]}` : ""}${x.by ? ` (${x.by})` : ""}`;
  const row = (x: Goal, i: number) => (
    <li key={i} class={`gtl-row ${x.side ?? "n"}`} title={desc(x)}>
      <i class="gtl-dot" /><span class="gtl-min">{minLabel(x)}</span>{x.score && <b>{x.score[0]}–{x.score[1]}</b>}{x.by && <span class="gtl-by">{x.by}</span>}
    </li>
  );
  const home = g.filter((x) => x.side === "h"), away = g.filter((x) => x.side === "a"), unk = g.filter((x) => !x.side);
  const sided = home.length + away.length > 0;
  return (
    <div class={`gtl${away.length || unk.length ? " has-below" : ""}`} aria-label={`Gol: ${g.map(desc).join(", ")}`}>
      <div class="gtl-track"><span class="gtl-ht" style="left:50.5%" title="Intervallo" />
        {g.map((x, i) => (
          <span key={i} class={`gtl-goal ${x.side ?? "n"}${lvl[i] ? " up2" : ""}`} style={`left:${pos(x).toFixed(1)}%`} title={desc(x)}><b>{minLabel(x)}</b></span>
        ))}
      </div>
      <div class="gtl-scale"><span>0'</span><span>45'</span><span>90'</span></div>
      {sided && (
        <div class="gtl-list">
          <ul aria-label={`Gol di ${teamName(m.h)}`}>{home.map((x) => row(x, g.indexOf(x)))}</ul>
          <ul class="away" aria-label={`Gol di ${teamName(m.a)}`}>{away.map((x) => row(x, g.indexOf(x)))}</ul>
        </div>
      )}
      {unk.length > 0 && (
        <p class="note gtl-note">{sided ? `Gol al ${unk.map(minLabel).join(", ")}: la fonte non indica la squadra.` : "La fonte dà i minuti ma non chi ha segnato."}</p>
      )}
    </div>
  );
}

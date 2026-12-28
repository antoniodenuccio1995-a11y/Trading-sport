// Partite simili (scheda "Simili" della partita): confronto campionato / casa / trasferta,
// gol fatti per fascia di minuti, back e lay degli esiti nelle partite con la stessa fascia di quota.
import { useMemo } from "preact/hooks";
import { leagueName, teamName } from "../../data/store";
import { played, type Match } from "../../data/types";
import { BANDS as MIN_BANDS, goalTimes } from "../../stats/minutes";
import { BANDS, groupOf, similar, type Outcome, type OutcomeRow } from "../../stats/similar";
import { MIN_N } from "../../stats/strategies";
import { MatchStrategies } from "./MatchStrategies";
import { Card, PctTd, Seg, fmtOdd, usePref, useStore } from "../components/common";

const nP = (n: number) => `${n.toLocaleString("it-IT")} ${n === 1 ? "partita" : "partite"}`;
const n1 = (v: number) => v.toFixed(1).replace(".", ",");
const sgn = (v: number) => `${v < 0 ? "−" : v > 0 ? "+" : ""}${n1(Math.abs(v))}%`;
const OUT: Record<Outcome, string> = { "1": "1", X: "X", "2": "2", o25: "Over 2,5", u25: "Under 2,5" };

/** Le partite in cui la squadra di casa vince, segna, ecc. (sempre dal punto di vista della partita: 1 = casa). */
interface Freq { n: number; one: number; x: number; two: number; hs: number; as: number; gg: number; o25: number; cleanH: number; cleanA: number }
function freq(list: Match[]): Freq {
  const f: Freq = { n: 0, one: 0, x: 0, two: 0, hs: 0, as: 0, gg: 0, o25: 0, cleanH: 0, cleanA: 0 };
  for (const m of list) {
    if (!played(m)) continue;
    const h = m.fh!, a = m.fa!;
    f.n++; if (h > a) f.one++; else if (h === a) f.x++; else f.two++;
    if (h) f.hs++; if (a) f.as++; if (h && a) f.gg++; if (h + a >= 3) f.o25++; if (!a) f.cleanH++; if (!h) f.cleanA++;
  }
  return f;
}

type Period = "all" | "season";

export function SimilarTab({ m }: { m: Match }) {
  const s = useStore();
  const [period, setPeriod] = usePref<Period>("simili.periodo", "all");
  const [scope, setScope] = usePref<"lg" | "all">("simili.ambito", "lg");
  const [sf] = usePref<{ commission?: number }>("strat.f", {});
  const comm = sf.commission ?? 5;
  const g = groupOf(m);
  const inPeriod = (x: Match) => x.d < m.d && x.id !== m.id && (period === "all" || x.s === m.s);
  const cols = useMemo(() => {
    const lg = g ? (s.matches.filter((x) => x.lg === m.lg && inPeriod(x)).filter((x) => { const y = groupOf(x); return y && y.fav === g.fav && y.band === g.band; })) : [];
    const home = (s.byTeam.get(m.h) ?? []).filter((x) => x.h === m.h && inPeriod(x));
    const away = (s.byTeam.get(m.a) ?? []).filter((x) => x.a === m.a && inPeriod(x));
    return { lg, home, away };
  }, [m.id, s.matches, period]);
  const sim = useMemo(() => similar(m, s.matches, scope === "lg" ? m.lg : null, comm), [m.id, s.matches, scope, comm]);
  const H = teamName(m.h), A = teamName(m.a);
  const bandTxt = g ? `${g.fav === "h" ? "favorita in casa" : "favorita in trasferta"}, quota ${BANDS[g.band].label}` : null;
  const F = [freq(cols.lg), freq(cols.home), freq(cols.away)];
  const row = (label: string, k: keyof Freq) => (
    <tr><td class="l">{label}</td>{F.map((f, i) => <PctTd key={i} v={f.n ? (100 * (f[k] as number)) / f.n : null} n={f.n} />)}</tr>
  );
  return (
    <>
      <MatchStrategies m={m} />

      <Card title="Campionato, casa e trasferta" cid="partita.simconfronto" right={<Seg<Period> label="Periodo" value={period} onChange={setPeriod} options={[["all", "Dal 2021"], ["season", "Stagione"]]} />}>
        <p class="note sim-intro">{g ? <>Partite di {leagueName(m.lg)} con la stessa situazione di quota ({bandTxt}), {H} in casa e {A} in trasferta. Sempre dal punto di vista della partita: 1 = vince {H}.</> : "Mancano le quote 1 e 2: si confrontano solo le due squadre."}</p>
        <div class="tw"><table class="t sim-t">
          <thead><tr><th class="l" /><th>{leagueName(m.lg)}<small>stessa fascia</small></th><th>{H}<small>in casa</small></th><th>{A}<small>in trasferta</small></th></tr></thead>
          <tbody>
            {row("1", "one")}{row("X", "x")}{row("2", "two")}
            {row(`Segna ${H}`, "hs")}{row(`Segna ${A}`, "as")}
            {row("Gol di entrambe (GG)", "gg")}{row("Over 2,5", "o25")}
            {row(`${H} senza subire`, "cleanH")}{row(`${A} senza subire`, "cleanA")}
            <tr class="ref"><td class="l">Base</td>{F.map((f, i) => <td key={i} class="muted">{nP(f.n)}{f.n < 30 ? <><br />pochi dati</> : null}</td>)}</tr>
          </tbody>
        </table></div>
      </Card>

      <ScoredByBand m={m} home={cols.home} away={cols.away} />

      <Card title="Back e lay nelle partite simili" cid="partita.simili" right={sim && <Seg<"lg" | "all"> label="Campionati" value={scope} onChange={setScope} options={[["lg", "Questo"], ["all", "Tutti"]]} />}>
        {!sim ? <p class="empty">Mancano le quote 1 e 2 di questa partita.</p> : <SimTable rows={sim.rows} n={sim.n} band={bandTxt!} comm={comm} lg={scope === "lg" ? leagueName(m.lg) : "tutti i campionati"} />}
      </Card>
    </>
  );
}

function SimTable({ rows, n, band, comm, lg }: { rows: OutcomeRow[]; n: number; band: string; comm: number; lg: string }) {
  const verdict = (side: "back" | "lay", now: number | null, be: number | null) => {
    if (!now || !be) return <td class="muted">—</td>;
    const good = side === "back" ? now > be : now < be;
    return <td class={good ? "pos" : "neg"} title={side === "back" ? "Nel back serve una quota sopra quella di pareggio" : "Nel lay serve una quota sotto quella di pareggio"}>{fmtOdd(now)}</td>;
  };
  return (
    <>
      <p class="note sim-intro">{nP(n)} di {lg} con {band}. {n < MIN_N ? "Pochi dati: numeri da leggere con cautela." : ""}</p>
      <div class="sub-h">Back</div>
      <div class="tw"><table class="t sim-t">
        <thead><tr><th class="l">Esito</th><th>Uscito</th><th>Rendimento</th><th>Pari a</th><th>Oggi</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.k}><td class="l">{OUT[r.k]}</td><td>{r.n ? `${Math.round(r.p * 100)}%` : "—"}<small class="muted"> ±{Math.round(r.margin * 100)}</small></td>
            <td class={r.back ? (Math.abs(r.back.roi) <= r.back.err ? "muted" : r.back.roi > 0 ? "pos" : "neg") : ""}>{r.back ? sgn(r.back.roi) : "—"}</td>
            <td>{fmtOdd(r.back?.be)}</td>{verdict("back", r.nowBack, r.back?.be ?? null)}</tr>
        ))}</tbody>
      </table></div>
      <div class="sub-h">Lay (Betfair, dal 2024/25)</div>
      <div class="tw"><table class="t sim-t">
        <thead><tr><th class="l">Esito</th><th>Partite</th><th>Rendimento</th><th>Pari a</th><th>Oggi</th></tr></thead>
        <tbody>{rows.filter((r) => r.k === "1" || r.k === "X" || r.k === "2").map((r) => (
          <tr key={r.k}><td class="l">{OUT[r.k]}</td><td>{r.lay ? r.lay.n : 0}</td>
            <td class={r.lay ? (Math.abs(r.lay.roi) <= r.lay.err ? "muted" : r.lay.roi > 0 ? "pos" : "neg") : ""}>{r.lay ? sgn(r.lay.roi) : "—"}</td>
            <td>{fmtOdd(r.lay?.be)}</td>{verdict("lay", r.nowLay, r.lay?.be ?? null)}</tr>
        ))}</tbody>
      </table></div>
      <p class="note">Rendimento: ripetendo la giocata su tutte queste partite, con la quota di chiusura (media bookmaker per il back, Betfair con commissione {String(comm).replace(".", ",")}% per il lay). In grigio quando può essere caso. "Pari a": la quota alla quale si va in pari con la percentuale uscita. "Oggi" in verde se la quota di oggi sta dalla parte giusta (back sopra, lay sotto). Letture del passato, non previsioni.</p>
    </>
  );
}

/** In quante partite la squadra segna almeno un gol in ogni fascia: casa in casa, ospite in trasferta. */
function ScoredByBand({ m, home, away }: { m: Match; home: Match[]; away: Match[] }) {
  const agg = (list: Match[], side: "h" | "a") => {
    const by = [0, 0, 0, 0, 0, 0], con = [0, 0, 0, 0, 0, 0];
    let n = 0;
    for (const x of list) {
      const g = goalTimes(x);
      if (!g || g.some((y) => !y.side)) continue;
      n++;
      const mine = new Set(g.filter((y) => y.side === side).map((y) => y.band)), theirs = new Set(g.filter((y) => y.side !== side).map((y) => y.band));
      mine.forEach((b) => by[b]++); theirs.forEach((b) => con[b]++);
    }
    return { n, by, con };
  };
  const a = [agg(home, "h"), agg(away, "a")];
  if (!a[0].n && !a[1].n) return null;
  const names = [`${teamName(m.h)} in casa`, `${teamName(m.a)} in trasferta`];
  return (
    <Card title="Gol fatti e subiti per fascia di minuti" cid="partita.simminuti">
      <div class="sim-bands">
        {a.map((x, i) => (
          <div key={i} class={`sim-band ${i ? "a" : "h"}`}>
            <div class="sim-band-h"><b>{names[i]}</b><span class="muted">{nP(x.n)}</span></div>
            {x.n ? MIN_BANDS.map((b, k) => {
              const f = (100 * x.by[k]) / x.n, c = (100 * x.con[k]) / x.n;
              return (
                <div key={k} class="sim-row">
                  <span class="sim-lbl">{b.label}</span>
                  <span class="sim-track" title={`Segna nel ${Math.round(f)}% · subisce nel ${Math.round(c)}%`}><i class="f" style={`width:${f}%`} /><i class="c" style={`width:${c}%`} /></span>
                  <span class="sim-v">{Math.round(f)}%<small> · {Math.round(c)}%</small></span>
                </div>
              );
            }) : <p class="muted">Minuti dei gol non disponibili.</p>}
          </div>
        ))}
      </div>
      <p class="note">Barra piena: partite in cui segna almeno un gol nella fascia. Barra sottile: partite in cui ne subisce almeno uno. Solo partite con tutti i minuti e la squadra di ogni gol (oggi soprattutto la stagione in corso).</p>
    </Card>
  );
}

// Partite simili (scheda "Simili" della partita): confronto campionato / casa / trasferta,
// gol fatti per fascia di minuti, back e lay degli esiti nelle partite con la stessa fascia di quota.
import { useMemo } from "preact/hooks";
import { leagueName, teamName } from "../../data/store";
import { played, type Match } from "../../data/types";
import { BANDS as MIN_BANDS, goalTimes } from "../../stats/minutes";
import { BANDS, OUTCOME_GROUPS, groupOf, similar, type Outcome, type OutcomeRow } from "../../stats/similar";
import { MIN_N, breakEven } from "../../stats/strategies";
import { MatchStrategies } from "./MatchStrategies";
import { oddSource, type CurrentOdds, type OddKey, type OddNow } from "../../data/currentOdds";
import { Card, PctTd, Seg, fmtOdd, useComm, usePref, useStore } from "../components/common";
import { href } from "../router";

const nP = (n: number) => `${n.toLocaleString("it-IT")} ${n === 1 ? "partita" : "partite"}`;
const n1 = (v: number) => v.toFixed(1).replace(".", ",");
const OUT: Record<Outcome, string> = {
  "1": "1", X: "X", "2": "2", o05: "Over 0,5", u05: "Under 0,5", o15: "Over 1,5", u15: "Under 1,5", o25: "Over 2,5", u25: "Under 2,5",
  o35: "Over 3,5", u35: "Under 3,5", gg: "Goal (GG)", ng: "No goal (NG)", o05h1: "Over 0,5", u05h1: "Under 0,5", o15h1: "Over 1,5", u15h1: "Under 1,5",
  o05h2: "Over 0,5", u05h2: "Under 0,5", o15h2: "Over 1,5", u15h2: "Under 1,5",
};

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

export function SimilarTab({ m, odds }: { m: Match; odds?: CurrentOdds }) {
  const s = useStore();
  const [period, setPeriod] = usePref<Period>("simili.periodo", "all");
  const [scope, setScope] = usePref<"lg" | "all">("simili.ambito", "lg");
  const [comm] = useComm();
  const g = groupOf(m);
  const inPeriod = (x: Match) => x.d < m.d && x.id !== m.id && (period === "all" || x.s === m.s);
  const cols = useMemo(() => {
    const lg = g ? (s.matches.filter((x) => x.lg === m.lg && inPeriod(x)).filter((x) => { const y = groupOf(x); return y && y.fav === g.fav && y.band === g.band; })) : [];
    const home = (s.byTeam.get(m.h) ?? []).filter((x) => x.h === m.h && inPeriod(x));
    const away = (s.byTeam.get(m.a) ?? []).filter((x) => x.a === m.a && inPeriod(x));
    return { lg, home, away, base: s.matches.filter((x) => x.lg === m.lg && inPeriod(x)) };
  }, [m, s.matches, period]);
  const sim = useMemo(() => similar(m, s.matches, scope === "lg" ? m.lg : null, comm), [m, s.matches, scope, comm]);
  const H = teamName(m.h), A = teamName(m.a);
  const bandTxt = g ? `${g.fav === "h" ? "favorita in casa" : "favorita in trasferta"}, quota ${BANDS[g.band].label}` : null;
  const F = [freq(cols.lg), freq(cols.home), freq(cols.away)], B = freq(cols.base);
  const row = (label: string, k: keyof Freq) => (
    <tr><td class="l">{label}</td>{F.map((f, i) => <PctTd key={i} v={f.n ? (100 * f[k]) / f.n : null} avg={B.n ? (100 * B[k]) / B.n : null} n={f.n} />)}</tr>
  );
  return (
    <>
      <MatchStrategies m={m} odds={odds} />

      <Card title="Campionato, casa e trasferta" cid="partita.simconfronto" right={<Seg<Period> label="Periodo" value={period} onChange={setPeriod} options={[["all", "Dal 2021"], ["season", "Stagione"]]} />}>
        <p class="note sim-intro">{g ? <>Partite di {leagueName(m.lg)} con la stessa situazione di quota ({bandTxt}), {H} in casa e {A} in trasferta. Sempre dal punto di vista della partita: 1 = vince {H}.</> : <>Mancano le quote 1 e 2: si confrontano solo le due squadre. <a href={href(["partita", m.id], { tab: "mercati" })}>Scrivile in Mercati</a> per avere anche le partite con la stessa quota.</>}</p>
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
        <p class="note">Verde o rosso: più o meno spesso della media di {leagueName(m.lg)}.</p>
      </Card>

      <ScoredByBand m={m} home={cols.home} away={cols.away} />

      <Card title="Back e lay nelle partite simili" cid="partita.simili" right={sim && <Seg<"lg" | "all"> label="Campionati" value={scope} onChange={setScope} options={[["lg", "Questo"], ["all", "Tutti"]]} />}>
        {!sim ? <p class="empty">Mancano le quote 1 e 2 di questa partita. <a href={href(["partita", m.id], { tab: "mercati" })}>Scrivile in Mercati</a> (back o lay, basta una delle due) e qui compaiono le partite simili.</p> : <SimTable rows={sim.rows} n={sim.n} band={bandTxt!} comm={comm} odds={odds} lg={scope === "lg" ? leagueName(m.lg) : "tutti i campionati"} />}
      </Card>
    </>
  );
}

function SimTable({ rows, n, band, comm, lg, odds }: { rows: OutcomeRow[]; n: number; band: string; comm: number; lg: string; odds?: CurrentOdds }) {
  const [grp, setGrp] = usePref<string>("simili.gruppo", "esito");
  const G = OUTCOME_GROUPS.find((g) => g.id === grp) ?? OUTCOME_GROUPS[0];
  // quota di oggi con la sua commissione: la quota di pareggio si ricalcola con quella (una quota tua di un exchange la paga anche nel back)
  const today = (side: "back" | "lay", r: OutcomeRow): { v: number | null; o: OddNow | null; c: number } => {
    const k = r.k as string;
    const o = !odds ? null : side === "back" ? (odds.back[k as OddKey] !== undefined ? odds.back[k as OddKey] : odds.other(k, "b"))
      : k === "1" || k === "X" || k === "2" ? odds.lay[k] : odds.other(k, "l");
    const v = o?.v ?? (side === "back" ? r.nowBack : r.nowLay);
    return { v, o, c: side === "lay" ? (o && o.src === "tua" ? o.comm : comm) : o?.comm ?? 0 };
  };
  const pBack = (r: OutcomeRow) => r.back?.p ?? r.p, pLay = (r: OutcomeRow) => r.lay?.p ?? 1 - r.p;
  const shown = rows.filter((r) => G.keys.includes(r.k) && r.n > 0);
  // da dove vengono le quote di oggi, in una riga: "1 tua, Betfair 11:21 · le altre media, 06/11 07:55"
  const srcs = new Map<string, string[]>();
  for (const r of shown) for (const side of ["back", "lay"] as const) {
    const o = today(side, r).o;
    if (o) { const k = oddSource(o), l = srcs.get(k) ?? srcs.set(k, []).get(k)!; l.push(`${side === "lay" ? "lay " : ""}${OUT[r.k]}`); }
  }
  const srcLine = [...srcs.entries()].map(([k, l]) => `${l.join(", ")}: ${k}`).join(" · ");
  return (
    <>
      <p class="note sim-intro">{nP(n)} di {lg} con {band}, come questa.{n < MIN_N ? " Sono poche: numeri da leggere con cautela." : ""}</p>
      <div class="sim-grp"><Seg<string> label="Mercati" value={G.id} onChange={setGrp} options={OUTCOME_GROUPS.map((g) => [g.id, g.label])} /></div>
      <div class="tw"><table class="t sim-t sim-bl">
        <thead><tr><th class="l">Giocata</th><th>Uscita</th><th>Back<small>da quota</small></th><th>Lay<small>fino a</small></th><th>Oggi</th><th>Passato<small>su 100 €</small></th></tr></thead>
        <tbody>{shown.map((r) => {
          const tb = today("back", r), tl = today("lay", r);
          const bb = breakEven("back", pBack(r), tb.c), bl = breakEven("lay", pLay(r), tl.c);
          const gb = tb.v && bb ? tb.v > bb : null, gl = tl.v && bl ? tl.v < bl : null;
          return (
            <tr key={r.k}>
              <td class="l">{OUT[r.k]}</td>
              <td>{Math.round(r.p * 100)}%<small class="muted"> ±{Math.round(r.margin * 100)}</small></td>
              <td>{fmtOdd(bb)}</td>
              <td>{fmtOdd(bl)}</td>
              <td class="sim-now">
                {tb.v || tl.v ? <>
                  {tb.v ? <span class={gb === null ? "muted" : gb ? "pos" : "neg"}>{fmtOdd(tb.v)}</span> : null}
                  {tl.v ? <small class="muted"><br />lay <span class={gl === null ? "muted" : gl ? "pos" : "neg"}>{fmtOdd(tl.v)}</span></small> : null}
                </> : <span class="muted">—</span>}
              </td>
              <td class="sim-past">{r.back ? <Gain x={r.back} /> : <span class="muted">—</span>}{r.lay && <small class="muted"><br />lay <Gain x={r.lay} /></small>}</td>
            </tr>
          );
        })}</tbody>
      </table></div>
      {srcLine && <p class="note sim-srcs">Quote di oggi · {srcLine}</p>}
      <ul class="note sim-help">
        <li><b>Back da quota</b> / <b>Lay fino a</b>: le quote alle quali vai in pari con quella percentuale di uscita, commissione compresa. <b>Oggi</b> in verde se la quota conviene, in rosso se no.</li>
        <li><b>Su 100 €</b>: euro guadagnati (+) o persi (−) ogni 100 €, giocandola sempre in queste partite. C'è solo per 1 X 2 e Over/Under 2,5, gli unici mercati con le quote del passato. In grigio se può essere caso.</li>
        <li>Quota di oggi: la più recente tra la tua (scheda Mercati) e quella scaricata. Letture del passato, non previsioni.</li>
      </ul>
    </>
  );
}

function Gain({ x }: { x: { roi: number; err: number } }) {
  return <span class={Math.abs(x.roi) <= x.err ? "muted" : x.roi > 0 ? "pos" : "neg"}>{`${x.roi < 0 ? "−" : x.roi > 0 ? "+" : ""}${n1(Math.abs(x.roi))}`}</span>;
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
      <p class="note">Barra piena: partite in cui segna almeno un gol nella fascia. Barra sottile: partite in cui ne subisce almeno uno. Solo partite con tutti i minuti e la squadra di ogni gol (dal 2021/22).</p>
    </Card>
  );
}

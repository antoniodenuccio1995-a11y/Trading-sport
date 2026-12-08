import { useMemo, useState } from "preact/hooks";
import { dateShort, dayLong, kickoffTime } from "../../data/dates";
import { leagueName, matchById, teamName } from "../../data/store";
import { played, type Match as M } from "../../data/types";
import { leagueAll, matchForecast } from "../../stats/derived";
import { implied, type Forecast } from "../../stats/poisson";
import { standings } from "../../stats/standings";
import { h2h, leagueTeamAgg, teamAgg, teamMatches } from "../../stats/team";
import { h2hSummary } from "../../stats/h2h";
import { Card, Form, Pager, Seg, Tabs, TeamLink, fmtOdd, fmtPct, heat, usePaged, usePref, useStore } from "../components/common";
import { CompareBars, CompareLegend, OverLadder, Signals } from "../sections/Compare";
import { PeriodSeg, periodLabel, periodSeasons, type Period } from "../components/period";
import { href, type Route } from "../router";
import { MatchHalves } from "../sections/Halves";
import { MarketCompare } from "../sections/Market";
import { HistoryRankChart, SeasonRankChart } from "../sections/RankCharts";
import { StandingsTable } from "../sections/StandingsTable";
import { TeamBadge } from "../components/badge";
import { StatTable } from "../sections/StatTable";
import { GoalMinutes, GoalTimeline } from "../sections/GoalMinutes";
import { matchInsights } from "../../stats/insights";
import { MatchProfiles } from "../sections/Profiles";
import { MatchMoves } from "../sections/OddsMoves";
import { minuteLeagues } from "../../stats/minutes";
import { getStore } from "../../data/store";
import { AddLeg, AllMarkets, SlipBar } from "../sections/SchedinaAdd";

const TABS: [string, string][] = [["panoramica", "Panoramica e mercato"], ["statistiche", "Statistiche"], ["tempi", "Gol e tempi"], ["classifica", "Classifica"], ["forma", "Forma e precedenti"]];

export function MatchPage({ route }: { route: Route }) {
  useStore();
  const m = matchById(Number(route.path[1]));
  if (!m) return <Card><p class="empty">Partita non trovata nell'archivio.</p></Card>;
  return <Analysis m={m} tab={route.q.get("tab") ?? "panoramica"} />;
}

function Analysis({ m, tab }: { m: M; tab: string }) {
  const all = leagueAll(m.lg);
  const done = played(m);
  const season = useMemo(() => all.filter((x) => x.s === m.s), [all, m.s]);
  const fc = matchForecast(m);
  const table = useMemo(() => standings(season, "all", m.d, teamName), [season, m.d]);
  const posH = table.find((r) => r.team === m.h), posA = table.find((r) => r.team === m.a);

  return (
    <>
      <p class="muted" style="margin:0 0 8px"><a href={href(["lega", m.lg], { s: m.s })}>{leagueName(m.lg)}</a> · {m.s} · {dayLong(m.d)} · ore {kickoffTime(m.ko)}</p>
      <Card>
        <div class="vs">
          <div><TeamBadge id={m.h} size={64} /><div class="tn"><TeamLink id={m.h} season={m.s} badge={false} /></div><div class="muted">{posH ? `${posH.pos}° · ${posH.pts} pt` : ""} <Form list={posH?.form ?? []} /></div></div>
          <div class="big">{done ? `${m.fh} – ${m.fa}` : "vs"}{done && m.hh !== null && <div class="muted" style="font-size:13px;font-weight:600">1° tempo {m.hh}–{m.ha}</div>}</div>
          <div><TeamBadge id={m.a} size={64} /><div class="tn"><TeamLink id={m.a} season={m.s} badge={false} /></div><div class="muted">{posA ? `${posA.pos}° · ${posA.pts} pt` : ""} <Form list={posA?.form ?? []} /></div></div>
        </div>
        {done && <GoalTimeline m={m} />}
        {fc && (
          <div class="bar3" style="margin-top:14px" role="img" aria-label={`Modello: 1 ${fmtPct(fc.home * 100)}, X ${fmtPct(fc.draw * 100)}, 2 ${fmtPct(fc.away * 100)}`}>
            <div class="b1" style={`width:${fc.home * 100}%`}>1 · {fmtPct(fc.home * 100)}</div>
            <div class="bx" style={`width:${fc.draw * 100}%`}>X · {fmtPct(fc.draw * 100)}</div>
            <div class="b2" style={`width:${fc.away * 100}%`}>2 · {fmtPct(fc.away * 100)}</div>
          </div>
        )}
      </Card>
      <Tabs tabs={TABS} active={tab} link={(k) => href(["partita", m.id], { tab: k })} />
      {tab === "panoramica" && <Overview m={m} fc={fc} />}
      {tab === "statistiche" && <Stats m={m} all={all} />}
      {tab === "tempi" && <><div data-tour="halves"><MatchHalves m={m} leagueAll={all} model={fc?.halves ?? null} /></div><div data-tour="minutes"><MatchMinutes m={m} /></div></>}
      {tab === "classifica" && <StandingsTab m={m} season={season} />}
      {tab === "forma" && <FormTab m={m} />}
    </>
  );
}

function Overview({ m, fc }: { m: M; fc: Forecast | null }) {
  const imp = implied(m.oh, m.od, m.oa);
  return (
    <>
      {!played(m) && <KeyPoints m={m} fc={fc} />}
      <MatchProfiles m={m} />
      <MatchMoves m={m} />
      <div class="grid2">
        <Card title="Previsione statistica (Poisson)" tour="poisson" cid="partita.poisson">
          {fc ? (
            <>
              <div class="tw"><table class="t">
                <thead><tr><th class="l">Mercato</th><th>Probabilità</th><th>Quota equa</th><th class="addcol"><span class="sr">Schedina</span></th></tr></thead>
                <tbody>
                  {([["1", fc.home, "1"], ["X", fc.draw, "X"], ["2", fc.away, "2"], ["Over 1,5", fc.o15, "o15"], ["Over 2,5", fc.o25, "o25"], ["Over 3,5", fc.o35, "o35"], ["Goal (GG)", fc.btts, "gg"],
                    ["Gol nel 1° tempo", fc.ht05, "ht05"], ["Over 1,5 nel 1° tempo", fc.ht15, "ht15"], ...(fc.halves ? [["Gol nel 2° tempo", fc.halves.h2.goal, "h2goal"]] : [])] as [string, number, string][])
                    .map(([k, p, ev]) => <tr key={k}><td class="l">{k}</td><td class={k.length > 1 ? heat(p * 100) : ""}>{fmtPct(p * 100)}</td><td>{fmtOdd(1 / p)}</td><td class="addcol"><AddLeg m={m} fc={fc} ev={ev} /></td></tr>)}
                </tbody>
              </table></div>
              <SlipBar m={m} />
              <p class="note">Gol attesi {fc.lh.toFixed(2)} – {fc.la.toFixed(2)}. Risultati più probabili: {fc.top.map((t) => `${t.score} (${fmtPct(t.p * 100)})`).join(", ")}.
                Campione: {fc.sample.home} gare in casa, {fc.sample.away} in trasferta, {fc.sample.league} di lega negli ultimi 12 mesi; solo partite precedenti a questa.{fc.halves ? " Primo e secondo tempo calcolati dai risultati all'intervallo." : " Primo tempo stimato (mancano i risultati all'intervallo)."}</p>
            </>
          ) : <p class="empty">Dati insufficienti per la previsione: servono almeno 30 partite di lega negli ultimi 12 mesi e partite delle due squadre.</p>}
        </Card>
        <Card title="Quote dalle fonti" cid="partita.quote">
          <dl class="kv">
            <dt>Media bookmaker 1 · X · 2</dt><dd>{fmtOdd(m.oh)} · {fmtOdd(m.od)} · {fmtOdd(m.oa)}</dd>
            <dt>Media Over / Under 2,5</dt><dd>{fmtOdd(m.oo)} · {fmtOdd(m.ou)}</dd>
            <dt>Chiusura 1 · X · 2</dt><dd>{fmtOdd(m.ch)} · {fmtOdd(m.cd)} · {fmtOdd(m.ca)}</dd>
            <dt>Chiusura Over / Under 2,5</dt><dd>{fmtOdd(m.co)} · {fmtOdd(m.cu)}</dd>
            <dt>Betfair Exchange (chiusura) 1 · X · 2</dt><dd>{fmtOdd(m.bh)} · {fmtOdd(m.bd)} · {fmtOdd(m.ba)}</dd>
            {imp && <><dt>Probabilità implicite (senza margine)</dt><dd>{fmtPct(imp.home * 100)} · {fmtPct(imp.draw * 100)} · {fmtPct(imp.away * 100)}</dd>
              <dt>Margine del bookmaker</dt><dd>{(imp.margin * 100).toFixed(1)}%</dd></>}
          </dl>
          <p class="note">Fonte: football-data.co.uk, aggiornata più volte a settimana. Le quote live di Betfair o Betflag le inserisci tu qui sotto.</p>
        </Card>
      </div>
      {fc ? <Card title="Tutti i mercati" tour="allmarkets" cid="partita.tuttimercati"><AllMarkets m={m} fc={fc} /></Card> : null}
      {fc ? <div data-tour="market"><MarketCompare m={m} fc={fc} /></div> : null}
    </>
  );
}

function Stats({ m, all }: { m: M; all: M[] }) {
  const [period, setPeriod] = usePref<Period>("period.stats", "season");
  const seasons = [...new Set(all.map((x) => x.s))].sort();
  const keep = new Set(periodSeasons(seasons, m.s, period));
  const base = all.filter((x) => keep.has(x.s) && x.d < m.d);
  const hHome = teamAgg(teamMatches(base, m.h, "home"), m.h), aAway = teamAgg(teamMatches(base, m.a, "away"), m.a);
  const hAll = teamAgg(teamMatches(base, m.h, "all"), m.h), aAll = teamAgg(teamMatches(base, m.a, "all"), m.a);
  const LH = leagueTeamAgg(base, "home"), LA = leagueTeamAgg(base, "away"), L = leagueTeamAgg(base, "all");
  // stagione in corso contro tutte le stagioni precedenti nello stesso campionato
  const cur = all.filter((x) => x.s === m.s && x.d < m.d), hist = all.filter((x) => x.s < m.s);
  const hS = teamAgg(teamMatches(cur, m.h, "home"), m.h), hH = teamAgg(teamMatches(hist, m.h, "home"), m.h);
  const aS = teamAgg(teamMatches(cur, m.a, "away"), m.a), aH = teamAgg(teamMatches(hist, m.a, "away"), m.a);
  const histSeasons = seasons.filter((x) => x < m.s);
  const [view, setView] = usePref<"chart" | "table">("stats.view", "chart");
  const [basis, setBasis] = usePref<"venue" | "all">("stats.basis", "venue");
  const H = teamName(m.h), A = teamName(m.a), venue = basis === "venue";
  const home = venue ? hHome : hAll, away = venue ? aAway : aAll, rH = venue ? LH : L, rA = venue ? LA : L;
  return (
    <>
      <div class="row stats-bar" style="margin-bottom:10px">
        <PeriodSeg value={period} onChange={setPeriod} />
        <Seg<"chart" | "table"> label="Vista" value={view} onChange={setView} options={[["chart", "Grafico"], ["table", "Tabella"]]} />
        <span class="muted">{periodLabel(period, m.s, seasons)} · solo partite di {leagueName(m.lg)} prima di questa</span>
      </div>
      {view === "chart" ? <>
        <Card title="Confronto tra le squadre" tour="compare" cid="partita.confronto" right={<Seg<"venue" | "all"> label="Partite" value={basis} onChange={setBasis} options={[["venue", "Casa / trasferta"], ["all", "Tutte"]]} />}>
          <CompareLegend home={`${H}${venue ? " in casa" : ""} · ${home.n} partite`} away={`${A}${venue ? " in trasferta" : ""} · ${away.n} partite`} />
          <CompareBars home={home} away={away} refH={rH} refA={rA} />
          <p class="note">Barra più lunga = valore più alto; il lato più acceso è il migliore per quella voce (per gol subiti, sconfitte e tiri contro vince il valore più basso). La stanghetta è la media del campionato {venue ? "nella stessa sede" : ""}. Passa sopra una voce con ⓘ per la spiegazione; tutti i numeri sono anche in "Tabella".</p>
        </Card>
        <Card title="Scala degli Over" tour="ladder" cid="partita.scala">
          <CompareLegend home={H} away={A} />
          <OverLadder home={home} away={away} league={rH} names={[H, A]} />
          <p class="note">Quota di partite con più gol della soglia (Over 2,5 = almeno 3 gol). La linea è la media del campionato. Over 5,5 e 6,5 sono rari: guardali insieme al numero di partite.</p>
        </Card>
        <Card title="Segnali" tour="signals" cid="partita.segnali">
          <div class="signals-grid">
            <Signals name={H} list={teamMatches(base, m.h, "all")} team={m.h} agg={hAll} color="h" />
            <Signals name={A} list={teamMatches(base, m.a, "all")} team={m.a} agg={aAll} color="a" />
          </div>
          <p class="note">Su tutte le partite del periodo. Forma relativa: punti a partita nelle ultime 8 contro tutto il periodo (come SoccerSTATS). SoTR: quota dei tiri in porta, un indicatore del gioco più stabile dei gol. PDO: gol sui tiri in porta più parate × 1000; lontano da 1000 di solito non dura. Sono letture dei dati passati, non previsioni.</p>
        </Card>
      </> : <>
      <Card title="Casa in casa, ospite in trasferta" cid="partita.sede">
        <StatTable cols={[
          { label: `${teamName(m.h)} (casa)`, agg: hHome, ref: LH },
          { label: "Media lega in casa", agg: LH, isRef: true },
          { label: `${teamName(m.a)} (trasf.)`, agg: aAway, ref: LA },
          { label: "Media lega in trasf.", agg: LA, isRef: true },
        ]} />
        <p class="note">Le frecce ▲▼ indicano quanto la squadra è sopra o sotto la media del campionato nella stessa sede e nello stesso periodo (in punti percentuali o in gol).</p>
      </Card>
      <Card title="Questa stagione rispetto allo storico" cid="partita.storico">
        {histSeasons.length ? (
          <>
            <StatTable refName="lo storico della squadra" cols={[
              { label: `${teamName(m.h)} casa · ${m.s}`, agg: hS, ref: hH },
              { label: "Storico in casa", agg: hH, isRef: true },
              { label: `${teamName(m.a)} trasf. · ${m.s}`, agg: aS, ref: aH },
              { label: "Storico in trasf.", agg: aH, isRef: true },
            ]} />
            <p class="note">Storico: stagioni {histSeasons[0]} – {histSeasons[histSeasons.length - 1]} in {leagueName(m.lg)}. Le frecce indicano quanto la stagione in corso è sopra o sotto lo storico della squadra. Una squadra neopromossa ha uno storico breve o assente in questo campionato.</p>
          </>
        ) : <p class="muted">Non ci sono stagioni precedenti in archivio per questo campionato.</p>}
      </Card>
      <Card title="Tutte le partite del periodo" cid="partita.periodo">
        <StatTable cols={[
          { label: teamName(m.h), agg: hAll, ref: L },
          { label: teamName(m.a), agg: aAll, ref: L },
        ]} refCol={{ label: "Media lega", agg: L }} />
      </Card>
      </>}
    </>
  );
}

function StandingsTab({ m, season }: { m: M; season: M[] }) {
  const table = standings(season, "all", m.d, teamName);
  return (
    <>
      <Card title="Posizione nel corso della stagione" tour="rankchart" cid="partita.posizione"><SeasonRankChart lg={m.lg} season={m.s} teams={[m.h, m.a]} before={m.d} /></Card>
      <Card title="Storico per stagione e categoria" tour="history" cid="partita.categoria"><HistoryRankChart teams={[m.h, m.a]} /></Card>
      <Card title="Classifica prima della partita" flush tour="table" cid="partita.classifica">
        <StandingsTable rows={table} lg={m.lg} season={m.s} highlight={[m.h, m.a]} ppg={false} />
      </Card>
    </>
  );
}

function FormTab({ m }: { m: M }) {
  const s = useStore();
  const meetings = h2h(s.matches, m.h, m.a, m.d);
  const lastH = teamMatches(s.byTeam.get(m.h) ?? [], m.h, "all", { before: m.d, last: 10 }).reverse();
  const lastA = teamMatches(s.byTeam.get(m.a) ?? [], m.a, "all", { before: m.d, last: 10 }).reverse();
  return (
    <>
      <div class="grid2" data-tour="last10">
        <LastMatches title={`Ultime 10 · ${teamName(m.h)}`} list={lastH} team={m.h} season={m.s} all={s.byTeam.get(m.h) ?? []} />
        <LastMatches title={`Ultime 10 · ${teamName(m.a)}`} list={lastA} team={m.a} season={m.s} all={s.byTeam.get(m.a) ?? []} />
      </div>
      {meetings.length > 0 && <H2HCard m={m} meetings={meetings} />}
      <Card title={`Precedenti (${meetings.length})`} flush tour="meetings" cid="partita.precedenti">
        {meetings.length ? <div class="tw"><table class="t"><tbody>{meetings.map((x) => (
          <tr key={x.id}><td class="l">{dateShort(x.d)}</td><td class="l muted">{leagueName(x.lg)}</td><td style="font-weight:600">{teamName(x.h)}</td>
            <td class="c"><a href={href(["partita", x.id])}><b>{x.fh}–{x.fa}</b></a></td><td class="l" style="font-weight:600">{teamName(x.a)}</td><td class="muted">{x.hh !== null ? `1T ${x.hh}–${x.ha}` : ""}</td></tr>))}
        </tbody></table></div> : <p class="empty">Nessun precedente nell'archivio (dal 2021/22).</p>}
      </Card>
    </>
  );
}

/** Riepilogo degli scontri diretti (ultimi precedenti in archivio, tutte le competizioni). */
function H2HCard({ m, meetings }: { m: M; meetings: M[] }) {
  const x = h2hSummary(meetings, m.h), H = teamName(m.h), A = teamName(m.a);
  const w = (v: number) => `width:${(100 * v) / x.n}%`;
  const r = (v: number, n: number) => (n ? `${fmtPct((100 * v) / n)}` : "—");
  const dec = (v: number) => (v / x.n).toFixed(1).replace(".", ",");
  return (
    <Card title={`Scontri diretti · ${x.n === 1 ? "l'unico precedente" : `ultimi ${x.n} precedenti`}`} tour="h2h" cid="partita.h2h">
      <div class="bar3" role="img" aria-label={`${H} ${x.w} vittorie, ${x.d} pareggi, ${A} ${x.l} vittorie`}>
        {x.w > 0 && <div class="b1" style={w(x.w)}>{x.w}</div>}
        {x.d > 0 && <div class="bx" style={w(x.d)}>{x.d}</div>}
        {x.l > 0 && <div class="b2" style={w(x.l)}>{x.l}</div>}
      </div>
      <div class="h2h-leg"><span><i class="b1" />Vittorie {H}</span><span><i class="bx" />Pareggi</span><span><i class="b2" />Vittorie {A}</span></div>
      <div class="kpis">
        <div class="kpi"><b>{dec(x.gf + x.ga)}</b><span>gol a partita: {H} {dec(x.gf)} · {A} {dec(x.ga)}</span></div>
        <div class="kpi"><b>{r(x.o25, x.n)}</b><span>Over 2,5 ({x.o25} su {x.n})</span></div>
        <div class="kpi"><b>{r(x.gg, x.n)}</b><span>entrambe a segno ({x.gg} su {x.n})</span></div>
        <div class="kpi"><b>{r(x.ht05, x.htN)}</b><span>gol nel 1° tempo ({x.ht05} su {x.htN})</span></div>
      </div>
      <p class="muted" style="margin:0">Con {H} in casa: {x.same.n ? `${x.same.w} vittorie, ${x.same.d} pareggi, ${x.same.l} sconfitte su ${x.same.n}` : "nessun precedente in archivio"}.</p>
      <p class="note">{x.n < 6 ? "Pochi precedenti: leggili come contesto, non come previsione. " : ""}Le rose e gli allenatori cambiano negli anni: contano di più forma e statistiche della stagione. Archivio dal 2021/22.</p>
    </Card>
  );
}

function LastMatches({ title, list, team, season, all }: { title: string; list: M[]; team: number; season: string; all: M[] }) {
  const [open, setOpen] = useState(false);
  // "Vedi tutte": tutte le partite giocate della stagione, in tutte le competizioni, dalla più recente
  const full = useMemo(() => all.filter((x) => x.s === season && played(x)).reverse(), [all, season]);
  const pg = usePaged(full, 20, `${team}|${season}`);
  const rows = open ? pg.slice : list;
  return (
    <Card title={open ? `${teamName(team)} · tutta la stagione ${season}` : title} flush cid="partita.ultime">
      {rows.length ? <div class="tw"><table class="t"><tbody>{rows.map((x) => {
        const f = x.h === team ? x.fh! : x.fa!, a = x.h === team ? x.fa! : x.fh!;
        const r = f > a ? "V" : f === a ? "N" : "P";
        // punteggi sempre nell'ordine casa–ospite, come si leggono di solito; la squadra analizzata è in grassetto
        const side = (id: number) => (id === team ? <b>{teamName(id)}</b> : <TeamLink id={id} season={x.s} />);
        return <tr key={x.id}><td class="l">{dateShort(x.d)}</td><td class="l muted" title={x.h === team ? "In casa" : "In trasferta"}>{x.h === team ? "C" : "T"}</td>
          <td class="l fixture">{side(x.h)} <span class="muted">–</span> {side(x.a)}</td>
          <td><a href={href(["partita", x.id])}><b>{x.fh}–{x.fa}</b></a></td><td class="muted">{x.hh !== null ? `1T ${x.hh}–${x.ha}` : ""}</td><td><span class="form"><i class={r}>{r}</i></span></td></tr>;
      })}</tbody></table></div> : <p class="empty">Nessuna partita precedente.</p>}
      {open && full.length > 20 && <Pager page={pg.page} pages={pg.pages} total={full.length} size={20} onPage={pg.setPage} label="partite" />}
      {full.length > 0 && <div class="see-all"><button type="button" class="btn" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Solo le ultime 10" : `Vedi tutte (${full.length})`}</button></div>}
    </Card>
  );
}

/** Minuti dei gol nelle partite precedenti delle due squadre e del campionato (stessa stagione). */
function MatchMinutes({ m }: { m: M }) {
  const s = getStore();
  const before = (id: number) => (s.byTeam.get(id) ?? []).filter((x) => x.s === m.s && x.d < m.d);
  const lg = (s.byLeagueSeason.get(`${m.lg}|${m.s}`) ?? []).filter((x) => x.d < m.d);
  return <GoalMinutes cid="partita.minuti" title="Minuti dei gol (stagione)" cols={[{ label: teamName(m.h), list: before(m.h) }, { label: teamName(m.a), list: before(m.a) }, { label: leagueName(m.lg), list: lg }]} />;
}

/** Punti chiave: lettura automatica di modello, quote, tempi, forma e minuti dei gol. */
function KeyPoints({ m, fc }: { m: M; fc: Forecast | null }) {
  const s = getStore();
  const lgs = useMemo(() => minuteLeagues(s.matches), [s.matches]);
  const list = leagueAll(m.lg);
  const pts = matchInsights(m, fc, list, { h: teamName(m.h), a: teamName(m.a) }, lgs, h2h(s.matches, m.h, m.a, m.d));
  if (!pts.length) return null;
  return (
    <Card title="Punti chiave" tour="keypoints" cid="partita.punti">
      <ul class="keypts">{pts.map((p, i) => <li key={i} class={p.tone}>{p.text}</li>)}</ul>
      <p class="note">Lettura automatica dei numeri, non una certezza. Le soglie di quota usano la commissione Betfair del 5% e le quote medie dei bookmaker: confrontale con quelle che trovi davvero, anche nella sezione mercato qui sotto.</p>
    </Card>
  );
}

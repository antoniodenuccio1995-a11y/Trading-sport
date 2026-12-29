import { useMemo, useState } from "preact/hooks";
import { todayDay } from "../../data/dates";
import { leagueName } from "../../data/store";
import { played } from "../../data/types";
import { leagueAll } from "../../stats/derived";
import { avg, leagueTeamAgg, pct, scorelines, teamAgg, teamMatches, type Agg } from "../../stats/team";
import { Card, Form, PctTd, fmtNum, fmtPct, usePref, useStore } from "../components/common";
import { PeriodSeg, periodLabel, periodSeasons, type Period } from "../components/period";
import { TeamHalves } from "../sections/Halves";
import { GoalMinutes } from "../sections/GoalMinutes";
import { TeamOverview } from "../sections/Profiles";
import { HistoryRankChart, SeasonRankChart } from "../sections/RankCharts";
import { StatTable } from "../sections/StatTable";
import { Signals } from "../sections/Compare";
import { TeamBadge } from "../components/badge";
import { SectionJump } from "../components/SectionJump";
import { href, type Route } from "../router";
import { Results } from "./League";
import { isLeague } from "../../data/competitions";

export function Team({ route }: { route: Route }) {
  const s = useStore();
  const id = Number(route.path[1]);
  const team = s.teams.get(id);
  const all = s.byTeam.get(id) ?? [];
  const seasons = [...new Set(all.map((m) => m.s))].sort().reverse();
  const season = route.q.get("s") && seasons.includes(route.q.get("s")!) ? route.q.get("s")! : seasons[0];
  const inSeason = useMemo(() => all.filter((m) => m.s === season), [all, season]);
  // statistiche sul campionato nazionale (le coppe sono mostrate tra le partite)
  const leagues = [...new Set(inSeason.map((m) => m.lg))];
  const domestic = leagues.find((l) => isLeague(l)) ?? leagues[0];
  const dom = inSeason.filter((m) => m.lg === domestic);
  const tot = teamAgg(teamMatches(dom, id, "all"), id);
  // periodo scelto: stagioni dello stesso campionato (stessa categoria)
  const [period, setPeriod] = usePref<Period>("period.team", "season");
  const [allRes, setAllRes] = useState(false);
  const lgSeasons = s.seasons.filter((x) => s.byLeagueSeason.has(`${domestic}|${x}`));
  const keep = new Set(periodSeasons(lgSeasons, season, period));
  const domP = all.filter((m) => m.lg === domestic && keep.has(m.s));
  const leagueListP = [...keep].flatMap((x) => s.byLeagueSeason.get(`${domestic}|${x}`) ?? []);
  const pTot = teamAgg(teamMatches(domP, id, "all"), id), pHome = teamAgg(teamMatches(domP, id, "home"), id), pAway = teamAgg(teamMatches(domP, id, "away"), id);
  const L = leagueTeamAgg(leagueListP, "all"), LH = leagueTeamAgg(leagueListP, "home"), LA = leagueTeamAgg(leagueListP, "away");
  // stagione scelta contro le stagioni precedenti nello stesso campionato
  const hist = all.filter((m) => m.lg === domestic && m.s < season);
  const histSeasons = [...new Set(hist.map((m) => m.s))].sort();
  const hTot = teamAgg(teamMatches(hist, id, "all"), id), hHome = teamAgg(teamMatches(hist, id, "home"), id), hAway = teamAgg(teamMatches(hist, id, "away"), id);
  const sHome = teamAgg(teamMatches(dom, id, "home"), id), sAway = teamAgg(teamMatches(dom, id, "away"), id);
  const last = teamAgg(teamMatches(all, id, "all", { last: 10 }), id);
  const trend = seasons.map((x) => {
    const lgOf = all.find((m) => m.s === x && isLeague(m.lg))?.lg;
    return { s: x, lg: lgOf, L: lgOf ? leagueTeamAgg(s.matches.filter((m) => m.s === x && m.lg === lgOf)) : null, g: teamAgg(all.filter((m) => m.s === x && m.lg === lgOf && played(m)), id) };
  });
  if (!team) return <Card><p class="empty">Squadra non trovata.</p></Card>;
  const today = todayDay();
  const next = inSeason.filter((m) => !played(m) && m.d >= today - 2).slice(0, 8);
  const allPlayed = inSeason.filter(played).reverse();
  const results = allRes ? allPlayed : allPlayed.slice(0, 12);

  return (
    <>
      <div class="page-head">
        <TeamBadge id={id} size={48} />
        <h1>{team.name}</h1>
        <span class="sub">{leagues.map((l) => leagueName(l)).join(" · ")}</span>
        <select class="input" aria-label="Stagione" value={season} onChange={(e) => { location.hash = href(["squadra", id], { s: (e.target as HTMLSelectElement).value }); }}>
          {seasons.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
        <span class="spacer" />
        <span class="muted">Ultime 10:</span> <Form list={last.form} n={10} />
      </div>
      <div class="tiles">
        <div class="tile"><b>{tot.w}-{tot.d}-{tot.l}</b><span>V-N-P in {leagueName(domestic ?? "")}</span></div>
        <div class="tile"><b>{fmtNum(avg(tot.pts, tot.n))}</b><span>punti a partita</span></div>
        <div class="tile"><b>{tot.gf}:{tot.ga}</b><span>gol fatti : subiti</span></div>
        <div class="tile"><b>{fmtPct(pct(tot.o25, tot.n))}</b><span>Over 2,5</span></div>
        <div class="tile"><b>{fmtPct(pct(tot.btts, tot.n))}</b><span>Entrambe segnano</span></div>
      </div>
      <SectionJump page="squadra" />
      <div data-tour="profile"><TeamOverview team={id} list={dom} league={s.byLeagueSeason.get(`${domestic}|${season}`) ?? []} /></div>
      <Card title="Segnali" cid="squadra.segnali" right={<span class="muted">{leagueName(domestic ?? "")} · {season}</span>}>
        <Signals name={team.name} list={teamMatches(dom, id, "all")} team={id} agg={tot} color="h" />
        <p class="note">Forma: punti a partita nelle ultime 8, rispetto a tutta la stagione. SoTR: su 100 tiri in porta nelle sue partite, quanti sono suoi. PDO: quanto rende sotto porta, in attacco e in difesa (1000 è la media); se è molto lontano da 1000, di solito ci ritorna.</p>
      </Card>
      <div class="grid2">
        <Card title="Statistiche" cid="squadra.statistiche" right={<PeriodSeg value={period} onChange={setPeriod} />}>
          <p class="muted" style="margin-top:0">{periodLabel(period, season, lgSeasons)} · {leagueName(domestic ?? "")}</p>
          <StatTable cols={[{ label: "Totale", agg: pTot, ref: L }, { label: "Casa", agg: pHome, ref: LH }, { label: "Trasferta", agg: pAway, ref: LA }]} refCol={{ label: "Media lega", agg: L }} />
          <p class="note">▲▼ quanto è sopra o sotto la media del campionato (stesse partite in casa o fuori, stesso periodo). Solo partite di {leagueName(domestic ?? "")}.</p>
        </Card>
        <div>
          <Results title="Prossime partite" list={next} upcoming cid="squadra.prossime" />
          <Card title="Risultati esatti più frequenti" cid="squadra.esatti">
            <div class="row">{scorelines(dom, id).map(([sc, n]) => <span key={sc} class="tile" style="padding:6px 10px"><b style="font-size:16px">{sc}</b><span>{n === 1 ? "1 volta" : `${n} volte`}</span></span>)}</div>
            <p class="note">Gol fatti–subiti, campionato nazionale.</p>
          </Card>
        </div>
      </div>
      {domestic && isLeague(domestic) && <Card title={`Posizione nel corso della stagione · ${leagueName(domestic)}`} cid="squadra.posizione"><SeasonRankChart lg={domestic} season={season} teams={[id]} /></Card>}
      <Card title={`${season} rispetto allo storico`} cid="squadra.storico">
        {histSeasons.length ? (
          <>
            <StatTable refName="lo storico della squadra" cols={[
              { label: `Totale ${season}`, agg: tot, ref: hTot }, { label: "Storico totale", agg: hTot, isRef: true },
              { label: `Casa ${season}`, agg: sHome, ref: hHome }, { label: `Trasferta ${season}`, agg: sAway, ref: hAway },
            ]} />
            <p class="note">Storico: {histSeasons[0]} – {histSeasons[histSeasons.length - 1]} in {leagueName(domestic ?? "")}. ▲▼ quanto è sopra o sotto le sue stagioni passate (stesse partite in casa o fuori).</p>
          </>
        ) : <p class="muted">Nessuna stagione precedente in {leagueName(domestic ?? "")} in archivio.</p>}
      </Card>
      <Card title="Gol e tempi" cid="squadra.tempi"><TeamHalves team={id} list={domP} leagueList={leagueListP} label={periodLabel(period, season, lgSeasons)} /></Card>
      <GoalMinutes cid="squadra.minuti" season={season} cols={[{ label: team.name, list: inSeason, team: id, wide: s.byTeam.get(id) ?? [] }, { label: leagueName(domestic ?? ""), list: s.byLeagueSeason.get(`${domestic}|${season}`) ?? [], wide: domestic ? leagueAll(domestic) : [] }]} />
      <Results title={allRes ? `Tutti i risultati · ${season}` : "Ultimi risultati"} list={results} tour="teamresults" cid="squadra.risultati"
        more={allPlayed.length > 12 && <div class="see-all"><button type="button" class="btn" aria-expanded={allRes} onClick={() => setAllRes(!allRes)}>{allRes ? "Solo le ultime 12" : `Vedi tutte (${allPlayed.length})`}</button></div>} />
      <Card title="Storico per stagione e categoria" cid="squadra.categoria"><HistoryRankChart teams={[id]} /></Card>
      <Card title="Andamento per stagione" flush cid="squadra.stagioni">
        <div class="tw"><table class="t">
          <thead><tr><th class="l">Stagione</th><th class="l">Campionato</th><th>G</th><th>Pt/G</th><th>GF</th><th>GS</th><th>O2,5</th><th>GG</th><th>CS</th><th>1T O0,5</th></tr></thead>
          <tbody>{trend.map(({ s: x, lg, g, L }) => <TrendRow key={x} s={x} lg={lg} g={g} L={L} />)}</tbody>
        </table></div>
        <p class="note" style="padding:0 14px 12px">Verde o rosso: più o meno spesso della media del campionato in quella stagione.</p>
      </Card>
    </>
  );
}

function TrendRow({ s, lg, g, L }: { s: string; lg?: string; g: Agg; L: Agg | null }) {
  return (
    <tr><td class="l">{s}</td><td class="l">{lg ? leagueName(lg) : "—"}</td><td>{g.n}</td><td>{fmtNum(avg(g.pts, g.n))}</td>
      <td>{fmtNum(avg(g.gf, g.n))}</td><td>{fmtNum(avg(g.ga, g.n))}</td>
      <PctTd v={pct(g.o25, g.n)} avg={L ? pct(L.o25, L.n) : null} n={g.n} /><PctTd v={pct(g.btts, g.n)} avg={L ? pct(L.btts, L.n) : null} n={g.n} /><PctTd v={pct(g.cs, g.n)} avg={L ? pct(L.cs, L.n) : null} n={g.n} /><PctTd v={pct(g.ht05, g.htN)} avg={L ? pct(L.ht05, L.htN) : null} n={g.htN} /></tr>
  );
}


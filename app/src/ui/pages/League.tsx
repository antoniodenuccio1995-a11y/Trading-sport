import { useMemo, useState } from "preact/hooks";
import { dateShort, kickoffTime, todayDay } from "../../data/dates";
import { currentSeasonOf, teamName } from "../../data/store";
import { played, type Match } from "../../data/types";
import { formTable, standings } from "../../stats/standings";
import { avg, leagueAgg, leagueTeamAgg, pct, teamAgg, teamMatches, type Agg, type Venue } from "../../stats/team";
import { Card, Form, Pager, PctTd, Seg, SubTabs, Tabs, TeamLink, fmtNum, fmtOdd, fmtPct, usePaged, useSort, useStore, usePref } from "../components/common";
import { href, type Route } from "../router";
import { PALETTE } from "../components/charts";
import { SeasonRankChart } from "../sections/RankCharts";
import { StandingsTable } from "../sections/StandingsTable";
import { halfLeague, halfTeam } from "../../stats/halves";
import { GoalMinutes } from "../sections/GoalMinutes";
import { LeagueDonuts } from "../sections/Profiles";
import { LeagueMoves } from "../sections/OddsMoves";
import { leagueAll } from "../../stats/derived";
import { leagueName } from "../../data/store";

/** Quattro schede (dalla 1.40); dentro, le parti di prima con gli stessi indirizzi. */
const TABS: { key: string; label: string; parts: [string, string][] }[] = [
  { key: "classifica", label: "Classifica", parts: [["classifica", "Classifica"], ["forma", "Forma"], ["andamento", "Nel tempo"]] },
  { key: "gol", label: "Gol", parts: [["gol", "Per squadra"], ["tempi", "Per tempo"]] },
  { key: "calendario", label: "Partite", parts: [["calendario", "Prossime"], ["risultati", "Risultati"]] },
  { key: "quote", label: "Quote", parts: [["quote", "Quote"]] },
];

export function League({ route }: { route: Route }) {
  const s = useStore();
  const code = route.path[1];
  const lg = s.leagueByCode.get(code);
  const season = route.q.get("s") ?? currentSeasonOf(code);
  const q = route.q.get("tab"), main = TABS.find((t) => t.parts.some(([k]) => k === q)) ?? TABS[0];
  const tab = main.parts.some(([k]) => k === q) ? q! : main.key;
  const [fav, setFav] = usePref<string[]>("favLeagues", []);
  if (!lg) return <Card><p class="empty">Campionato non trovato.</p></Card>;
  const list = s.byLeagueSeason.get(`${code}|${season}`) ?? [];
  const seasons = s.seasons.filter((x) => s.byLeagueSeason.has(`${code}|${x}`)).reverse();
  const g = leagueAgg(list);
  const isFav = fav.includes(code);

  return (
    <>
      <div class="page-head">
        <h1>{lg.name}</h1>
        <span class="sub">{lg.countryName}</span>
        <select class="input" aria-label="Stagione" value={season} onChange={(e) => { location.hash = href(["lega", code], { s: (e.target as HTMLSelectElement).value, tab }); }}>
          {seasons.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
        <button type="button" class="btn" aria-pressed={isFav} onClick={() => setFav(isFav ? fav.filter((x) => x !== code) : [...fav, code])}>{isFav ? "★ Preferito" : "☆ Aggiungi ai preferiti"}</button>
      </div>
      <div class="tiles">
        <div class="tile"><b>{g.n}</b><span>partite giocate di {list.length}</span></div>
        <div class="tile"><b>{fmtNum(avg(g.hg + g.ag, g.n))}</b><span>gol a partita</span></div>
        <div class="tile"><b style="font-size:20px;line-height:1.47">{fmtPct(pct(g.hw, g.n))} · {fmtPct(pct(g.dr, g.n))} · {fmtPct(pct(g.aw, g.n))}</b><span>esiti 1 · X · 2</span></div>
        <div class="tile"><b>{fmtPct(pct(g.o25, g.n))}</b><span>Over 2,5</span></div>
        <div class="tile"><b>{fmtPct(pct(g.btts, g.n))}</b><span>Entrambe segnano</span></div>
        <div class="tile"><b>{fmtPct(pct(g.ht05, g.htN))}</b><span>Over 0,5 primo tempo{g.htN < g.n ? ` (${g.htN} gare)` : ""}</span></div>
      </div>
      <Tabs tabs={TABS.map((t) => [t.key, t.label])} active={main.key} link={(k) => href(["lega", code], { s: season, tab: k })} fit />
      {main.parts.length > 1 && <SubTabs label={main.label} tabs={main.parts} active={tab} link={(k) => href(["lega", code], { s: season, tab: k })} />}
      {tab === "classifica" && <div data-tour="standings"><Standings code={code} list={list} season={season} /></div>}
      {tab === "andamento" && <Trend code={code} list={list} season={season} />}
      {tab === "gol" && <div data-tour="leaguegoals"><LeagueDonuts list={list} /><GoalStats list={list} season={season} /></div>}
      {tab === "tempi" && <><div data-tour="lhalves"><LeagueHalves list={list} season={season} /></div><GoalMinutes cid="lega.minuti" season={season} cols={[{ label: "Campionato", list, wide: leagueAll(code) }]} /></>}
      {tab === "quote" && <div data-tour="moves"><LeagueMoves list={leagueAll(code)} name={leagueName(code)} /></div>}
      {tab === "forma" && <div data-tour="formtable"><FormTable list={list} season={season} /></div>}
      {tab === "risultati" && <Results tour="results" list={list.filter(played).reverse()} />}
      {tab === "calendario" && <Results tour="results" list={list.filter((m) => !played(m) && m.d >= todayDay() - 3)} upcoming />}
    </>
  );
}

function Standings({ code, list, season }: { code: string; list: Match[]; season: string }) {
  const [venue, setVenue] = useState<Venue>("all");
  const rows = useMemo(() => standings(list, venue, undefined, teamName), [list, venue]);
  return (
    <Card flush title="Classifica" right={<Seg label="Sede" value={venue} onChange={setVenue} options={[["all", "Totale"], ["home", "Casa"], ["away", "Trasferta"]]} />}>
      <StandingsTable rows={rows} lg={code} season={season} showZones={venue === "all"} />
    </Card>
  );
}

/** Una volta sola per tabella: cosa vuol dire il colore. */
const TONE_NOTE = "Verde o rosso: più o meno spesso della media del campionato, oltre quello che di solito fa il caso. Racconta il passato.";

type GKey = "n" | "gf" | "ga" | "tot" | "o15" | "o25" | "o35" | "btts" | "cs" | "fts" | "ht05" | "co";
function GoalStats({ list, season }: { list: Match[]; season: string }) {
  const [venue, setVenue] = useState<Venue>("all");
  const [key, desc, sortBy] = useSort<GKey>("o25");
  const teams = useMemo(() => [...new Set(list.flatMap((m) => [m.h, m.a]))], [list]);
  const rows = useMemo(() => teams.map((t) => ({ t, g: teamAgg(teamMatches(list, t, venue), t) })), [teams, list, venue]);
  const L = useMemo(() => leagueTeamAgg(list, venue), [list, venue]);
  const cell = (g: Agg, k: GKey, invert = false) => <PctTd v={val(g, k)} avg={val(L, k)} n={k === "ht05" ? g.htN : g.n} invert={invert} />;
  const val = (g: Agg, k: GKey): number | null => ({
    n: g.n, gf: avg(g.gf, g.n), ga: avg(g.ga, g.n), tot: avg(g.gf + g.ga, g.n), o15: pct(g.o15, g.n), o25: pct(g.o25, g.n),
    o35: pct(g.o35, g.n), btts: pct(g.btts, g.n), cs: pct(g.cs, g.n), fts: pct(g.fts, g.n), ht05: pct(g.ht05, g.htN), co: avg(g.coF + g.coA, g.coN),
  })[k];
  const sorted = [...rows].sort((a, b) => ((val(b.g, key) ?? -1) - (val(a.g, key) ?? -1)) * (desc ? 1 : -1));
  const H = ({ k, children, title }: { k: GKey; children: string; title?: string }) =>
    <th class={`sortable${k === key ? " sorted" : ""}`} title={title} onClick={() => sortBy(k)} aria-sort={k === key ? (desc ? "descending" : "ascending") : undefined}>{children}{k === key ? (desc ? " ↓" : " ↑") : ""}</th>;
  return (
    <Card flush cid="lega.golsquadra" title="Statistiche gol per squadra" right={<Seg label="Sede" value={venue} onChange={setVenue} options={[["all", "Totale"], ["home", "Casa"], ["away", "Trasferta"]]} />}>
      <div class="tw"><table class="t">
        <thead><tr><th class="l">Squadra</th><H k="n">G</H><H k="gf" title="Media gol fatti">GF</H><H k="ga" title="Media gol subiti">GS</H><H k="tot" title="Media gol totali">Tot</H>
          <H k="o15">O1,5</H><H k="o25">O2,5</H><H k="o35">O3,5</H><H k="btts" title="Entrambe segnano">GG</H><H k="cs" title="Porta inviolata">CS</H><H k="fts" title="Non ha segnato">FTS</H><H k="ht05" title="Over 0,5 primo tempo">1T O0,5</H><H k="co" title="Media corner totali">Corner</H></tr></thead>
        <tbody>{sorted.map(({ t, g }) => (
          <tr key={t}><td class="team"><TeamLink id={t} season={season} /></td><td>{g.n}</td>
            <td>{fmtNum(avg(g.gf, g.n))}</td><td>{fmtNum(avg(g.ga, g.n))}</td><td>{fmtNum(avg(g.gf + g.ga, g.n))}</td>
            {cell(g, "o15")}{cell(g, "o25")}{cell(g, "o35")}{cell(g, "btts")}
            {cell(g, "cs")}{cell(g, "fts", true)}{cell(g, "ht05")}<td>{fmtNum(avg(g.coF + g.coA, g.coN), 1)}</td></tr>))}
          <tr class="hl"><td class="team">Media campionato</td><td>{Math.round(L.n / (teams.length || 1))}</td><td>{fmtNum(val(L, "gf"))}</td><td>{fmtNum(val(L, "ga"))}</td><td>{fmtNum(val(L, "tot"))}</td>
            {(["o15", "o25", "o35", "btts", "cs", "fts", "ht05"] as GKey[]).map((k) => <td key={k}>{fmtPct(val(L, k))}</td>)}<td>{fmtNum(val(L, "co"), 1)}</td></tr>
        </tbody></table></div>
      <p class="note" style="padding:0 14px 12px">{TONE_NOTE}</p>
    </Card>
  );
}

function FormTable({ list, season }: { list: Match[]; season: string }) {
  const [n, setN] = useState<"4" | "6" | "8">("6");
  const rows = useMemo(() => formTable(list, Number(n), teamName), [list, n]);
  return (
    <Card flush title="Classifica delle ultime partite" right={<Seg label="Partite" value={n} onChange={setN} options={[["4", "Ultime 4"], ["6", "Ultime 6"], ["8", "Ultime 8"]]} />}>
      <div class="tw"><table class="t">
        <thead><tr><th>#</th><th class="l">Squadra</th><th>G</th><th>V</th><th>N</th><th>P</th><th>GF</th><th>GS</th><th>Pt</th><th class="l">Sequenza</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.team}><td>{r.pos}</td><td class="team"><TeamLink id={r.team} season={season} /></td><td>{r.p}</td><td>{r.w}</td><td>{r.d}</td><td>{r.l}</td><td>{r.gf}</td><td>{r.ga}</td><td><b>{r.pts}</b></td><td class="l"><Form list={r.form} n={8} /></td></tr>)}</tbody>
      </table></div>
    </Card>
  );
}

/** Elenco di partite a pagine (risultati dalla più recente, calendario dalla più vicina). `more` = pulsante sotto l'elenco. */
export function Results({ list, upcoming, title, tour, size: size0 = 50, more, cid }: { list: Match[]; upcoming?: boolean; title?: string; tour?: string; size?: number; more?: preact.ComponentChildren; cid?: string }) {
  const [size, setSize] = usePref<number>("results.pageSize", size0);
  const pg = usePaged(list, size, `${list.length}|${list[0]?.id ?? 0}`);
  if (!list.length) return <Card title={title} flush={!!title} tour={tour} cid={cid}><p class="empty">{upcoming ? "Nessuna partita in programma." : "Nessun risultato."}</p>{more}</Card>;
  return (
    <Card flush title={title} tour={tour} cid={cid}>
      <div class="tw"><table class="t res-t">
        <thead><tr><th class="l">Data</th><th class="l hide-m">Ora</th><th class="l" style="text-align:right">Casa</th><th class="c">{upcoming ? "Quote 1X2" : "Ris."}</th><th class="l">Ospite</th>{!upcoming && <th class="hide-m">1T</th>}</tr></thead>
        <tbody>{pg.slice.map((m) => (
          <tr key={m.id}><td class="l">{upcoming ? <>{dateShort(m.d).slice(0, 5)}<span class="hide-m">{dateShort(m.d).slice(5)}</span></> : dateShort(m.d)}</td><td class="l muted hide-m">{kickoffTime(m.ko)}</td>
            <td style="font-weight:600"><TeamLink id={m.h} season={m.s} /></td>
            <td class="c"><a href={href(["partita", m.id])}><b>{played(m) ? `${m.fh}–${m.fa}` : m.oh ? <span class="r-odds">{[m.oh, m.od, m.oa].map((q, i) => <span key={i}>{fmtOdd(q)}</span>)}</span> : "analisi"}</b></a></td>
            <td class="l" style="font-weight:600"><TeamLink id={m.a} season={m.s} /></td>{!upcoming && <td class="muted hide-m">{m.hh !== null ? `${m.hh}–${m.ha}` : "—"}</td>}</tr>))}
        </tbody></table></div>
      {list.length > 20 && <Pager page={pg.page} pages={pg.pages} total={list.length} size={size} onPage={pg.setPage} onSize={setSize} label="partite" />}
      {more}
    </Card>
  );
}

/** Classifica nel tempo: scegli le squadre da confrontare (fino a 6). */
function Trend({ code, list, season }: { code: string; list: Match[]; season: string }) {
  const table = useMemo(() => standings(list, "all", undefined, teamName), [list]);
  const [sel, setSel] = useState<number[]>(() => table.slice(0, 4).map((r) => r.team));
  const toggle = (t: number) => setSel(sel.includes(t) ? sel.filter((x) => x !== t) : sel.length >= 6 ? [...sel.slice(1), t] : [...sel, t]);
  return (
    <Card title={`Posizione in classifica · ${season}`} tour="trend">
      <p class="muted" style="margin-top:0">Tocca le squadre da confrontare (massimo 6).</p>
      <div class="chips">{table.map((r) => {
        const i = sel.indexOf(r.team);
        return <button type="button" key={r.team} class={`chip${i >= 0 ? " on" : ""}`} aria-pressed={i >= 0} onClick={() => toggle(r.team)}>
          {i >= 0 && <i style={`background:${PALETTE[i % PALETTE.length]}`} />}{r.pos}. {teamName(r.team)}</button>;
      })}</div>
      {sel.length ? <SeasonRankChart key={sel.join(",")} lg={code} season={season} teams={sel} /> : <p class="muted">Nessuna squadra selezionata.</p>}
    </Card>
  );
}

/** Gol per tempo di tutte le squadre: dove cadono i gol, in casa e in trasferta. */
function LeagueHalves({ list, season }: { list: Match[]; season: string }) {
  const [venue, setVenue] = useState<Venue>("all");
  const [key, desc, sortBy] = useSort<"g1" | "g2" | "s1" | "s2" | "c1" | "c2" | "more2" | "share">("g1");
  const teams = useMemo(() => [...new Set(list.flatMap((m) => [m.h, m.a]))], [list]);
  const L = halfLeague(list, venue);
  const rows = useMemo(() => teams.map((t) => ({ t, g: halfTeam(teamMatches(list, t, venue), t) })), [teams, list, venue]);
  const val = (g: ReturnType<typeof halfTeam>, k: typeof key): number | null => k === "share" ? pct(g.f1 + g.a1, g.f1 + g.a1 + g.f2 + g.a2) : pct(g[k], g.n);
  const sorted = [...rows].sort((a, b) => ((val(b.g, key) ?? -1) - (val(a.g, key) ?? -1)) * (desc ? 1 : -1));
  const H = ({ k, children, title }: { k: typeof key; children: string; title?: string }) =>
    <th class={`sortable${k === key ? " sorted" : ""}`} title={title} onClick={() => sortBy(k)}>{children}{k === key ? (desc ? " ↓" : " ↑") : ""}</th>;
  if (!L.n) return <Card cid="lega.tempi"><p class="empty">Questo campionato non ha i risultati all'intervallo.</p></Card>;
  return (
    <Card flush cid="lega.tempi" title="Gol per tempo, squadra per squadra" right={<Seg label="Sede" value={venue} onChange={setVenue} options={[["all", "Totale"], ["home", "Casa"], ["away", "Trasferta"]]} />}>
      <div class="tw"><table class="t">
        <thead><tr><th class="l">Squadra</th><th>G</th><H k="g1" title="Partite con almeno un gol nel 1° tempo">Gol 1T</H><H k="g2" title="Partite con almeno un gol nel 2° tempo">Gol 2T</H>
          <H k="share" title="Quota dei gol delle sue partite segnati nel 1° tempo">% gol nel 1T</H><H k="s1">Segna 1T</H><H k="c1">Subisce 1T</H><H k="s2">Segna 2T</H><H k="c2">Subisce 2T</H><H k="more2" title="Partite con più gol nel 2° tempo che nel 1°">2T &gt; 1T</H></tr></thead>
        <tbody>
          {sorted.map(({ t, g }) => (
            <tr key={t}><td class="team"><TeamLink id={t} season={season} /></td><td>{g.n}</td>
              <PctTd v={pct(g.g1, g.n)} avg={pct(L.g1, L.n)} n={g.n} /><PctTd v={pct(g.g2, g.n)} avg={pct(L.g2, L.n)} n={g.n} /><td>{fmtPct(val(g, "share"))}</td>
              <PctTd v={pct(g.s1, g.n)} avg={pct(L.s1, L.n)} n={g.n} /><PctTd v={pct(g.c1, g.n)} avg={pct(L.c1, L.n)} n={g.n} /><PctTd v={pct(g.s2, g.n)} avg={pct(L.s2, L.n)} n={g.n} /><PctTd v={pct(g.c2, g.n)} avg={pct(L.c2, L.n)} n={g.n} /><PctTd v={pct(g.more2, g.n)} avg={pct(L.more2, L.n)} n={g.n} /></tr>))}
          <tr class="hl"><td class="team">Media campionato</td><td title="Partite con il risultato all'intervallo">{venue === "all" ? L.n / 2 : L.n}</td><td>{fmtPct(pct(L.g1, L.n))}</td><td>{fmtPct(pct(L.g2, L.n))}</td><td>{fmtPct(pct(L.f1 + L.a1, L.f1 + L.a1 + L.f2 + L.a2))}</td>
            <td>{fmtPct(pct(L.s1, L.n))}</td><td>{fmtPct(pct(L.c1, L.n))}</td><td>{fmtPct(pct(L.s2, L.n))}</td><td>{fmtPct(pct(L.c2, L.n))}</td><td>{fmtPct(pct(L.more2, L.n))}</td></tr>
        </tbody>
      </table></div>
      <p class="note" style="padding:0 14px 12px">{TONE_NOTE} 2° tempo: i gol segnati dopo l'intervallo. Tocca il nome di una colonna per ordinare.</p>
    </Card>
  );
}

// Trading Analytics · sincronizzazione dati partite.
// Modalità (POST JSON, header x-ta-token):
//   {mode:'league', league:'I1', scope:'current'|'all'}  risultati + calendario di una lega
//   {mode:'fixtures'}                                     quote pre-partita da football-data (fixtures.csv)
//   {mode:'publish'}                                      pubblica le istantanee per l'app nello storage
//   {mode:'refresh'}                                      tutte le leghe (stagione corrente) + quote + pubblicazione
//   {mode:'logos', limit?:12}                             cerca gli stemmi mancanti su TheSportsDB
//   {mode:'espn', league:'I1', full?:true, season?:'2024/25'}  minuti dei gol (e intervallo, se manca) da ESPN; full = tutta la stagione
//   {mode:'live', hours?:24}                              diretta da ESPN delle partite iniziate da poco o in partenza → v1/live.json
//   {mode:'attacks'}                                      attacchi pericolosi delle partite in corso (azioni ESPN) → ta_live_da
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
import { type DaMin, dangerous, type DbFixture, type DbGame, type EspnGame, type EspnLive, espnGames, espnLive, espnPlays, finals, liveDays, matchGames, matchLive, mergeDa, type Play, PLAYS, seasonMonths } from "./espn.ts";
import { decode, fdExtraSeason, fdRow, goalsByMatch, MatchRow, omRow, parseCsv, seasonCode, seasonOf, withGoalSides } from "./parse.ts";

const FD = "https://www.football-data.co.uk";
const OM = "https://raw.githubusercontent.com/oladeeayo/open-matchday/master/data";
const ESPN = "https://site.api.espn.com/apis/site/v2/sports/soccer";
const ESPN_PLAYS = "https://sports.core.api.espn.com/v2/sports/soccer/leagues";
const FIRST_SEASON = 2021;
const BUCKET = "ta-data";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

type League = {
  code: string; name: string; country: string; fd_kind: "main" | "extra" | null;
  fd_code: string | null; om_folder: string | null; active: boolean;
  espn_slug?: string | null; kind?: "league" | "cup" | "europe";
};

const today = () => new Date().toISOString().slice(0, 10);
const currentSeason = () => seasonOf(today());
function seasonsFrom(first: number): string[] {
  const cur = Number(currentSeason().slice(0, 4)), out: string[] = [];
  for (let y = first; y <= cur; y++) out.push(`${y}/${String((y + 1) % 100).padStart(2, "0")}`);
  return out;
}

async function fetchCsv(url: string) {
  const res = await fetch(url, { headers: { "user-agent": "TradingAnalytics/1.0 (sync dati personali)" } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  return parseCsv(decode(await res.arrayBuffer()));
}

/** Righe utili di un file; se il file ha righe ma nessuna si legge, il formato è cambiato: errore, non silenzio. */
function parsed(csv: Record<string, string>[], read: (r: Record<string, string>) => MatchRow | undefined, what: string): MatchRow[] {
  const rows = csv.map(read).filter((r): r is MatchRow => !!r);
  const full = csv.filter((r) => Object.values(r).some((v) => v)).length;
  if (full && !rows.length) throw new Error(`${what}: ${full} righe ma nessuna leggibile, forse il formato è cambiato`);
  return rows;
}

async function ingest(league: string, season: string, source: string, kind: "results" | "fixtures", rows: MatchRow[], replace = false) {
  if (!rows.length && !replace) return { rows: 0 };
  const { data, error } = await db.rpc("ta_ingest", {
    p_league: league, p_season: season, p_source: source, p_kind: kind, p_rows: rows, p_replace: replace,
  });
  if (error) throw new Error(`ingest ${league} ${season} ${source}/${kind}: ${error.message}`);
  return data;
}

async function logError(league: string | null, season: string | null, source: string, kind: string, message: string) {
  await db.from("ta_sync_runs").insert({ league, season, source, kind, ok: false, message: message.slice(0, 500) });
}

async function syncLeague(lg: League, scope: "current" | "all") {
  const out: Record<string, unknown>[] = [];
  const cur = currentSeason();
  const seasons = scope === "all" ? seasonsFrom(FIRST_SEASON) : [cur];
  const step = async (label: string, season: string | null, source: string, kind: string, fn: () => Promise<unknown>) => {
    try { out.push({ step: label, ...(await fn() as object) }); }
    catch (e) { const msg = (e as Error).message; out.push({ step: label, error: msg }); await logError(lg.code, season, source, kind, msg); }
  };

  if (lg.fd_kind === "main" && lg.fd_code) {
    for (const s of seasons) {
      await step(`fd ${s}`, s, "fd", "results", async () => {
        const csv = await fetchCsv(`${FD}/mmz4281/${seasonCode(s)}/${lg.fd_code}.csv`);
        if (!csv) return { missing: true };
        return await ingest(lg.code, s, "fd", "results", parsed(csv, fdRow, `football-data ${lg.fd_code}`).filter((r) => r.fthg !== undefined));
      });
    }
  } else if (lg.fd_kind === "extra" && lg.fd_code) {
    await step(`fd-extra`, null, "fd", "results", async () => {
      const csv = await fetchCsv(`${FD}/new/${lg.fd_code}.csv`);
      if (!csv) return { missing: true };
      parsed(csv, fdRow, `football-data ${lg.fd_code}`);
      const res: Record<string, unknown> = {};
      for (const s of seasons) {
        const rows = csv.filter((r) => fdExtraSeason(r.Season) === s).map(fdRow).filter((r): r is MatchRow => !!r && r.fthg !== undefined);
        res[s] = await ingest(lg.code, s, "fd", "results", rows);
      }
      return res;
    });
  }

  if (lg.om_folder && seasons.includes(cur)) {
    const code = seasonCode(cur);
    await step(`om results ${cur}`, cur, "om", "results", async () => {
      const csv = await fetchCsv(`${OM}/${lg.om_folder}/results_${code}.csv`);
      if (!csv) return { missing: true };
      // file dei gol uno per uno (dove esiste): squadra che segna e marcatore
      const goals = goalsByMatch((await fetchCsv(`${OM}/${lg.om_folder}/goals_${code}.csv`).catch(() => null)) ?? []);
      const rows = parsed(csv, (r) => { const x = omRow(r); return x ? withGoalSides(x, goals.get(`${r.date}|${r.home}|${r.away}`)) : x; }, `Open Matchday risultati ${lg.om_folder}`);
      return await ingest(lg.code, cur, "om", "results", rows.filter((r) => r.fthg !== undefined));
    });
    await step(`om fixtures ${cur}`, cur, "om", "fixtures", async () => {
      const csv = await fetchCsv(`${OM}/${lg.om_folder}/fixtures_${code}.csv`);
      if (!csv) return { missing: true };
      const rows = parsed(csv, omRow, `Open Matchday calendario ${lg.om_folder}`);
      // un file vuoto o troncato non deve cancellare il calendario esistente
      return await ingest(lg.code, cur, "om", "fixtures", rows, rows.length > 0);
    });
  }
  // dopo Open Matchday: i minuti ESPN (completi, con la squadra) prendono il posto di quelli incompleti
  if (lg.espn_slug && seasons.includes(cur)) {
    await step(`espn ${cur}`, cur, "espn", "results", () => syncEspn(lg, cur, scope === "all"));
  }
  return out;
}

/** Nomi con cui si riconosce ogni squadra: il nome in archivio e i suoi alias. */
async function teamNames(teamIds: number[]): Promise<Map<number, string[]>> {
  const ids = [...new Set(teamIds)];
  const names = new Map<number, string[]>();
  if (!ids.length) return names;
  const { data: teams } = await db.from("ta_teams").select("id,country,name").in("id", ids);
  const { data: aliases } = await db.from("ta_team_aliases").select("alias_norm,team_country,team_name")
    .in("team_name", [...new Set((teams ?? []).map((t) => t.name))]);
  for (const t of teams ?? []) {
    names.set(t.id, [t.name, ...(aliases ?? []).filter((a) => a.team_country === t.country && a.team_name === t.name).map((a) => a.alias_norm)]);
  }
  return names;
}

/** Minuti dei gol da ESPN per una lega e stagione: un file per mese, abbinato alle partite già in archivio. */
async function syncEspn(lg: League, season: string, full: boolean) {
  if (!lg.espn_slug) return { skipped: "senza fonte ESPN" };
  const games: EspnGame[] = [];
  for (const ym of seasonMonths(season, today(), !full)) {
    const res = await fetch(`${ESPN}/${lg.espn_slug}/scoreboard?dates=${ym}&limit=500`, { headers: { "user-agent": "TradingAnalytics/1.0 (uso personale)" } });
    if (!res.ok) throw new Error(`ESPN ${lg.espn_slug} ${ym} → HTTP ${res.status}`);
    games.push(...espnGames(await res.json()));
  }
  if (!games.length) return { games: 0, matched: 0, updated: 0 };
  const { data: rows, error } = await db.from("ta_matches").select("id,match_date,fthg,ftag,home_id,away_id")
    .eq("league", lg.code).eq("season", season).eq("status", "finished");
  if (error) throw new Error(error.message);
  const names = await teamNames((rows ?? []).flatMap((r) => [r.home_id, r.away_id]));
  const dbGames: DbGame[] = (rows ?? []).map((r) => ({
    id: r.id, date: r.match_date, fh: r.fthg, fa: r.ftag, home: names.get(r.home_id) ?? [], away: names.get(r.away_id) ?? [],
  }));
  const pairs = matchGames(games, dbGames);
  const { data, error: e2 } = await db.rpc("ta_set_goals", {
    p_rows: pairs.map(({ id, g }) => ({ id, goal_min: g.goal_min, goal_by: g.goal_by, hthg: g.hh, htag: g.ha })), p_source: "espn",
  });
  if (e2) throw new Error(`ta_set_goals: ${e2.message}`);
  return { games: games.length, matched: pairs.length, updated: data };
}

async function syncFixturesOdds(leagues: League[]) {
  const out: Record<string, unknown> = {};
  const byFd = new Map(leagues.filter((l) => l.fd_code).map((l) => [l.fd_code!, l]));
  const countries: Record<string, string> = { Denmark: "DNK", Romania: "ROU", Austria: "AUT" };
  for (const [file, key] of [["fixtures.csv", "Div"], ["new_league_fixtures.csv", "Country"]] as const) {
    try {
      const csv = await fetchCsv(`${FD}/${file}`);
      if (!csv) { out[file] = { missing: true }; continue; }
      const groups = new Map<string, MatchRow[]>();
      for (const r of csv) {
        const code = key === "Div" ? r.Div : countries[r.Country];
        const lg = code ? byFd.get(code) : undefined;
        const row = fdRow(r);
        if (!lg || !row) continue;
        const k = `${lg.code}|${seasonOf(row.match_date)}`;
        delete row.fthg; delete row.ftag; delete row.hthg; delete row.htag;
        (groups.get(k) ?? groups.set(k, []).get(k)!).push(row);
      }
      for (const [k, rows] of groups) {
        const [lg, s] = k.split("|");
        out[`${file} ${k}`] = await ingest(lg, s, "fd", "fixtures", rows);
      }
    } catch (e) {
      out[file] = { error: (e as Error).message };
      await logError(null, null, "fd", "fixtures", (e as Error).message);
    }
  }
  return out;
}

/**
 * Diretta: partite con calcio d'inizio tra 4 ore fa e 15 minuti da ora, dai campionati con fonte ESPN.
 * Un tabellone per campionato e giorno; il risultato va in v1/live.json (cache di 20 secondi), letto dall'app.
 * Al primo minuto di ogni ora (o con `hours`) guarda anche le partite più vecchie ancora senza risultato ufficiale,
 * per recuperare quelli persi (server fermo, supplementari): entrano solo tra i finali, non tra le partite in corso.
 */
async function syncLive(leagues: League[], hours = new Date().getUTCMinutes() ? 4 : 24) {
  const slug = new Map(leagues.filter((l) => l.espn_slug).map((l) => [l.code, l.espn_slug!]));
  const now = Date.now(), start = new Date(now - 4 * 3600000).toISOString();
  const { data: rows, error } = await db.from("ta_matches").select("id,league,kickoff,home_id,away_id")
    .in("league", [...slug.keys()]).gte("kickoff", new Date(now - hours * 3600000).toISOString()).lte("kickoff", new Date(now + 15 * 60000).toISOString())
    .or(`kickoff.gte.${start},status.neq.finished`);
  if (error) throw new Error(error.message);
  const names = await teamNames((rows ?? []).flatMap((r) => [r.home_id, r.away_id]));
  const byLeague = new Map<string, DbFixture[]>();
  for (const r of rows ?? []) {
    (byLeague.get(r.league) ?? byLeague.set(r.league, []).get(r.league)!).push({ id: r.id, ko: r.kickoff, home: names.get(r.home_id) ?? [], away: names.get(r.away_id) ?? [] });
  }
  const m: Record<string, EspnLive> = {}, errors: string[] = [];
  let calls = 0;
  for (const [lg, fx] of byLeague) {
    for (const day of liveDays(fx.map((f) => f.ko))) {
      calls++;
      try {
        const res = await fetch(`${ESPN}/${slug.get(lg)}/scoreboard?dates=${day}`, { headers: { "user-agent": "TradingAnalytics/1.0 (uso personale)" } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        for (const { id, g } of matchLive(espnLive(await res.json()), fx)) {
          const { home: _h, away: _a, ...rest } = g;
          m[id] = rest as EspnLive;
        }
      } catch (e) { errors.push(`${lg} ${day}: ${(e as Error).message}`); }
    }
  }
  const f = await liveFinals(m);
  for (const r of rows ?? []) if (Date.parse(r.kickoff) < Date.parse(start)) delete m[r.id];
  await upload("v1/live.json", JSON.stringify({ v: 1, at: new Date().toISOString(), m, f }), "20");
  if (errors.length) await logError(null, null, "espn", "live", errors.join("; "));
  return { fixtures: rows?.length ?? 0, matched: Object.keys(m).length, finals: Object.keys(f).length, calls, errors };
}

/**
 * I risultati finali da tenere nel file (1.49): quelli che l'archivio non ha ancora, o ha da meno di 45 minuti
 * (il tempo di pubblicarli), al massimo per 14 giorni. Se una lettura non riesce si ferma il giro: il file di prima resta com'è.
 */
async function liveFinals(m: Record<string, EspnLive>) {
  const { data, error } = await db.storage.from(BUCKET).download("v1/live.json");
  // il file che non esiste ancora (primo avvio) arriva come errore 400 o 404: solo quello non ferma il giro
  const code = (error as { originalError?: { status?: number } } | null)?.originalError?.status;
  if (error && code !== 400 && code !== 404) throw new Error(`live.json: lettura non riuscita (${code ?? error.message})`);
  let prev = null;
  try { prev = data && JSON.parse(await data.text()); } catch { /* file rovinato: si riparte dalle partite di adesso */ }
  const all = finals(prev, m), ids = Object.keys(all).map(Number);
  if (!ids.length) return {};
  const now = Date.now();
  const { data: keep, error: e } = await db.from("ta_matches").select("id").in("id", ids)
    .gte("kickoff", new Date(now - 14 * 86400000).toISOString())
    .or(`status.neq.finished,updated_at.gte.${new Date(now - 45 * 60000).toISOString()}`);
  if (e) throw new Error(e.message);
  return Object.fromEntries(keep.map((r) => [r.id, all[r.id]]));
}

/** Azioni per pagina (circa 18 minuti di gioco) e azioni già lette da rileggere: ESPN corregge le ultime. */
const PAGE = 300, AGAIN = 60;

/**
 * Attacchi pericolosi delle partite in corso, dalle azioni di ESPN. È una chiamata a parte da syncLive:
 * i file delle azioni pesano, e se qualcosa va storto la diretta non si ferma. Si rilegge solo la fine della partita.
 */
async function syncAttacks(leagues: League[]) {
  const { data: file, error } = await db.storage.from(BUCKET).download("v1/live.json");
  if (error) throw new Error(error.message);
  const live = Object.entries((JSON.parse(await file.text()) as { m: Record<string, EspnLive> }).m).filter(([, g]) => g.st !== "pre" && g.eid && g.hid && g.aid);
  if (!live.length) return { matches: 0 };
  const ids = live.map(([id]) => Number(id)), slug = new Map(leagues.map((l) => [l.code, l.espn_slug ?? ""]));
  const [rows, saved] = await Promise.all([db.from("ta_matches").select("id,league").in("id", ids), db.from("ta_live_da").select("match_id,n,da,fin").in("match_id", ids)]);
  if (rows.error || saved.error) throw new Error((rows.error ?? saved.error)!.message);
  const league = new Map(rows.data.map((r) => [r.id as number, slug.get(r.league) ?? ""]));
  const old = new Map(saved.data.map((r) => [r.match_id as number, r as { n: number; da: DaMin[] | null; fin: boolean }]));
  const todo = live.filter(([id]) => PLAYS.has(league.get(Number(id)) ?? "") && !old.get(Number(id))?.fin);
  const errors: string[] = [];
  let done = 0;
  const one = async ([key, g]: [string, EspnLive]) => {
    const id = Number(key), was = old.get(id), first = Math.max(1, Math.floor(((was?.n ?? 0) - AGAIN) / PAGE) + 1);
    const plays: Play[] = [];
    let n = 0;
    for (let page = first, pages = first; page <= pages; page++) {
      const res = await fetch(`${ESPN_PLAYS}/${league.get(id)}/events/${g.eid}/competitions/${g.eid}/plays?limit=${PAGE}&page=${page}`, { headers: { "user-agent": "TradingAnalytics/1.0 (uso personale)" }, signal: AbortSignal.timeout(20000) });
      if (res.status === 404) break; // nessuna azione per questa partita
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = await res.json() as { count?: number; pageCount?: number };
      n = Number(j.count) || 0; pages = Number(j.pageCount) || 0;
      plays.push(...espnPlays(j, g.hid, g.aid));
    }
    const last = plays[plays.length - 1];
    if (!last && first > 1) return; // pagina senza azioni con la palla: si riprova tra un minuto
    // di solito sono circa 16 azioni al minuto: se sono poche, per questa partita ESPN non le dà tutte. Si salva "non si sa" (null), non zero attacchi.
    const da = last && n >= 5 * last.m ? mergeDa(was?.da ?? [], dangerous(plays), first > 1 ? plays[0] : null) : null;
    const { error: e } = await db.from("ta_live_da").upsert({ match_id: id, n, da, fin: g.st === "post", at: new Date().toISOString() });
    if (e) throw new Error(e.message);
    done++;
  };
  // quattro partite per volta, per non tenere in memoria troppi file
  const queue = [...todo];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let x = queue.shift(); x; x = queue.shift()) await one(x).catch((e) => { errors.push(`${x![0]}: ${(e as Error).message}`); });
  }));
  if (errors.length) await logError(null, null, "espn", "attacks", errors.join("; "));
  return { matches: todo.length, saved: done, errors };
}

async function sha(text: string) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(h)].slice(0, 6).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function upload(path: string, text: string, cache: string) {
  const { error } = await db.storage.from(BUCKET).upload(path, new Blob([text], { type: "application/json" }), {
    upsert: true, contentType: "application/json", cacheControl: cache,
  });
  if (error) throw new Error(`upload ${path}: ${error.message}`);
}

async function publish(force = false) {
  const { data: meta } = await db.from("ta_meta").select("value").eq("key", "published").maybeSingle();
  const pub = (meta?.value ?? { seasons: {} }) as {
    seasons: Record<string, { path: string; n: number; updatedAt: string }>;
    ref?: { path: string };
    stale?: { path: string; at: string }[];
  };
  const { data: state, error } = await db.rpc("ta_seasons_state");
  if (error) throw new Error(error.message);
  const changed: string[] = [], stale: string[] = [];
  for (const s of state as { season: string; n: number; updated_at: string }[]) {
    const prev = pub.seasons[s.season];
    if (!force && prev && new Date(prev.updatedAt) >= new Date(s.updated_at) && prev.n === Number(s.n)) continue;
    const { data: snap, error: e2 } = await db.rpc("ta_snapshot", { p_season: s.season });
    if (e2) throw new Error(e2.message);
    const text = JSON.stringify(snap);
    const path = `v1/m-${seasonCode(s.season)}-${await sha(text)}.json`;
    if (prev?.path !== path) {
      await upload(path, text, "31536000");
      if (prev?.path) stale.push(prev.path);
    }
    pub.seasons[s.season] = { path, n: Number(s.n), updatedAt: new Date(s.updated_at).toISOString() };
    changed.push(s.season);
  }
  const { data: ref, error: e3 } = await db.rpc("ta_reference_snapshot");
  if (e3) throw new Error(e3.message);
  const refText = JSON.stringify(ref);
  const refPath = `v1/ref-${await sha(refText)}.json`;
  if (pub.ref?.path !== refPath) {
    await upload(refPath, refText, "31536000");
    if (pub.ref?.path) stale.push(pub.ref.path);
    pub.ref = { path: refPath };
  }
  const manifest = {
    v: 1, generatedAt: new Date().toISOString(), ref: pub.ref,
    seasons: Object.entries(pub.seasons).sort(([a], [b]) => a.localeCompare(b)).map(([season, v]) => ({ season, ...v })),
  };
  await upload("v1/manifest.json", JSON.stringify(manifest), "60");
  // i file sostituiti restano un giorno: chi sta scaricando con l'indice di prima non trova un errore
  const now = Date.now(), inUse = new Set([pub.ref!.path, ...Object.values(pub.seasons).map((x) => x.path)]);
  const waiting = [...(pub.stale ?? []), ...stale.map((path) => ({ path, at: new Date(now).toISOString() }))].filter((x) => !inUse.has(x.path));
  const old = waiting.filter((x) => now - Date.parse(x.at) > 86400000).map((x) => x.path);
  pub.stale = waiting.filter((x) => !old.includes(x.path));
  await db.from("ta_meta").upsert({ key: "published", value: pub, updated_at: new Date().toISOString() });
  if (old.length) await db.storage.from(BUCKET).remove(old);
  return { changed, removed: old.length, manifest: manifest.seasons.length };
}

// --- loghi delle squadre (TheSportsDB, servizio gratuito: poche richieste al minuto) ---
// Nomi dei paesi usati da TheSportsDB (alcune squadre giocano nel campionato di un altro paese: Galles, Monaco, Andorra).
const COUNTRY: Record<string, string[]> = {
  ITA: ["Italy"], ENG: ["England", "Wales"], ESP: ["Spain", "Andorra"], FRA: ["France", "Monaco"], GER: ["Germany"],
  NED: ["The Netherlands", "Netherlands", "Holland"], POR: ["Portugal"], DNK: ["Denmark"], ROU: ["Romania"], CRO: ["Croatia"],
  GRE: ["Greece"], NOR: ["Norway"], BEL: ["Belgium"], TUR: ["Turkey"], AUT: ["Austria"], SVK: ["Slovakia"], AZE: ["Azerbaijan"],
  UKR: ["Ukraine"], CZE: ["Czech Republic", "Czechia"], SCO: ["Scotland"],
};
const TSDB_KEYS = ["123", "3"];
// Nomi con cui TheSportsDB conosce squadre che le fonti abbreviano (solo per la ricerca dello stemma).
const SEARCH_AS: Record<string, string[]> = {
  "Univ. Craiova": ["Universitatea Craiova"], "FC Rapid Bucuresti": ["Rapid Bucuresti"], "Concordia": ["Concordia Chiajna"],
  "Metaloglobus Bucharest": ["Metaloglobus"], "Ferrol": ["Racing Ferrol"], "Gorica": ["HNK Gorica"], "Horsens": ["AC Horsens"],
  "Midtjylland": ["FC Midtjylland"], "Nacional": ["CD Nacional"],
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const norm = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

type TsdbTeam = { strTeam?: string; strAlternate?: string; strSport?: string; strCountry?: string; strBadge?: string; strTeamBadge?: string };
async function tsdbSearch(name: string): Promise<{ teams: TsdbTeam[]; limited: boolean }> {
  for (const key of TSDB_KEYS) {
    const res = await fetch(`https://www.thesportsdb.com/api/v1/json/${key}/searchteams.php?t=${encodeURIComponent(name)}`).catch(() => null);
    // 429 o pagina di blocco (Cloudflare 1015 risponde 403/503 con HTML): riprovare più tardi, non "stemma assente".
    if (!res || res.status === 429 || res.status === 403 || res.status >= 500) return { teams: [], limited: true };
    if (!res.ok) continue;
    const j = await res.json().catch(() => null) as { teams?: TsdbTeam[] | null } | null;
    if (j && "teams" in j) return { teams: j.teams ?? [], limited: false };
    if (!j) return { teams: [], limited: true };
  }
  return { teams: [], limited: false };
}

function pickBadge(cands: TsdbTeam[], name: string, country: string): string | null {
  const want = COUNTRY[country] ?? [], n = norm(name);
  let best: { s: number; url: string } | null = null;
  for (const t of cands) {
    const url = t.strBadge || t.strTeamBadge;
    if (!url || !/^https:\/\/([a-z0-9-]+\.)?thesportsdb\.com\//.test(url) || (t.strSport && t.strSport !== "Soccer")) continue;
    const tn = norm(t.strTeam ?? "");
    if (/(women|femen|femin|ladies|u1[0-9]|u2[0-3]|reserves|youth)/.test(tn)) continue;
    let s = t.strCountry && want.includes(t.strCountry) ? 10 : 0;
    const alts = [tn, ...(t.strAlternate ?? "").split(",").map(norm)].filter(Boolean);
    if (alts.includes(n)) s += 5; else if (alts.some((a) => a.includes(n) || n.includes(a))) s += 2;
    if (s >= 10 && (!best || s > best.s)) best = { s, url };
  }
  return best?.url ?? null;
}

async function syncLogos(limit = 12) {
  const { data: teams, error } = await db.from("ta_teams").select("id,country,name")
    .is("logo", null).or(`logo_checked_at.is.null,logo_checked_at.lt.${new Date(Date.now() - 30 * 86400000).toISOString()}`)
    .order("id").limit(limit);
  if (error) throw new Error(error.message);
  let found = 0, checked = 0, limited = false;
  for (const t of teams ?? []) {
    const { data: al } = await db.from("ta_team_aliases").select("alias").eq("team_country", t.country).eq("team_name", t.name);
    const known = [...new Set([t.name, ...(al ?? []).map((a: { alias: string }) => a.alias)])].sort((a, b) => b.length - a.length);
    const names = [...new Set([...(SEARCH_AS[t.name] ?? []), ...known])].slice(0, 3);
    let logo: string | null = null;
    for (const n of names) {
      const r = await tsdbSearch(n);
      await sleep(1300);
      if (r.limited) { limited = true; break; }
      logo = pickBadge(r.teams, n, t.country);
      if (logo) break;
    }
    if (limited) break;
    checked++;
    if (logo) found++;
    await db.from("ta_teams").update({ logo, logo_checked_at: new Date().toISOString() }).eq("id", t.id);
  }
  const { count } = await db.from("ta_teams").select("id", { count: "exact", head: true }).is("logo_checked_at", null);
  const pub = found ? await publish() : null;
  return { checked, found, limited, remaining: count ?? null, published: !!pub };
}

/** Aggiornamento completo su richiesta: tutte le leghe in sequenza, quote, pubblicazione. */
async function refreshAll(leagues: League[]) {
  const t0 = Date.now(), out: Record<string, unknown> = {};
  for (const lg of [...leagues].sort((a, b) => (a.code === "CL" ? 1 : 0) - (b.code === "CL" ? 1 : 0))) {
    const steps = await syncLeague(lg, "current");
    out[lg.code] = steps.map((x) => (x as { error?: string }).error ? `errore: ${(x as { error: string }).error}` : `${(x as { updated?: number }).updated ?? 0}+${(x as { inserted?: number }).inserted ?? 0}`).join(" ");
  }
  out.fixtures = Object.keys(await syncFixturesOdds(leagues)).length;
  out.publish = await publish();
  out.ms = Date.now() - t0;
  return out;
}

Deno.serve(async (req) => {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  const token = req.headers.get("x-ta-token") ?? "";
  const { data: ok } = await db.rpc("ta_check_sync_token", { p_token: token });
  if (!ok) return json({ error: "non autorizzato" }, 401);

  let body: { mode?: string; league?: string; scope?: "current" | "all"; force?: boolean; limit?: number; name?: string; full?: boolean; season?: string; hours?: number } = {};
  try { body = await req.json(); } catch { /* corpo vuoto */ }
  const t0 = Date.now();
  try {
    const { data: leagues, error } = await db.from("ta_leagues").select("*").eq("active", true);
    if (error) throw new Error(error.message);
    if (body.mode === "league") {
      const lg = (leagues as League[]).find((l) => l.code === body.league);
      if (!lg) return json({ error: `campionato ${body.league} non attivo` }, 400);
      return json({ league: lg.code, steps: await syncLeague(lg, body.scope ?? "current"), ms: Date.now() - t0 });
    }
    if (body.mode === "fixtures") return json({ fixtures: await syncFixturesOdds(leagues as League[]), ms: Date.now() - t0 });
    if (body.mode === "publish") return json({ publish: await publish(!!body.force), ms: Date.now() - t0 });
    if (body.mode === "refresh") return json({ refresh: await refreshAll(leagues as League[]) });
    if (body.mode === "espn") {
      const lg = (leagues as League[]).find((l) => l.code === body.league);
      if (!lg) return json({ error: `campionato ${body.league} non attivo` }, 400);
      return json({ league: lg.code, espn: await syncEspn(lg, body.season ?? currentSeason(), body.full !== false), ms: Date.now() - t0 });
    }
    if (body.mode === "live") return json({ live: await syncLive(leagues as League[], body.hours), ms: Date.now() - t0 });
    if (body.mode === "attacks") return json({ attacks: await syncAttacks(leagues as League[]), ms: Date.now() - t0 });
    if (body.mode === "logos") return json({ logos: await syncLogos(body.limit ?? 12), ms: Date.now() - t0 });
    if (body.mode === "probe-logos") {
      const r = await tsdbSearch(body.name ?? "Arsenal");
      return json({ n: r.teams.length, limited: r.limited, sample: r.teams.slice(0, 3).map((t) => ({ team: t.strTeam, country: t.strCountry, badge: t.strBadge ?? t.strTeamBadge })) });
    }
    return json({ error: "mode sconosciuto" }, 400);
  } catch (e) {
    await logError(body.league ?? null, null, "sync", body.mode ?? "?", (e as Error).message);
    return json({ error: (e as Error).message }, 500);
  }
});

// Minuti dei gol da ESPN (API pubblica del sito, senza chiave): per ogni partita finita
// dà ogni gol con minuto, squadra (anche autogol e rigori) e marcatore.
// Qui solo funzioni pure (usate dalla Edge Function e dai test): lettura del JSON e
// abbinamento alle partite già in archivio (stessa data ±1 giorno, stesso risultato, nomi simili).

export interface EspnGame {
  date: string;            // giorno UTC 'yyyy-mm-dd'
  home: string; away: string;
  fh: number; fa: number;
  goal_min: string;        // "12h,49a,93h" ("" se 0-0)
  goal_by: string;         // marcatori nello stesso ordine, separati da "|"
  /** gol all'intervallo (casa, ospite) dal minuto ESPN: "45'+2'" è ancora primo tempo; null se la squadra di un gol non è nota */
  hh: number | null; ha: number | null;
}

type Json = Record<string, unknown>;
const arr = (x: unknown): Json[] => (Array.isArray(x) ? x as Json[] : []);
const obj = (x: unknown): Json => (x && typeof x === "object" ? x as Json : {});

/** Il gol è del primo tempo: minuto base fino al 45 (anche "45'+3'"). */
export const espnFirstHalf = (s: string | undefined) => {
  const m = /^(\d{1,3})'?/.exec((s ?? "").trim());
  return !!m && Number(m[1]) <= 45;
};

/** "45'+3'" → 48, "90'+5'" → 95, "17'" → 17; null se illeggibile. */
export function espnMinute(s: string | undefined): number | null {
  const m = /^(\d{1,3})'?(?:\s*\+\s*(\d{1,2})'?)?$/.exec((s ?? "").trim());
  if (!m) return null;
  const v = Number(m[1]) + Number(m[2] ?? 0);
  return v >= 1 && v <= 135 ? v : null;
}

/** Ordine dei gol: prima il minuto base, poi il recupero ("45'+3'" viene prima di "47'"). */
export const goalOrder = (s: string): number => {
  const m = /^(\d{1,3})\D*(\d{1,2})?/.exec(s.trim());
  return m ? Number(m[1]) * 100 + Number(m[2] ?? 0) : 0;
};

/**
 * Partite finite nei tempi regolamentari con tutti i gol leggibili.
 * Scartate: supplementari o rigori (i minuti oltre il 90' non si distinguono dal recupero),
 * gol senza minuto, conteggi che non tornano con il risultato.
 */
export function espnGames(json: unknown): EspnGame[] {
  const out: EspnGame[] = [];
  for (const e of arr(obj(json).events)) {
    const st = obj(obj(e.status).type);
    if (st.completed !== true || st.name !== "STATUS_FULL_TIME") continue;
    const c = obj(arr(e.competitions)[0]);
    const teams = arr(c.competitors);
    const H = teams.find((t) => t.homeAway === "home"), A = teams.find((t) => t.homeAway === "away");
    if (!H || !A) continue;
    const fh = Number(H.score), fa = Number(A.score);
    if (!Number.isInteger(fh) || !Number.isInteger(fa)) continue;
    const hid = String(obj(H.team).id ?? H.id), aid = String(obj(A.team).id ?? A.id);
    const goals = arr(c.details).filter((d) => d.scoringPlay === true && d.shootout !== true);
    if (goals.length !== fh + fa) continue;
    const toks: { min: number; ord: number; first: boolean; side: "h" | "a" | null; by: string }[] = [];
    let bad = false;
    for (const g of goals) {
      const min = espnMinute(obj(g.clock).displayValue as string | undefined);
      if (min === null) { bad = true; break; }
      const tid = String(obj(g.team).id ?? "");
      const side = tid === hid ? "h" : tid === aid ? "a" : null;
      const who = String(obj(obj(arr(g.athletesInvolved)[0])).displayName ?? "").replace(/[|,]/g, " ").trim();
      toks.push({ min, ord: goalOrder(String(obj(g.clock).displayValue)), first: espnFirstHalf(obj(g.clock).displayValue as string | undefined), side, by: who + (g.ownGoal === true ? " (aut.)" : g.penaltyKick === true ? " (rig.)" : "") });
    }
    if (bad) continue;
    // ESPN dà i dettagli in ordine di tempo; per sicurezza si riordina (stabile) sul minuto,
    // con il recupero dopo il minuto base: 45'+3' viene prima del 47'
    toks.sort((x, y) => x.ord - y.ord);
    const nh = toks.filter((t) => t.side === "h").length, na = toks.filter((t) => t.side === "a").length;
    const sided = nh === fh && na === fa;
    const date = String(e.date ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    out.push({
      date, home: String(obj(H.team).displayName ?? ""), away: String(obj(A.team).displayName ?? ""), fh, fa,
      goal_min: toks.map((t) => `${t.min}${sided ? t.side : ""}`).join(","),
      goal_by: toks.map((t) => t.by).join("|"),
      hh: sided ? toks.filter((t) => t.first && t.side === "h").length : null,
      ha: sided ? toks.filter((t) => t.first && t.side === "a").length : null,
    });
  }
  return out;
}

const STOP = new Set(["fc", "cf", "ac", "afc", "sc", "ssc", "us", "as", "cd", "ud", "sd", "rc", "rcd", "fk", "nk", "hnk", "bk", "sk", "sv", "vfb", "vfl", "tsg", "calcio", "club", "de", "del", "la", "le", "1", "the"]);
export const nameTokens = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).filter((t) => t && !STOP.has(t));

/** Parole comuni a tante squadre: da sole non bastano a riconoscerne una ("Manchester United" non è "Newcastle United"). */
const GENERIC = new Set(["united", "city", "town", "real", "sporting", "racing", "deportivo", "atletico", "athletic", "rovers", "wanderers", "albion", "union", "dynamo", "dinamo", "fortuna", "borussia", "eintracht", "county"]);

/** Somiglianza tra due nomi: parole in comune o una che inizia con l'altra (almeno 4 lettere). */
export function nameScore(a: string, names: string[]): number {
  const A = nameTokens(a);
  let best = 0;
  for (const n of names) {
    const B = nameTokens(n);
    let s = 0;
    for (const x of A) for (const y of B) {
      if (x === y) s += GENERIC.has(x) ? 0.5 : 2;
      else if (x.length >= 4 && y.length >= 4 && (x.startsWith(y) || y.startsWith(x))) s += 1;
    }
    best = Math.max(best, s);
  }
  return best;
}

export interface DbGame { id: number; date: string; fh: number; fa: number; home: string[]; away: string[] }

const dayDiff = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;

/**
 * Abbina ogni partita ESPN a una partita dell'archivio: data entro un giorno, stesso risultato,
 * almeno un nome simile; se due partite sono ugualmente buone non si abbina nessuna (meglio un minuto in meno che uno sbagliato).
 */
export function matchGames(games: EspnGame[], db: DbGame[]): { id: number; g: EspnGame }[] {
  const out: { id: number; g: EspnGame }[] = [], used = new Set<number>();
  for (const g of games) {
    const cands = db.filter((d) => d.fh === g.fh && d.fa === g.fa && dayDiff(d.date, g.date) <= 1)
      .map((d) => ({ d, h: nameScore(g.home, d.home), a: nameScore(g.away, d.away) }))
      .filter((x) => (x.h > 0 && x.a > 0) || x.h >= 1 || x.a >= 1)
      .map((x) => ({ d: x.d, s: x.h + x.a }))
      .sort((x, y) => y.s - x.s);
    if (!cands.length || (cands[1] && cands[1].s === cands[0].s) || used.has(cands[0].d.id)) continue;
    used.add(cands[0].d.id);
    out.push({ id: cands[0].d.id, g });
  }
  return out;
}

/** Mesi 'yyyymm' della stagione '2026/27' (luglio–giugno) fino a oggi; `recent` = solo gli ultimi due. */
export function seasonMonths(season: string, today: string, recent: boolean): string[] {
  const y = Number(season.slice(0, 4)), out: string[] = [];
  const end = today.slice(0, 7).replace("-", "");
  for (let k = 0; k < 12; k++) {
    const mm = 7 + k, yy = y + (mm > 12 ? 1 : 0), m = ((mm - 1) % 12) + 1;
    const code = `${yy}${String(m).padStart(2, "0")}`;
    if (code > end) break;
    out.push(code);
  }
  return recent ? out.slice(-2) : out;
}

// --- diretta (1.24): stato delle partite in corso dal tabellone ESPN del giorno ---

/** Un gol o un'espulsione: minuto come lo scrive ESPN ("45'+2'"), squadra, giocatore. */
export interface LiveEvent { k: "g" | "r"; min: string; side: "h" | "a" | null; by: string; og?: 1; pen?: 1 }
/** Statistiche di una squadra in diretta (null se ESPN non le dà per quel campionato). */
export interface LiveStats { sh: number | null; sot: number | null; co: number | null; poss: number | null; fo: number | null }
export interface EspnLive {
  eid: string; ko: string;           // id ESPN e calcio d'inizio (ISO)
  hid: string; aid: string;          // id ESPN delle due squadre (servono a leggere le azioni)
  home: string; away: string;
  /** pre = non iniziata, in = si gioca (anche intervallo), post = finita; ht = intervallo */
  st: "pre" | "in" | "post"; ht: boolean; status: string;
  period: number; clock: string;     // tempo (1, 2, 3+ supplementari) e minuto mostrato ("67'", "45'+2'")
  h: number; a: number; rh: number; ra: number;
  sh: LiveStats; sa: LiveStats; ev: LiveEvent[];
}

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
function liveStats(c: Json): LiveStats {
  const get = (name: string) => num(obj(arr(c.statistics).find((s) => s.name === name)).displayValue);
  return { sh: get("totalShots"), sot: get("shotsOnTarget"), co: get("wonCorners"), poss: get("possessionPct"), fo: get("foulsCommitted") };
}

/** Partite del tabellone ESPN con punteggio, minuto, gol, espulsioni e statistiche. */
export function espnLive(json: unknown): EspnLive[] {
  const out: EspnLive[] = [];
  for (const e of arr(obj(json).events)) {
    const status = obj(e.status), type = obj(status.type);
    const c = obj(arr(e.competitions)[0]);
    const teams = arr(c.competitors);
    const H = teams.find((t) => t.homeAway === "home"), A = teams.find((t) => t.homeAway === "away");
    if (!H || !A) continue;
    const state = String(type.state ?? "");
    // per ESPN è "post" anche una partita rinviata, con 0–0: finita è solo quella giocata (1.49)
    const st = state === "in" ? "in" : state === "post" && type.completed !== false ? "post" : "pre";
    const hid = String(obj(H.team).id ?? H.id), aid = String(obj(A.team).id ?? A.id);
    const ev: LiveEvent[] = [];
    for (const d of arr(c.details)) {
      if (d.shootout === true) continue;
      const k = d.scoringPlay === true ? "g" : d.redCard === true ? "r" : null;
      if (!k) continue;
      const tid = String(obj(d.team).id ?? "");
      const x: LiveEvent = {
        k, min: String(obj(d.clock).displayValue ?? ""), side: tid === hid ? "h" : tid === aid ? "a" : null,
        by: String(obj(arr(d.athletesInvolved)[0]).displayName ?? "").trim(),
      };
      if (d.ownGoal === true) x.og = 1;
      if (d.penaltyKick === true) x.pen = 1;
      ev.push(x);
    }
    const reds = (s: "h" | "a") => ev.filter((x) => x.k === "r" && x.side === s).length;
    out.push({
      eid: String(e.id ?? ""), ko: String(e.date ?? ""), hid, aid,
      home: String(obj(H.team).displayName ?? ""), away: String(obj(A.team).displayName ?? ""),
      st, ht: type.name === "STATUS_HALFTIME", status: String(type.name ?? ""),
      period: num(status.period) ?? 0, clock: String(status.displayClock ?? ""),
      h: num(H.score) ?? 0, a: num(A.score) ?? 0, rh: reds("h"), ra: reds("a"),
      sh: liveStats(H), sa: liveStats(A), ev,
    });
  }
  return out;
}

/**
 * Risultati finali visti in diretta (id → gol casa e ospiti): quelli già nel file di prima più le partite appena finite.
 * Senza, dopo 4 ore la partita usciva dalla diretta e restava senza risultato fino a quello ufficiale, di solito il giorno dopo (1.49).
 */
export function finals(prev: { m?: Record<string, EspnLive>; f?: Record<string, [number, number]> } | null, now: Record<string, EspnLive>): Record<string, [number, number]> {
  const f = { ...prev?.f };
  for (const [id, g] of [...Object.entries(prev?.m ?? {}), ...Object.entries(now)]) if (g.st === "post") f[id] = [g.h, g.a];
  return f;
}

export interface DbFixture { id: number; ko: string; home: string[]; away: string[] }

/**
 * Abbina le partite ESPN a quelle in calendario: calcio d'inizio entro 3 ore e nomi simili
 * (entrambe le squadre, o una sola con un nome molto simile); in caso di parità nessun abbinamento.
 */
export function matchLive(games: EspnLive[], db: DbFixture[]): { id: number; g: EspnLive }[] {
  const out: { id: number; g: EspnLive }[] = [], used = new Set<number>();
  for (const g of games) {
    const t = Date.parse(g.ko);
    if (!Number.isFinite(t)) continue;
    const cands = db.filter((d) => Math.abs(Date.parse(d.ko) - t) <= 3 * 3600000)
      .map((d) => ({ d, h: nameScore(g.home, d.home), a: nameScore(g.away, d.away) }))
      .filter((x) => (x.h > 0 && x.a > 0) || x.h >= 2 || x.a >= 2)
      .map((x) => ({ d: x.d, s: x.h + x.a }))
      .sort((x, y) => y.s - x.s);
    if (!cands.length || (cands[1] && cands[1].s === cands[0].s) || used.has(cands[0].d.id)) continue;
    used.add(cands[0].d.id);
    out.push({ id: cands[0].d.id, g });
  }
  return out;
}

/** Giorni 'yyyymmdd' del tabellone da chiedere: quello del calcio d'inizio (UTC) e, di notte, anche il giorno prima (ESPN ragiona con l'ora americana). */
export function liveDays(kickoffs: string[]): string[] {
  const out = new Set<string>();
  for (const k of kickoffs) {
    const t = Date.parse(k);
    if (!Number.isFinite(t)) continue;
    const d = new Date(t);
    out.add(d.toISOString().slice(0, 10).replace(/-/g, ""));
    if (d.getUTCHours() < 8) out.add(new Date(t - 86400000).toISOString().slice(0, 10).replace(/-/g, ""));
  }
  return [...out].sort();
}

// --- attacchi pericolosi (1.47): dalle singole azioni di ESPN, che hanno la posizione in campo ---

/** Campionati (sigla ESPN) con tutte le azioni, tocchi e passaggi compresi. Negli altri ESPN dà solo tiri, angoli e falli. */
export const PLAYS = new Set(["ita.1", "eng.1", "eng.2", "esp.1", "ger.1", "fra.1", "ned.1", "por.1", "uefa.champions"]);
/** Azioni con la palla: passaggio, cross, tocco, dribbling, rimessa, punizione, rinvio dal fondo, tiri, gol. */
const ON_BALL = new Set([118, 65, 178, 124, 96, 110, 117, 135, 106, 136, 114, 70, 137, 138, 173, 98]);
/** Da qui in avanti (0 = propria porta, 100 = porta avversaria) il possesso diventa un attacco pericoloso. */
const DANGER = 70;

/** Un'azione con la palla: tempo, minuto con il recupero sommato (45'+2' → 47), squadra (0 casa, 1 ospiti), posizione. */
export interface Play { p: 1 | 2; m: number; side: 0 | 1; x: number }
/** Attacchi pericolosi in un minuto: tempo, minuto, casa, ospiti. */
export type DaMin = [number, number, number, number];

/** Le azioni con la palla dei 90 minuti, nell'ordine di ESPN. */
export function espnPlays(json: unknown, hid: string, aid: string): Play[] {
  const out: Play[] = [];
  for (const e of arr(obj(json).items)) {
    const p = Number(obj(e.period).number);
    const clock = /^(\d{1,3})'?(?:\s*\+\s*(\d{1,2}))?/.exec(String(obj(e.clock).displayValue ?? "").trim());
    const team = /\/teams\/(\d+)/.exec(String(obj(e.team).$ref ?? ""))?.[1];
    const side = team === hid ? 0 : team === aid ? 1 : null, x = num(e.fieldPositionX);
    if ((p !== 1 && p !== 2) || !clock || side === null || x === null || !ON_BALL.has(Number(obj(e.type).id))) continue;
    out.push({ p, m: Number(clock[1]) + Number(clock[2] ?? /\d+/.exec(String(obj(e.addedClock).displayValue ?? ""))?.[0] ?? 0), side, x });
  }
  return out;
}

/** Attacchi pericolosi minuto per minuto: uno per ogni possesso che arriva nell'ultimo 30% del campo, nel minuto in cui ci arriva. */
export function dangerous(plays: Play[]): DaMin[] {
  const mins = new Map<number, DaMin>();
  let was: Play | null = null, done = false;
  for (const a of plays) {
    if (!was || was.p !== a.p || was.side !== a.side) done = false; // palla all'altra squadra: possesso nuovo
    was = a;
    if (done || a.x < DANGER) continue;
    done = true;
    const k = a.p * 1000 + a.m, row = mins.get(k) ?? [a.p, a.m, 0, 0];
    row[2 + a.side]++;
    mins.set(k, row);
  }
  return [...mins.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

/** Unisce i minuti già salvati con quelli riletti: il primo minuto riletto può essere a metà, lì vale il vecchio. `from` null = riletta tutta la partita. */
export function mergeDa(old: DaMin[], fresh: DaMin[], from: Play | null): DaMin[] {
  if (!from) return fresh;
  const after = (r: DaMin) => r[0] > from.p || (r[0] === from.p && r[1] > from.m);
  return [...old.filter((r) => !after(r)), ...fresh.filter(after)];
}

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
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).filter((t) => t && !STOP.has(t));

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

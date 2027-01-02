// Quota di oggi di una partita: quota per quota vale la più recente tra quella scaricata e quella scritta
// da chi gioca (scheda Mercati). Le quote che non ha toccato restano quelle scaricate.
// La quota scaricata vale "da quando è cambiata l'ultima volta" (lo dice lo storico del server; senza rete, la prima volta
// che l'ha vista questo dispositivo), così una quota scritta a mano non viene sostituita se quella scaricata è sempre la stessa.
import { getComm } from "./commission";
import { played, type Match } from "./types";
import type { OddsSnap } from "./odds";
import type { MatchQuotes } from "./personal";

export type OddKey = "1" | "X" | "2" | "o25" | "u25";
export const ODD_KEYS: OddKey[] = ["1", "X", "2", "o25", "u25"];
export interface OddNow {
  v: number;
  /** tua = scritta nella scheda Mercati; scaricata = media bookmaker o Betfair dall'archivio */
  src: "tua" | "scaricata";
  /** quando: scritta da te o comparsa con questo valore (ms); null se non si sa */
  t: number | null;
  /** commissione sulle vincite in % (exchange); 0 per i bookmaker */
  comm: number;
  /** nome breve della fonte */
  from: string;
}
export interface CurrentOdds {
  back: Record<OddKey, OddNow | null>; lay: Record<"1" | "X" | "2", OddNow | null>;
  /** gli altri mercati (Over 1,5, Goal, 1° tempo…): l'archivio non li scarica, vale solo la quota scritta da te */
  other: (key: string, side: "b" | "l") => OddNow | null;
}

const EXN: Record<string, string> = { betfair: "Betfair", betflag: "Betflag", exchange: "exchange", book: "bookmaker" };
const DL_BACK: Record<OddKey, (m: Match) => number | null> = { "1": (m) => m.oh, X: (m) => m.od, "2": (m) => m.oa, o25: (m) => m.oo, u25: (m) => m.ou };
const DL_LAY: Record<"1" | "X" | "2", (m: Match) => number | null> = { "1": (m) => m.bh, X: (m) => m.bd, "2": (m) => m.ba };

/** Da quando la quota scaricata ha questo valore: { "b1": [valore, ms], ... } per partita, su questo dispositivo. */
export type Seen = Record<string, [number, number]>;
export function updateSeen(m: Match, seen: Seen, at: number): Seen {
  const out: Seen = { ...seen };
  for (const k of ODD_KEYS) { const v = DL_BACK[k](m); if (v && (!out[`b${k}`] || out[`b${k}`][0] !== v)) out[`b${k}`] = [v, at]; }
  for (const k of ["1", "X", "2"] as const) { const v = DL_LAY[k](m); if (v && (!out[`l${k}`] || out[`l${k}`][0] !== v)) out[`l${k}`] = [v, at]; }
  return out;
}

const HIST_BACK: Record<OddKey, (s: OddsSnap) => number | null> = { "1": (s) => s.o_h, X: (s) => s.o_d, "2": (s) => s.o_a, o25: (s) => s.o_o25, u25: (s) => s.o_u25 };
const HIST_LAY: Record<"1" | "X" | "2", (s: OddsSnap) => number | null> = { "1": (s) => s.bf_h, X: (s) => s.bf_d, "2": (s) => s.bf_a };
/**
 * L'ora vera delle quote scaricate, dallo storico del server (in ordine di tempo): un dispositivo che apre la partita la domenica
 * crederebbe nuova una quota di venerdì. Se nello storico quel valore non c'è, resta l'ora del dispositivo.
 */
export function seenFromHistory(m: Match, seen: Seen, hist: OddsSnap[]): Seen {
  const out: Seen = { ...seen };
  const set = (id: string, v: number | null, get: (s: OddsSnap) => number | null) => {
    let prev: number | null = null;
    for (const s of hist) { const x = get(s); if (v && x === v && prev !== v) out[id] = [v, Date.parse(s.taken_at)]; prev = x; }
  };
  for (const k of ODD_KEYS) set(`b${k}`, DL_BACK[k](m), HIST_BACK[k]);
  for (const k of ["1", "X", "2"] as const) set(`l${k}`, DL_LAY[k](m), HIST_LAY[k]);
  return out;
}

const seenKey = (id: number) => `ta.quoteseen.${id}`;
function readSeen(id: number): Seen { try { return JSON.parse(localStorage.getItem(seenKey(id)) ?? "{}") ?? {}; } catch { return {}; } }
/** Ricorda su questo dispositivo da quando ogni quota scaricata ha il suo valore (at = ora dei dati pubblicati; hist = storico del server, se è arrivato). */
export function syncSeen(m: Match, at: number, hist: OddsSnap[] = []): Seen {
  const old = readSeen(m.id), next = seenFromHistory(m, updateSeen(m, old, at), hist);
  if (JSON.stringify(next) !== JSON.stringify(old)) try { localStorage.setItem(seenKey(m.id), JSON.stringify(next)); } catch { /* memoria piena */ }
  return next;
}

/** Ultima quota scritta a mano per un esito (bozza attuale o quote salvate), con ora e commissione. */
function manual(q: MatchQuotes, key: string, side: "b" | "l", until: number): OddNow | null {
  let best: OddNow | null = null;
  const take = (v: number | null | undefined, t: number, ex: string, comm: number) => {
    if (!v || v <= 1 || t > until) return;
    if (!best || t >= (best.t ?? 0)) best = { v, src: "tua", t, comm: ex === "book" ? 0 : comm, from: EXN[ex] ?? ex };
  };
  for (const s of q.snaps) take(s.q[key]?.[side], s.t, s.ex, s.comm);
  if (q.draft) take(q.draft[key]?.[side], q.draftT ?? 0, q.draftEx ?? "exchange", q.draftComm ?? getComm());
  return best;
}

/**
 * Prima modifica dopo il via: le quote scritte prima della partita si mettono da parte, altrimenti prenderebbero
 * l'ora nuova e la stima perderebbe la sua base.
 */
export function keepPreMatch(q: MatchQuotes, ko: number | null, now = Date.now()): MatchQuotes {
  if (ko === null || now <= ko * 60000 || !q.draft || q.draftT === undefined || q.draftT > ko * 60000) return q;
  const same = JSON.stringify(q.draft);
  if (!Object.values(q.draft).some((x) => x?.b || x?.l) || q.snaps.some((s) => JSON.stringify(s.q) === same)) return q;
  return { ...q, snaps: [...q.snaps, { t: q.draftT, label: "prima del via", ex: q.draftEx ?? "exchange", comm: q.draftComm ?? getComm(), q: q.draft }].slice(-10) };
}

/**
 * Quote di oggi (solo partite non ancora giocate: per quelle giocate valgono le quote di chiusura).
 * Quelle scritte dopo il via sono già quote in diretta: restano fuori dalle analisi di prima della partita (1.42).
 * `all`: anche quelle, solo per i conti della tabella dove sono state scritte.
 */
export function currentOdds(m: Match, q: MatchQuotes, seen: Seen, all = false): CurrentOdds {
  const until = all || m.ko === null ? Infinity : m.ko * 60000;
  const pick = (dl: number | null, dlT: number | null, dlFrom: string, dlComm: number, mine: OddNow | null): OddNow | null => {
    const d: OddNow | null = dl && dl > 1 ? { v: dl, src: "scaricata", t: dlT, comm: dlComm, from: dlFrom } : null;
    if (played(m) || !mine) return d;
    if (!d) return mine;
    return (mine.t ?? 0) >= (d.t ?? 0) ? mine : d;
  };
  const back = {} as CurrentOdds["back"], lay = {} as CurrentOdds["lay"];
  for (const k of ODD_KEYS) back[k] = pick(DL_BACK[k](m), seen[`b${k}`]?.[1] ?? null, "media", 0, manual(q, k, "b", until));
  for (const k of ["1", "X", "2"] as const) lay[k] = pick(DL_LAY[k](m), seen[`l${k}`]?.[1] ?? null, "Betfair", getComm(), manual(q, k, "l", until));
  return { back, lay, other: (key, side) => (played(m) ? null : manual(q, key, side, until)) };
}

const mine = (o: OddNow | null) => (o && o.src === "tua" ? o.v : null);
/** La partita con le quote di oggi al posto di quelle scaricate (per i calcoli che usano la quota di oggi). */
export function withCurrentOdds(m: Match, c: CurrentOdds): Match {
  if (played(m)) return m;
  return {
    ...m, oh: c.back["1"]?.v ?? m.oh, od: c.back.X?.v ?? m.od, oa: c.back["2"]?.v ?? m.oa, oo: c.back.o25?.v ?? m.oo, ou: c.back.u25?.v ?? m.ou,
    bh: c.lay["1"]?.v ?? m.bh, bd: c.lay.X?.v ?? m.bd, ba: c.lay["2"]?.v ?? m.ba,
    // una quota tua vale anche al posto di un'eventuale chiusura già arrivata prima del via
    ch: mine(c.back["1"]) ?? m.ch, cd: mine(c.back.X) ?? m.cd, ca: mine(c.back["2"]) ?? m.ca, co: mine(c.back.o25) ?? m.co, cu: mine(c.back.u25) ?? m.cu,
  };
}

/** "tua, Betfair, 11:02" / "media bookmaker, 10:55" */
export function oddSource(o: OddNow): string {
  const when = o.t ? new Date(o.t).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }) : null;
  const day = o.t && new Date(o.t).toDateString() !== new Date().toDateString() ? new Date(o.t).toLocaleDateString("it-IT", { day: "numeric", month: "numeric" }) + " " : "";
  return `${o.src === "tua" ? `tua, ${o.from}` : o.from}${when ? `, ${day}${when}` : ""}`;
}

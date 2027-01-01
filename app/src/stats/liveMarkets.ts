// Un mercato scelto a partita in corso (1.41): quante volte riusciva prima del via e quante adesso, cosa succede se il punteggio
// resta quello o arriva un gol, e quali statistiche sono pro o contro con questo punteggio e questo minuto.
import { eventMinute, modelMinute, type LiveRow } from "../data/live";
import { invert, split, type FKey, type ProCon, type Row } from "./factors";
import { estimates } from "./highlights";
import { halfProbabilities, liveProbabilities, type HalfProb } from "./live";
import { LIVE_TABLES } from "./liveTables";
import { marketProb } from "./signals";

type Goals = { lh: number; la: number };
/** Lo stato della partita; `second`: gol già segnati nel 2° tempo, null se gli eventi non tornano con il punteggio. */
export interface LiveAt { min: number; h: number; a: number; second: number | null }

export function liveAt(r: LiveRow): LiveAt {
  const min = modelMinute(r), goals = r.ev.filter((e) => e.k === "g");
  const second = r.period < 2 || r.ht ? 0 : goals.length === r.h + r.a && goals.every((e) => eventMinute(e) !== null) ? goals.filter((e) => eventMinute(e)! > 45).length : null;
  return { min, h: r.h, a: r.a, second };
}

const half = (key: string) => key.endsWith("h1") || key.endsWith("h2");
function halfChance(key: string, x: HalfProb): number | null {
  if (key === "o05h2") return x.h2;
  if (key === "u05h2") return x.h2 === null ? null : 1 - x.h2;
  if (!x.ht || !key.endsWith("h1")) return null;
  if (key === "1h1") return x.ht.home; if (key === "Xh1") return x.ht.draw; if (key === "2h1") return x.ht.away;
  const v = x.ht.over[Number(key[1])];
  return v === undefined ? null : key[0] === "o" ? v : 1 - v;
}

/** Quanto è probabile ogni mercato del registro in quello stato (null se non si può dire, es. il 1° tempo dopo l'intervallo). */
export function chancesAt(g: Goals, st: LiveAt): (key: string) => number | null {
  const full = liveProbabilities(g.lh, g.la, st);
  let hp: HalfProb | null = null;
  return (key) => (half(key) ? halfChance(key, (hp ??= halfProbabilities(g.lh, g.la, st, st.second))) : marketProb(key, full));
}
/** Prima del via: gli stessi numeri di Sintesi e Mercati. */
export function chancesBefore(g: Goals): (key: string) => number | null {
  const at = chancesAt(g, { min: 0, h: 0, a: 0, second: 0 }), e = estimates(g);
  const same: Record<string, number> = { o15h1: e.ht15, u15h1: 1 - e.ht15, o05h2: e.h2, u05h2: 1 - e.h2 };
  return (key) => same[key] ?? at(key);
}

/** Con questo punteggio il mercato è già deciso (o quasi): non c'è più niente da analizzare. */
export const decided = (p: number) => p < 0.005 || p > 0.995;

export interface Step { t: number; p: number }
export interface Ahead { stay: Step[]; goal: { side: "h" | "a"; h: number; a: number; p: number }[] }
/** Da qui in poi: se il punteggio resta quello fino ai prossimi minuti, e se segna l'una o l'altra adesso. */
export function ahead(key: string, g: Goals, st: LiveAt): Ahead {
  const marks = key.endsWith("h1") ? [10, 20, 30, 40] : key.endsWith("h2") ? [45, 60, 70, 80, 88] : [15, 30, 45, 60, 75, 85];
  const at = (x: LiveAt) => chancesAt(g, x)(key);
  const stay = marks.filter((t) => t >= st.min + 3).map((t) => ({ t, p: at({ ...st, min: t, second: st.min < 45 ? 0 : st.second }) })).filter((x): x is Step => x.p !== null);
  const second = st.min >= 45 && st.second !== null ? st.second + 1 : st.second;
  const goal = (["h", "a"] as const).map((side) => { const h = st.h + (side === "h" ? 1 : 0), a = st.a + (side === "a" ? 1 : 0); return { side, h, a, p: at({ ...st, h, a, second }) }; })
    .filter((x): x is Ahead["goal"][number] => x.p !== null);
  return { stay, goal };
}

/** I minuti a cui sono state misurate le tabelle: si usa il più vicino. */
const ANCHORS = [10, 25, 45, 60, 75, 85], UNTIL = [17, 34, 52, 67, 80, 90];
const near = (min: number) => ANCHORS[UNTIL.findIndex((u) => min <= u)];

/** Quale tabella vale per il mercato con questo punteggio; neg = il mercato è il contrario della tabella (es. Under). */
export function tableKey(key: string, st: LiveAt): { k: string; at: number; neg: boolean } | null {
  const T = st.h + st.a, d = st.h - st.a, t = near(st.min), lead = d === 0 ? "0" : d === 1 ? "p" : d === -1 ? "m" : null;
  const ou = /^([ou])(\d)5(h1)?$/.exec(key);
  if (ou) {
    const r = Number(ou[2]) + 1 - T, neg = ou[1] === "u";
    if (r < 1) return null;
    if (!ou[3]) return { k: `g${T}${r}`, at: t, neg };
    return st.min >= 45 ? null : { k: `h${T}${r}`, at: Math.min(25, t), neg };
  }
  if (key === "o05h2" || key === "u05h2") return st.min < 45 ? { k: "s", at: 45, neg: key[0] === "u" } : st.second === 0 ? { k: `g${T}1`, at: t, neg: key[0] === "u" } : null;
  if (key === "gg" || key === "ng") {
    if (st.h && st.a) return null;
    return { k: !T ? "b0" : st.h ? "ba" : "bh", at: t, neg: key === "ng" };
  }
  if (!lead) return null;
  if (key === "1" || key === "X" || key === "2") return { k: key + lead, at: t, neg: false };
  return st.min < 45 ? { k: `${key[0]}h${lead}`, at: Math.min(25, t), neg: false } : null;
}

/** Su quali partite è misurata la tabella, in parole. */
export function measuredOn(key: string, st: LiveAt): string {
  const T = st.h + st.a, d = st.h - st.a;
  if (/^[ou]\d5(h1)?$/.test(key) || (key.endsWith("h2") && st.min >= 45)) return !T ? "sullo 0-0" : T === 1 ? "con un gol già segnato" : `con ${T} gol già segnati`;
  if (key.endsWith("h2")) return "con qualsiasi punteggio";
  if (key === "gg" || key === "ng") return T ? "con una squadra ancora a zero" : "sullo 0-0";
  return !d ? "in parità" : `con la squadra ${d > 0 ? "di casa" : "ospite"} avanti di un gol`;
}

export interface LiveProCon extends ProCon { /** minuto della misura */ at: number }
/** Pro e contro del mercato scelto con il punteggio di adesso; null se in quella situazione nessuna statistica sposta abbastanza. */
export function liveProCon(key: string, side: "back" | "lay", st: LiveAt, vals: Partial<Record<FKey, number>>): LiveProCon | null {
  const w = tableKey(key, st), raw = w && LIVE_TABLES[`${w.k}@${w.at}`];
  if (!w || !raw) return null;
  const yes = raw[2] ? raw[2].split(";").map((r) => { const [k, ...n] = r.split(" "); return [k, ...n.map(Number)] as Row; }) : [];
  const t = { n: raw[0], avg: raw[1], yes, weak: [] };
  return { ...split(w.neg !== (side === "lay") ? invert(t) : t, vals), at: w.at };
}

// Tutti i mercati da bookmaker sul calcio (solo puntate a favore: sui bookmaker non si banca), con la probabilità
// del modello di Poisson. Funzioni pure, verificate in tests/markets.test.ts con un ricalcolo indipendente.
//
// Da dove vengono i numeri:
// - mercati sul risultato finale: tabella dei risultati esatti del modello tarato (Dixon-Coles), la stessa di 1X2/Over/GG;
// - mercati di un tempo solo: modello per tempi (gol del 1° tempo e del 2° tempo), lo stesso della sezione Tempi;
//   se mancano i risultati all'intervallo, 45% dei gol attesi nel 1° tempo e 55% nel 2° (come "Gol nel 1° tempo");
// - mercati che uniscono i due tempi (tempo con più gol, gol in entrambi i tempi): i due tempi del modello per tempi;
// - mercati che uniscono finale e 1° tempo (Parziale/Finale, combo tra tempi e finale): una tabella unica
//   "1° tempo × 2° tempo" aggiustata in modo che dia esattamente le probabilità del finale e del 1° tempo dei due modelli.
import type { Match } from "../data/types";
import { matrix, type Forecast } from "./poisson";

/** Gol di una partita: finale, 1° tempo e 2° tempo (casa h, ospite a). */
export interface Score { h: number; a: number; h1: number; a1: number; h2: number; a2: number }
/** Cosa serve per decidere la giocata: il finale, un tempo, i due tempi, oppure finale e 1° tempo insieme. */
export type Per = "ft" | "h1" | "h2" | "hh" | "mix";
export type Section = "principali" | "gol" | "risultato" | "tempi";
export interface Sel {
  id: string;
  /** scritta sul tasto (dentro il suo gruppo) */
  short: string;
  /** nome completo della giocata, come in schedina */
  label: string;
  group: string;
  section: Section;
  per: Per;
  hit: (s: Score) => boolean;
}

export const SECTIONS: { id: Section; label: string }[] = [
  { id: "principali", label: "Principali" }, { id: "gol", label: "Gol" }, { id: "risultato", label: "Risultato" }, { id: "tempi", label: "Tempi" },
];

const SELS: Sel[] = [];
const add = (section: Section, group: string, per: Per, id: string, short: string, label: string, hit: (s: Score) => boolean) =>
  SELS.push({ id, short, label, group, section, per, hit });
const half = (x: number) => `${Math.floor(x)},5`;
const outcome3 = (h: number, a: number) => (h > a ? "1" : h === a ? "X" : "2");

// ---- Principali ----
for (const [id, f] of [["1", (s: Score) => s.h > s.a], ["X", (s: Score) => s.h === s.a], ["2", (s: Score) => s.h < s.a]] as const)
  add("principali", "Esito finale 1X2", "ft", id, id, id, f);
for (const [id, f] of [["1X", (s: Score) => s.h >= s.a], ["X2", (s: Score) => s.h <= s.a], ["12", (s: Score) => s.h !== s.a]] as const)
  add("principali", "Doppia chance", "ft", id, id, id, f);
for (const line of [0.5, 1.5, 2.5, 3.5, 4.5, 5.5]) {
  const k = String(line * 10).padStart(2, "0"), t = Math.floor(line);
  add("principali", "Under/Over", "ft", `u${k}`, `Under ${half(line)}`, `Under ${half(line)}`, (s) => s.h + s.a <= t);
  add("principali", "Under/Over", "ft", `o${k}`, `Over ${half(line)}`, `Over ${half(line)}`, (s) => s.h + s.a > t);
}
add("principali", "Goal/No Goal", "ft", "gg", "Goal", "Goal (GG)", (s) => s.h > 0 && s.a > 0);
add("principali", "Goal/No Goal", "ft", "ng", "No Goal", "No Goal (NG)", (s) => s.h === 0 || s.a === 0);

// ---- Gol ----
for (const [lo, hi] of [[1, 2], [1, 3], [1, 4], [1, 5], [2, 3], [2, 4], [2, 5], [2, 6], [3, 4], [3, 5], [3, 6], [4, 6]])
  add("gol", "Multigol", "ft", `mg:${lo}-${hi}`, `${lo}-${hi}`, `Multigol ${lo}-${hi}`, (s) => s.h + s.a >= lo && s.h + s.a <= hi);
for (let n = 0; n <= 5; n++) add("gol", "Somma gol", "ft", `sg:${n}`, String(n), `Somma gol ${n}`, (s) => s.h + s.a === n);
add("gol", "Somma gol", "ft", "sg:6+", "6 o più", "Somma gol 6 o più", (s) => s.h + s.a >= 6);
add("gol", "Pari/Dispari", "ft", "pari", "Pari", "Gol totali pari", (s) => (s.h + s.a) % 2 === 0);
add("gol", "Pari/Dispari", "ft", "dispari", "Dispari", "Gol totali dispari", (s) => (s.h + s.a) % 2 === 1);
for (const [side, name, g] of [["h", "Casa", (s: Score) => s.h], ["a", "Ospite", (s: Score) => s.a]] as const) {
  for (const line of [0.5, 1.5, 2.5]) {
    const k = String(line * 10).padStart(2, "0"), t = Math.floor(line);
    add("gol", `Gol squadra ${name.toLowerCase()}`, "ft", `${side}:u${k}`, `Under ${half(line)}`, `${name} Under ${half(line)}`, (s) => g(s) <= t);
    add("gol", `Gol squadra ${name.toLowerCase()}`, "ft", `${side}:o${k}`, `Over ${half(line)}`, `${name} Over ${half(line)}`, (s) => g(s) > t);
  }
  for (const [lo, hi] of [[1, 2], [1, 3], [2, 3]])
    add("gol", `Multigol ${name.toLowerCase()}`, "ft", `mg${side}:${lo}-${hi}`, `${lo}-${hi}`, `Multigol ${name.toLowerCase()} ${lo}-${hi}`, (s) => g(s) >= lo && g(s) <= hi);
}

// ---- Risultato ----
for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++)
  add("risultato", "Risultato esatto", "ft", `re:${i}-${j}`, `${i}-${j}`, `Risultato esatto ${i}-${j}`, (s) => s.h === i && s.a === j);
add("risultato", "Risultato esatto", "ft", "re:altro", "Altro", "Risultato esatto: altro", (s) => s.h > 4 || s.a > 4);
add("risultato", "Vince a zero", "ft", "w0:1", "Casa", "Casa vince a zero", (s) => s.h > s.a && s.a === 0);
add("risultato", "Vince a zero", "ft", "w0:2", "Ospite", "Ospite vince a zero", (s) => s.a > s.h && s.h === 0);
for (const [hc, txt] of [[-1, "−1"], [1, "+1"]] as const)
  for (const o of ["1", "X", "2"] as const)
    add("risultato", `Handicap casa ${txt}`, "ft", `eh:${hc > 0 ? "+" : "-"}1:${o}`, o, `Handicap casa ${txt}: ${o}`, (s) => outcome3(s.h + hc, s.a) === o);

// ---- Tempi ----
for (const [t, per, g] of [[1, "h1", (s: Score) => [s.h1, s.a1]], [2, "h2", (s: Score) => [s.h2, s.a2]]] as const) {
  const T = `${t}° tempo`;
  for (const o of ["1", "X", "2"] as const) add("tempi", `${T}: esito`, per, `t${t}:${o}`, o, `${T}: ${o}`, (s) => outcome3(g(s)[0], g(s)[1]) === o);
  if (t === 1) for (const o of ["1X", "X2", "12"] as const)
    add("tempi", `${T}: esito`, per, `t1:${o}`, o, `${T}: ${o}`, (s) => o.includes(outcome3(g(s)[0], g(s)[1])));
  for (const line of [0.5, 1.5, 2.5]) {
    const k = String(line * 10).padStart(2, "0"), tt = Math.floor(line);
    // gli identificativi storici ht05, ht15 e h2goal restano quelli delle versioni precedenti
    const over = t === 1 && line === 0.5 ? "ht05" : t === 1 && line === 1.5 ? "ht15" : t === 2 && line === 0.5 ? "h2goal" : `t${t}:o${k}`;
    add("tempi", `${T}: Under/Over`, per, `t${t}:u${k}`, `Under ${half(line)}`, `Under ${half(line)} ${T}`, (s) => g(s)[0] + g(s)[1] <= tt);
    add("tempi", `${T}: Under/Over`, per, over, `Over ${half(line)}`, `Over ${half(line)} ${T}`, (s) => g(s)[0] + g(s)[1] > tt);
  }
  add("tempi", `${T}: Goal/No Goal`, per, `t${t}:gg`, "Goal", `Goal ${T}`, (s) => g(s)[0] > 0 && g(s)[1] > 0);
  add("tempi", `${T}: Goal/No Goal`, per, `t${t}:ng`, "No Goal", `No Goal ${T}`, (s) => g(s)[0] === 0 || g(s)[1] === 0);
  if (t === 1) {
    for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1], [2, 0], [0, 2], [2, 1], [1, 2], [2, 2]])
      add("tempi", `${T}: risultato esatto`, per, `t1:re:${i}-${j}`, `${i}-${j}`, `${T}: risultato esatto ${i}-${j}`, (s) => s.h1 === i && s.a1 === j);
    add("tempi", `${T}: risultato esatto`, per, "t1:re:altro", "Altro", `${T}: risultato esatto altro`, (s) => s.h1 > 2 || s.a1 > 2);
  }
}
for (const a of ["1", "X", "2"] as const) for (const b of ["1", "X", "2"] as const)
  add("tempi", "Parziale/Finale", "mix", `pf:${a}/${b}`, `${a}/${b}`, `Parziale/Finale ${a}/${b}`, (s) => outcome3(s.h1, s.a1) === a && outcome3(s.h, s.a) === b);
add("tempi", "Tempo con più gol", "hh", "tpg:1", "1° tempo", "Tempo con più gol: 1°", (s) => s.h1 + s.a1 > s.h2 + s.a2);
add("tempi", "Tempo con più gol", "hh", "tpg:X", "Uguali", "Tempo con più gol: uguali", (s) => s.h1 + s.a1 === s.h2 + s.a2);
add("tempi", "Tempo con più gol", "hh", "tpg:2", "2° tempo", "Tempo con più gol: 2°", (s) => s.h1 + s.a1 < s.h2 + s.a2);
add("tempi", "Gol in entrambi i tempi", "hh", "et:si", "Sì", "Gol in entrambi i tempi", (s) => s.h1 + s.a1 > 0 && s.h2 + s.a2 > 0);
add("tempi", "Gol in entrambi i tempi", "hh", "et:no", "No", "Non in entrambi i tempi", (s) => s.h1 + s.a1 === 0 || s.h2 + s.a2 === 0);

export const MARKETS: readonly Sel[] = SELS;
const BY_ID = new Map(SELS.map((s) => [s.id, s]));
export const market = (id: string): Sel | null => BY_ID.get(id) ?? null;
export const isMarket = (id: unknown): id is string => typeof id === "string" && BY_ID.has(id);
/** Nome della giocata in schedina; più giocate sulla stessa partita (combo) unite da "+". */
export const pickLabel = (ids: string[]) => ids.map((id) => market(id)?.label ?? id).join(" + ");
/** I gruppi di una sezione, in ordine, con le loro giocate. */
export function groupsOf(section: Section): { group: string; sels: Sel[] }[] {
  const out: { group: string; sels: Sel[] }[] = [];
  for (const s of SELS) {
    if (s.section !== section) continue;
    const last = out[out.length - 1];
    if (last && last.group === s.group) last.sels.push(s); else out.push({ group: s.group, sels: [s] });
  }
  return out;
}

// ---------- Il modello di una partita ----------

/** Gol attesi: finale (lh, la) e per tempo [casa, ospite]. */
export interface MatchModel { lh: number; la: number; h1: [number, number]; h2: [number, number]; halvesFromData: boolean }
export function modelOf(fc: Pick<Forecast, "lh" | "la" | "halves">): MatchModel {
  const h = fc.halves;
  return {
    lh: fc.lh, la: fc.la,
    h1: h ? [h.h1.lh, h.h1.la] : [fc.lh * 0.45, fc.la * 0.45],
    h2: h ? [h.h2.lh, h.h2.la] : [fc.lh * 0.55, fc.la * 0.55],
    halvesFromData: !!h,
  };
}

const K = 12; // gol per squadra in un tempo (oltre, probabilità trascurabile)
const fact: number[] = [1];
for (let i = 1; i <= 2 * K; i++) fact.push(fact[i - 1] * i);
const pois = (k: number, l: number) => (Math.exp(-l) * l ** k) / fact[k];
interface Cell { s: Score; p: number }
const NaNs = { h: NaN, a: NaN, h1: NaN, a1: NaN, h2: NaN, a2: NaN };

function ftCells(m: MatchModel): Cell[] {
  const out: Cell[] = [];
  matrix(m.lh, m.la).forEach((row, i) => row.forEach((p, j) => out.push({ s: { ...NaNs, h: i, a: j }, p })));
  return out;
}
function halfCells(l: [number, number], t: 1 | 2): Cell[] {
  const out: Cell[] = [];
  for (let i = 0; i <= K; i++) for (let j = 0; j <= K; j++)
    out.push({ s: t === 1 ? { ...NaNs, h1: i, a1: j } : { ...NaNs, h2: i, a2: j }, p: pois(i, l[0]) * pois(j, l[1]) });
  return out;
}
/** I due tempi indipendenti (modello per tempi): da qui anche il finale come somma. */
function hhCells(m: MatchModel, n = 10): Cell[] {
  const a = [0, 1].map((t) => [0, 1].map((side) => Array.from({ length: n + 1 }, (_, k) => pois(k, (t ? m.h2 : m.h1)[side]))));
  const out: Cell[] = [];
  for (let h1 = 0; h1 <= n; h1++) for (let a1 = 0; a1 <= n; a1++) for (let h2 = 0; h2 <= n; h2++) for (let a2 = 0; a2 <= n; a2++)
    out.push({ s: { h: h1 + h2, a: a1 + a2, h1, a1, h2, a2 }, p: a[0][0][h1] * a[0][1][a1] * a[1][0][h2] * a[1][1][a2] });
  return out;
}

const JK = 7; // per la tabella unica bastano 7 gol per squadra in un tempo
const mixCache = new Map<string, Cell[]>();
/**
 * Tabella unica 1° tempo × 2° tempo, aggiustata (adattamento proporzionale iterativo) finché il finale coincide con la
 * tabella del modello tarato e il 1° tempo con il modello per tempi. Così Parziale/Finale e le combo tra tempo e finale
 * restano coerenti con le probabilità di 1X2, Over, 1° tempo… mostrate altrove.
 */
export function mixCells(m: MatchModel): Cell[] {
  const key = [m.lh, m.la, ...m.h1, ...m.h2].map((x) => x.toFixed(6)).join("|");
  const hit = mixCache.get(key);
  if (hit) return hit;
  const ft = matrix(m.lh, m.la);
  const cells = hhCells(m, JK).filter((c) => c.s.h < ft.length && c.s.a < ft.length);
  let tot = cells.reduce((s, c) => s + c.p, 0);
  cells.forEach((c) => { c.p /= tot; });
  const ht: number[][] = [];
  tot = 0;
  for (let i = 0; i <= JK; i++) { ht.push([]); for (let j = 0; j <= JK; j++) { const p = pois(i, m.h1[0]) * pois(j, m.h1[1]); ht[i].push(p); tot += p; } }
  ht.forEach((r) => r.forEach((_, j) => { r[j] /= tot; }));
  const N = ft.length;
  for (let it = 0; it < 200; it++) {
    const f = Array.from({ length: N }, () => new Array(N).fill(0));
    cells.forEach((c) => { f[c.s.h][c.s.a] += c.p; });
    cells.forEach((c) => { const q = f[c.s.h][c.s.a]; c.p = q > 0 ? (c.p * ft[c.s.h][c.s.a]) / q : 0; });
    const g = Array.from({ length: JK + 1 }, () => new Array(JK + 1).fill(0));
    cells.forEach((c) => { g[c.s.h1][c.s.a1] += c.p; });
    cells.forEach((c) => { const q = g[c.s.h1][c.s.a1]; c.p = q > 0 ? (c.p * ht[c.s.h1][c.s.a1]) / q : 0; });
    // controllo sul finale (il 1° tempo è esatto dopo l'ultimo passo)
    const f2 = Array.from({ length: N }, () => new Array(N).fill(0));
    cells.forEach((c) => { f2[c.s.h][c.s.a] += c.p; });
    let err = 0;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) err = Math.max(err, Math.abs(f2[i][j] - ft[i][j]));
    if (err < 1e-10) break;
  }
  if (mixCache.size > 60) mixCache.clear();
  mixCache.set(key, cells);
  return cells;
}

/** Quale tabella serve per decidere insieme queste giocate. */
export function perOf(ids: string[]): Per | null {
  const pers = new Set<Per>();
  for (const id of ids) { const s = market(id); if (!s) return null; pers.add(s.per); }
  if (!pers.size) return null;
  if (pers.size === 1) return [...pers][0];
  if (!pers.has("ft") && !pers.has("mix")) return "hh";
  return "mix";
}
const cellCache = new Map<string, Cell[]>();
function cellsFor(per: Per, m: MatchModel): Cell[] {
  if (per === "mix") return mixCells(m);
  const key = per + [m.lh, m.la, ...m.h1, ...m.h2].map((x) => x.toFixed(6)).join("|");
  let c = cellCache.get(key);
  if (!c) {
    c = per === "ft" ? ftCells(m) : per === "h1" ? halfCells(m.h1, 1) : per === "h2" ? halfCells(m.h2, 2) : hhCells(m);
    if (cellCache.size > 200) cellCache.clear();
    cellCache.set(key, c);
  }
  return c;
}
const sum = (cells: Cell[], f: (s: Score) => boolean) => cells.reduce((acc, c) => (f(c.s) ? acc + c.p : acc), 0);

/**
 * Probabilità del modello che escano tutte queste giocate della stessa partita (una sola = la giocata semplice).
 * Per le combo che uniscono il 2° tempo al finale la tabella unica è un'ottima approssimazione: per prudenza il
 * risultato non supera mai la probabilità della giocata meno probabile.
 */
export function prob(ids: string[], m: MatchModel): number | null {
  const per = perOf(ids);
  if (!per) return null;
  const sels = ids.map((id) => market(id)!);
  const p = sum(cellsFor(per, m), (s) => sels.every((x) => x.hit(s)));
  if (ids.length === 1) return Math.min(1, Math.max(0, p));
  const singles = ids.map((id) => prob([id], m)!);
  return Math.max(0, Math.min(p, ...singles));
}

/** Tutti i risultati possibili (da 0 a 7 gol per squadra in ogni tempo): servono a capire, senza probabilità, quali giocate possono uscire insieme. */
let SPACE: Score[] | null = null;
function space(): Score[] {
  if (SPACE) return SPACE;
  const out: Score[] = [];
  for (let h1 = 0; h1 <= 7; h1++) for (let a1 = 0; a1 <= 7; a1++) for (let h2 = 0; h2 <= 7; h2++) for (let a2 = 0; a2 <= 7; a2++)
    out.push({ h: h1 + h2, a: a1 + a2, h1, a1, h2, a2 });
  return (SPACE = out);
}
/** Le giocate possono uscire tutte insieme in almeno un risultato? (es. "1" e "X" no; "1" e "Over 2,5" sì) */
export function compatible(ids: string[]): boolean {
  const sels = ids.map(market);
  if (sels.some((x) => !x)) return false;
  return space().some((s) => sels.every((x) => x!.hit(s)));
}
/** Quando escono tutte le giocate di `given`, esce sempre anche `id`? (es. "1" → "1X"; "Over 2,5" → "Over 1,5") */
export function implies(given: string[], id: string): boolean {
  const g = given.map(market), e = market(id);
  if (!e || !g.length || g.some((x) => !x)) return false;
  return space().every((s) => !g.every((x) => x!.hit(s)) || e.hit(s));
}

/** Esito a partita giocata: true uscita, false no, null se non si sa (non giocata o manca il risultato del 1° tempo). */
export function settle(ids: string[], m: Pick<Match, "fh" | "fa" | "hh" | "ha">): boolean | null {
  if (m.fh === null || m.fa === null || !ids.length) return null;
  const sels = ids.map(market);
  if (sels.some((s) => !s)) return null;
  const needHT = sels.some((s) => s!.per !== "ft");
  const okHT = m.hh !== null && m.ha !== null && m.hh <= m.fh && m.ha <= m.fa;
  if (needHT && !okHT) return null;
  const s: Score = okHT
    ? { h: m.fh, a: m.fa, h1: m.hh!, a1: m.ha!, h2: m.fh - m.hh!, a2: m.fa - m.ha! }
    : { ...NaNs, h: m.fh, a: m.fa };
  return sels.every((x) => x!.hit(s));
}

/** Probabilità del modello di ogni giocata della partita (per la pagina con tutti i mercati). */
export function allProbs(m: MatchModel): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of SELS) out.set(s.id, sum(cellsFor(s.per, m), s.hit));
  return out;
}

// Come reagisce una squadra: cosa succede quando segna per prima, quando va sotto, quando è avanti o sotto all'intervallo.
import { played, type Match } from "../data/types";
import { goalTimes } from "./minutes";

/** Esiti in una situazione: partite, vinte, pareggiate, perse. */
export interface Wdl { n: number; w: number; d: number; l: number }
export interface Reaction {
  /** partite in cui si sa chi ha segnato per primo (la fonte indica la squadra di ogni gol), 0-0 compresi */
  n: number;
  first: Wdl;                 // segna per prima
  conceded: Wdl;              // subisce il primo gol
  goalless: number;
  /** dopo essere andata sotto: volte in cui ha pareggiato i conti almeno una volta */
  level: number;
  /** minuti mediani tra il primo gol subito e il pareggio (solo quando ha pareggiato) */
  levelMin: number[];
}
export interface HalfReaction { lead: Wdl; level: Wdl; behind: Wdl }

const wdl = (): Wdl => ({ n: 0, w: 0, d: 0, l: 0 });
const add = (x: Wdl, f: number, a: number) => { x.n++; if (f > a) x.w++; else if (f === a) x.d++; else x.l++; };

/** true se la fonte ha indicato la squadra di tutti i gol (non ricavata dal risultato: falserebbe il conto). */
const sided = (m: Match) => !!m.gm && m.gm.split(",").every((t) => /[ha]$/.test(t.trim()));

function one(r: Reaction, m: Match, home: boolean) {
  const g = goalTimes(m)!;
  const f = home ? m.fh! : m.fa!, a = home ? m.fa! : m.fh!;
  r.n++;
  if (!g.length) { r.goalless++; return; }
  const mine = home ? "h" : "a";
  if (g[0].side === mine) { add(r.first, f, a); return; }
  add(r.conceded, f, a);
  const eq = g.find((x, i) => i > 0 && x.score![0] === x.score![1]);
  if (eq) { r.level++; r.levelMin.push(Math.max(0, eq.min - g[0].min)); }
}

/**
 * Un campionato conta solo se la fonte indica le squadre: gli 0-0 da soli non bastano,
 * altrimenti una squadra sembrerebbe avere solo partite senza gol.
 */
const usable = (m: Match, ok: Set<string>) =>
  played(m) && ok.has(`${m.lg}|${m.s}`) && (m.fh! + m.fa! === 0 ? m.gm === "" : sided(m)) && goalTimes(m) !== null;

/** Campionati/stagioni in cui la fonte indica la squadra di ogni gol. */
export function sidedLeagues(matches: Match[]): Set<string> {
  const out = new Set<string>();
  for (const m of matches) if (m.gm && sided(m)) out.add(`${m.lg}|${m.s}`);
  return out;
}

const empty = (): Reaction => ({ n: 0, first: wdl(), conceded: wdl(), goalless: 0, level: 0, levelMin: [] });

export function teamReaction(list: Match[], team: number, ok: Set<string>): Reaction {
  const r = empty();
  for (const m of list) if ((m.h === team || m.a === team) && usable(m, ok)) one(r, m, m.h === team);
  return r;
}
/** Media del campionato: ogni partita vista dalla parte di entrambe le squadre. */
export function leagueReaction(list: Match[], ok: Set<string>): Reaction {
  const r = empty();
  for (const m of list) if (usable(m, ok)) { one(r, m, true); one(r, m, false); }
  return r;
}

const htOk = (m: Match) => played(m) && m.hh !== null && m.ha !== null && m.hh <= m.fh! && m.ha <= m.fa!;
function half(r: HalfReaction, m: Match, home: boolean) {
  const x = home ? m.hh! - m.ha! : m.ha! - m.hh!;
  add(x > 0 ? r.lead : x === 0 ? r.level : r.behind, home ? m.fh! : m.fa!, home ? m.fa! : m.fh!);
}
/** Dall'intervallo al finale: disponibile per tutti i campionati con il risultato del 1° tempo. */
export function teamHalfReaction(list: Match[], team: number): HalfReaction {
  const r = { lead: wdl(), level: wdl(), behind: wdl() };
  for (const m of list) if ((m.h === team || m.a === team) && htOk(m)) half(r, m, m.h === team);
  return r;
}
export function leagueHalfReaction(list: Match[]): HalfReaction {
  const r = { lead: wdl(), level: wdl(), behind: wdl() };
  for (const m of list) if (htOk(m)) { half(r, m, true); half(r, m, false); }
  return r;
}

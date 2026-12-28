// Segnali di entrata e uscita (1.24): solo conti sulla stima del modello e sulle quote scritte da chi gioca.
import type { LiveProb } from "./live";
import type { Trade } from "../data/personal";
import type { ExitPlan } from "../data/plan";
import { eventMinute, type LiveRow } from "../data/live";

/** Probabilità del modello per un mercato del registro (null se il conto minuto per minuto non lo copre, es. i tempi). */
export function marketProb(key: string | undefined, p: LiveProb): number | null {
  if (!key) return null;
  switch (key) {
    case "1": return p.home; case "X": return p.draw; case "2": return p.away;
    case "gg": return p.btts; case "ng": return 1 - p.btts;
  }
  const ou = /^([ou])(\d)5$/.exec(key);
  if (ou) { const v = p.over[Number(ou[2])]; return v === undefined ? null : ou[1] === "o" ? v : 1 - v; }
  return null;
}

/**
 * Resa attesa per 1 € secondo il modello, con la commissione sulle vincite.
 * Back a quota q: vince (q − 1)·(1 − c) con probabilità p, perde 1 altrimenti.
 * Lay a quota q (1 € di bancata): vince 1·(1 − c) se l'esito non esce, perde (q − 1) se esce.
 */
export function expected(side: "back" | "lay", q: number, p: number, commPct = 5): number {
  const c = commPct / 100;
  return side === "back" ? p * (q - 1) * (1 - c) - (1 - p) : (1 - p) * (1 - c) - p * (q - 1);
}

/** Quota da cui il back (o sotto cui il lay) ha resa attesa zero, commissione compresa. */
export function breakEven(side: "back" | "lay", p: number, commPct = 5): number | null {
  if (!(p > 0 && p < 1)) return null;
  const c = commPct / 100;
  return side === "back" ? 1 + (1 - p) / (p * (1 - c)) : 1 + ((1 - p) * (1 - c)) / p;
}

/**
 * Margine del giudizio: 3 punti percentuali, l'errore tipico della stima in diretta sui gol (vedi ARCHITETTURA, 1.22).
 * Dentro il margine la quota è "al limite": la differenza dalla stima può essere solo un errore del modello.
 */
export const EDGE = 0.03;
export type Verdict = "value" | "thin" | "no";
export interface ValueLine {
  /** quota con resa attesa zero (commissione compresa) */
  even: number | null;
  /** da qui la quota è di valore anche se la stima sbagliasse di EDGE (back: da qui in su; lay: da qui in giù); null = mai */
  value: number | null;
  /** oltre questa la quota non è di valore nemmeno se la stima sbagliasse di EDGE a favore (back: da qui in giù; lay: da qui in su); null = mai */
  none: number | null;
}

/** Le quote dove cambia il giudizio, per un back o un lay con probabilità p. */
export function valueLine(side: "back" | "lay", p: number, commPct = 5): ValueLine {
  const be = (x: number) => breakEven(side, x, commPct);
  return side === "back"
    ? { even: be(p), value: be(p - EDGE), none: be(p + EDGE) }
    : { even: be(p), value: be(p + EDGE), none: be(p - EDGE) };
}

/** Di valore, al limite o no, alla quota q. */
export function verdict(side: "back" | "lay", q: number, p: number, commPct = 5): Verdict {
  const v = valueLine(side, p, commPct);
  if (side === "back") {
    if (v.value !== null && q >= v.value) return "value";
    return v.none !== null && q <= v.none ? "no" : "thin";
  }
  if (v.value !== null && q <= v.value) return "value";
  return v.none !== null && q >= v.none ? "no" : "thin";
}

/** Quanto puntare dalla parte opposta, alla quota di adesso, per avere lo stesso risultato su tutti gli esiti. */
export function closeStake(t: Pick<Trade, "q" | "s">, now: number): number | null {
  const q = Number(t.q), s = Number(t.s);
  return q > 1 && s > 0 && now > 1 ? (s * q) / now : null;
}

export type Alarm = { k: "target" | "stop" | "minute" | "event" | "red"; text: string };

/** Minuto (0–90 e oltre) in cui il trade è stato inserito, rispetto al calcio d'inizio; 0 se inserito prima. */
export function entryMinute(insertedMin: number, ko: number | null): number | null {
  if (ko === null) return null;
  const e = Math.round(insertedMin - ko);
  // l'orologio della partita si ferma all'intervallo (circa 15 minuti, più 2 di recupero)
  return e <= 0 ? 0 : e <= 47 ? e : e <= 62 ? 45 : Math.min(120, e - 15);
}

/**
 * Cosa dice il piano di uscita adesso: obiettivo o stop raggiunti alla quota scritta,
 * minuto massimo passato, gol o espulsioni arrivati dopo l'ingresso.
 */
export function planAlarms(t: Pick<Trade, "side" | "q"> & { plan?: ExitPlan }, now: number | null, minute: number, live: Pick<LiveRow, "ev">, enteredAt: number | null, names: { h: string; a: string }): Alarm[] {
  const out: Alarm[] = [], p = t.plan ?? {}, lay = t.side === "lay";
  const fmt = (v: number) => v.toFixed(2).replace(".", ",");
  if (now && now > 1) {
    if (p.t && p.t > 1 && (lay ? now >= p.t : now <= p.t)) out.push({ k: "target", text: `Obiettivo raggiunto: la quota è ${fmt(now)}, il tuo obiettivo era ${fmt(p.t)}.` });
    if (p.s && p.s > 1 && (lay ? now <= p.s : now >= p.s)) out.push({ k: "stop", text: `Stop raggiunto: la quota è ${fmt(now)}, il tuo stop era ${fmt(p.s)}.` });
  }
  if (p.m !== undefined && p.m !== null && minute >= p.m) out.push({ k: "minute", text: p.m === 0 ? "Il piano diceva di uscire prima del via." : `Minuto massimo raggiunto: il piano diceva fuori entro il ${p.m}'.` });
  if (enteredAt !== null) {
    for (const e of live.ev) {
      const em = eventMinute(e);
      if (em === null || em < enteredAt) continue;
      const who = e.side === "h" ? names.h : e.side === "a" ? names.a : "";
      out.push(e.k === "g"
        ? { k: "event", text: `Gol ${who ? `di ${who} ` : ""}al ${e.min} dopo il tuo ingresso: il motivo per cui sei entrato vale ancora?` }
        : { k: "red", text: `Espulsione ${who ? `per ${who} ` : ""}al ${e.min} dopo il tuo ingresso: la partita è cambiata.` });
    }
  }
  return out;
}

// Control room: il registro letto giorno per giorno, con gli indicatori di disciplina
// (limite giornaliero, trade dopo una perdita, puntate alzate, serie negative). Solo trade reali.
import { tradePL } from "./personal";
import { hasPlan, planClosed } from "./plan";
import { risk, type Trade, type TradeSettings } from "./trades";

/** Importi ai centesimi: le somme con la virgola lasciano resti minuscoli che spostano i confronti con i limiti. */
const cents = (v: number) => Math.round(v * 100) / 100 + 0;

export interface Tally { n: number; closed: number; won: number; pl: number; risk: number }
const tally = (list: Trade[]): Tally => {
  const c = list.filter((t) => tradePL(t) !== null);
  return { n: list.length, closed: c.length, won: c.filter((t) => tradePL(t)! > 0).length, pl: c.reduce((s, t) => s + tradePL(t)!, 0), risk: c.reduce((s, t) => s + risk(t), 0) };
};

export interface DayRow extends Tally {
  d: string; lost: number; cum: number;
  /** perdita del giorno oltre il limite giornaliero */
  overLimit: boolean;
  /** trade aperti subito dopo una perdita, nello stesso giorno (e di questi con più rischio del precedente) */
  afterLoss: number; afterLossUp: number;
}

/** Ordine dei trade nella giornata: calcio d'inizio della partita collegata, altrimenti il momento in cui è stato inserito. */
export type TimeOf = (t: Trade) => number;
export const insertedAt: TimeOf = (t) => Math.floor(t.id / 60000);

/** Segnali di ogni trade: aperto dopo una perdita nello stesso giorno; con più rischio del trade precedente. */
export function chaseFlags(list: Trade[], timeOf: TimeOf = insertedAt): Map<number, { afterLoss: boolean; up: boolean }> {
  const out = new Map<number, { afterLoss: boolean; up: boolean }>();
  const byDay = new Map<string, Trade[]>();
  for (const t of list) (byDay.get(t.d) ?? byDay.set(t.d, []).get(t.d)!).push(t);
  for (const day of byDay.values()) {
    day.sort((a, b) => timeOf(a) - timeOf(b) || a.id - b.id);
    day.forEach((t, i) => {
      const prev = day[i - 1], pp = prev ? tradePL(prev) : null;
      // stesso orario = partite contemporanee: l'esito del primo non era ancora noto
      const afterLoss = pp !== null && pp < 0 && timeOf(t) > timeOf(prev);
      out.set(t.id, { afterLoss, up: afterLoss && risk(t) > risk(prev) * 1.2 });
    });
  }
  return out;
}

export function dailyRows(list: Trade[], set: TradeSettings, timeOf: TimeOf = insertedAt): DayRow[] {
  const flags = chaseFlags(list, timeOf), limit = cents((set.cap * set.dl) / 100);
  const byDay = new Map<string, Trade[]>();
  for (const t of list) (byDay.get(t.d) ?? byDay.set(t.d, []).get(t.d)!).push(t);
  let cum = 0;
  return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([d, l]) => {
    const x = tally(l);
    cum += x.pl;
    const lost = l.filter((t) => (tradePL(t) ?? 0) < 0).length;
    return {
      d, ...x, lost, cum, overLimit: limit > 0 && cents(x.pl) <= -limit,
      afterLoss: l.filter((t) => flags.get(t.id)?.afterLoss).length, afterLossUp: l.filter((t) => flags.get(t.id)?.up).length,
    };
  });
}

export interface Discipline {
  afterLoss: Tally; afterLossUp: Tally; others: Tally;
  overLimitDays: number; overLimitPL: number;
  /** giorni con tanti trade (almeno `busyFrom`) e il loro risultato */
  busyFrom: number; busyDays: number; busyPL: number; calmPL: number;
  /** piano di uscita: seguito, non seguito, trade senza piano (rimborsi esclusi) */
  planKept: Tally; planBroken: Tally; noPlan: Tally;
  streakNow: { kind: "won" | "lost" | null; n: number }; maxLoseStreak: number; maxWinStreak: number;
}

export function discipline(list: Trade[], set: TradeSettings, timeOf: TimeOf = insertedAt): Discipline {
  const flags = chaseFlags(list, timeOf);
  const closed = list.filter((t) => tradePL(t) !== null);
  const days = dailyRows(list, set, timeOf);
  const avg = days.length ? days.reduce((s, d) => s + d.n, 0) / days.length : 0;
  const busyFrom = Math.max(4, Math.ceil(avg * 1.5));
  const busy = days.filter((d) => d.n >= busyFrom);
  // serie: trade chiusi in ordine (vinto = P/L > 0, perso = P/L < 0; i pari non interrompono)
  const seq = [...closed].sort((a, b) => a.d.localeCompare(b.d) || timeOf(a) - timeOf(b) || a.id - b.id).map((t) => Math.sign(tradePL(t)!)).filter((s) => s !== 0);
  let run = 0, kind = 0, maxL = 0, maxW = 0;
  for (const s of seq) {
    run = s === kind ? run + 1 : 1; kind = s;
    if (s < 0) maxL = Math.max(maxL, run); else maxW = Math.max(maxW, run);
  }
  return {
    afterLoss: tally(closed.filter((t) => flags.get(t.id)?.afterLoss)),
    afterLossUp: tally(closed.filter((t) => flags.get(t.id)?.up)),
    others: tally(closed.filter((t) => !flags.get(t.id)?.afterLoss)),
    overLimitDays: days.filter((d) => d.overLimit).length, overLimitPL: days.filter((d) => d.overLimit).reduce((s, d) => s + d.pl, 0),
    busyFrom, busyDays: busy.length, busyPL: busy.reduce((s, d) => s + d.pl, 0),
    calmPL: days.filter((d) => d.n < busyFrom).reduce((s, d) => s + d.pl, 0),
    planKept: tally(closed.filter((t) => planClosed(t) && t.kept === 1)), planBroken: tally(closed.filter((t) => planClosed(t) && t.kept === 0)),
    noPlan: tally(closed.filter((t) => !hasPlan(t) && t.res !== "void")),
    streakNow: { kind: kind > 0 ? "won" : kind < 0 ? "lost" : null, n: kind ? run : 0 }, maxLoseStreak: maxL, maxWinStreak: maxW,
  };
}

export type Light = "ok" | "warn" | "stop";
export interface Today { pl: number; n: number; open: number; limit: number; left: number; light: Light; lastLoss: boolean; afterLossToday: number }

/** Situazione di oggi rispetto al limite di perdita giornaliero. */
export function todayStatus(list: Trade[], set: TradeSettings, today: string, timeOf: TimeOf = insertedAt): Today {
  const l = list.filter((t) => t.d === today).sort((a, b) => timeOf(a) - timeOf(b) || a.id - b.id);
  const pl = cents(l.reduce((s, t) => s + (tradePL(t) ?? 0), 0)), limit = cents((set.cap * set.dl) / 100);
  const closed = l.filter((t) => tradePL(t) !== null), last = closed[closed.length - 1];
  const loss = Math.max(0, -pl);
  const flags = chaseFlags(l, timeOf);
  return {
    pl, n: l.length, open: l.length - closed.length, limit, left: Math.max(0, cents(limit - loss)),
    light: limit > 0 && loss >= limit ? "stop" : limit > 0 && loss >= limit * 0.7 ? "warn" : "ok",
    lastLoss: !!last && tradePL(last)! < 0, afterLossToday: l.filter((t) => flags.get(t.id)?.afterLoss).length,
  };
}

/** Freno prima di un nuovo trade (1.38): limite del giorno raggiunto, oppure oggi è appena finita male. */
export interface Brake { k: "limit" | "pause" | "loss"; text: string; /** rischio più alto di quello appena perso */ up: string | null }
export const PAUSE_MIN = 30;
export function brake(all: Trade[], set: TradeSettings, today: string, now: number, next?: Pick<Trade, "side" | "q" | "s"> & { id?: number }): Brake | null {
  const list = all.filter((t) => !t.sim && t.d === today && t.id !== next?.id);
  const closed = list.filter((t) => tradePL(t) !== null && t.res !== "void").sort((a, b) => (a.upd ?? a.id) - (b.upd ?? b.id));
  const last = closed[closed.length - 1], lost = last ? tradePL(last)! : 0, st = todayStatus(list, set, today);
  const eur = (v: number) => `${v.toFixed(2).replace(".", ",")} €`;
  const r = next ? risk(next as Trade) : 0, up = last && lost < 0 && r > risk(last) * 1.2 ? `Rischi ${eur(r)}, più dei ${eur(risk(last))} dell'ultimo trade perso.` : null;
  if (st.light === "stop") return { k: "limit", text: `Oggi sei a −${eur(-st.pl)}: hai raggiunto il limite di perdita che ti sei dato (${eur(st.limit)}).`, up };
  if (!last || lost >= 0) return null;
  const min = Math.max(0, Math.floor((now - (last.upd ?? last.id)) / 60000)); // l'ora della pagina può essere un attimo indietro
  if (min < PAUSE_MIN) return { k: "pause", text: `Hai chiuso in perdita (−${eur(-lost)}) ${min < 1 ? "adesso" : min === 1 ? "un minuto fa" : `${min} minuti fa`}. Aspetta ancora ${min === PAUSE_MIN - 1 ? "un minuto" : `${PAUSE_MIN - min} minuti`}.`, up };
  return { k: "loss", text: `L'ultimo trade chiuso oggi è in perdita (−${eur(-lost)}).`, up };
}

/** Risultato per giorno della settimana (lunedì = 0). */
export function byWeekday(list: Trade[]): Tally[] {
  const out = Array.from({ length: 7 }, () => [] as Trade[]);
  for (const t of list) if (/^\d{4}-\d{2}-\d{2}$/.test(t.d)) out[(new Date(`${t.d}T12:00:00Z`).getUTCDay() + 6) % 7].push(t);
  return out.map(tally);
}

/** Settimana (da lunedì), mese e anno in corso. */
export function periods(list: Trade[], today: string): { week: Tally; month: Tally; year: Tally } {
  const dt = new Date(`${today}T12:00:00Z`), monday = new Date(dt.getTime() - ((dt.getUTCDay() + 6) % 7) * 86400000).toISOString().slice(0, 10);
  return {
    week: tally(list.filter((t) => t.d >= monday && t.d <= today)),
    month: tally(list.filter((t) => t.d.slice(0, 7) === today.slice(0, 7))),
    year: tally(list.filter((t) => t.d.slice(0, 4) === today.slice(0, 4))),
  };
}

/** Capitale: attuale, massimo raggiunto e distanza dal massimo (dal giorno di partenza, se scelto). */
export function capital(list: Trade[], set: TradeSettings) {
  let cum = 0, peak = 0;
  // dal giorno di partenza scelto (se c'è): i trade prima restano nello storico ma non contano per il saldo
  for (const t of list.filter((x) => tradePL(x) !== null && (!set.from || x.d >= set.from)).sort((a, b) => a.d.localeCompare(b.d) || a.id - b.id)) {
    cum += tradePL(t)!;
    peak = Math.max(peak, cum);
  }
  return { now: set.cap + cum, peak: set.cap + peak, fromPeak: cum - peak };
}

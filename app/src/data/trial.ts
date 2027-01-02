// Prova del metodo (Trade → Prova): un metodo solo, regole scritte prima, numero di trade e perdita massima decisi prima.
// Il giudizio arriva solo alla fine: guardando ogni giorno, un metodo senza vantaggio sembra "in utile" 1 volta su 6 invece di 1 su 40.
import { supa, getSession, loadPersonal, tradePL, type Trade } from "./personal";
import { getStore } from "./store";
import { clv, isLiveTrade, risk, selectionWon, trialsOf } from "./trades";

type Range = [number | null, number | null];
export interface TrialRule {
  /** mercato (vuoto = qualsiasi) */ mkey?: string;
  side: "back" | "lay"; when: "pre" | "live";
  /** minuto di ingresso, solo in diretta */ mins?: Range;
  odds?: Range;
  /** con parole sue: quando entro e quando esco */ how?: string;
}
export interface Trial {
  id: number; name: string; from: string; rule: TrialRule;
  /** euro persi se il trade va male */ risk: number;
  target: number; maxLoss: number;
  /** giorno in cui è stata chiusa a mano */ end?: string;
}
export const TARGETS = [100, 300, 500] as const;
/** Sotto questi trade il margine d'errore non si può calcolare in modo serio. */
export const MIN_MARGIN = 30;

const e2 = (x: number) => x.toFixed(2).replace(".", ",");
const inside = (x: number, r?: Range) => !r || ((r[0] ?? -Infinity) <= x && x <= (r[1] ?? Infinity));
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Vincita netta per ogni euro rischiato. */
export const netWin = (side: "back" | "lay", q: number, comm: number) => (side === "lay" ? 1 / (q - 1) : q - 1) * (1 - comm / 100);
/** Stake che fa rischiare gli euro decisi (lay: la banca paga quota − 1). */
export const trialStake = (euro: number, side: "back" | "lay", q: number) => (side === "back" ? euro : q > 1 ? Math.round((euro / (q - 1)) * 100) / 100 : null);

/** P(Z ≤ x), normale standard (Abramowitz e Stegun 26.2.17, errore sotto 1e-7). */
function phi(x: number): number {
  const k = 1 / (1 + 0.2316419 * Math.abs(x));
  const tail = (Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI)) * k * (0.31938153 + k * (-0.356563782 + k * (1.781477937 + k * (-1.821255978 + k * 1.330274429))));
  return x < 0 ? tail : 1 - tail;
}
/** Quanto oscilla un trade, in rischi, per un metodo alla pari: con vincita w la varianza è w. */
const fairSd = (t: Pick<Trial, "rule">, comm: number) => {
  const [lo, hi] = t.rule.odds ?? [null, null], q = lo && hi ? (lo + hi) / 2 : hi ?? lo ?? 2;
  return Math.sqrt(netWin(t.rule.side, q > 1 ? q : 2, comm));
};
/** Conti prima di cominciare: margine d'errore alla fine e quante volte un metodo alla pari tocca la perdita massima (senza uscite anticipate). */
export function planCheck(t: Trial, comm: number): { margin: number; touch: number; risks: number } {
  const sd = fairSd(t, comm), risks = t.maxLoss / t.risk;
  return { margin: (1.96 * sd) / Math.sqrt(t.target), risks, touch: Math.min(1, 2 * phi(-risks / (sd * Math.sqrt(t.target)))) };
}

const sameMoment = (r: TrialRule, t: Trade) => isLiveTrade(t) === (r.when === "live");
/** Mercato, lato e momento della prova: il trade si propone da solo. */
export const fitsRule = ({ rule: r }: Trial, t: Trade) => (!r.mkey || r.mkey === t.mkey) && r.side === t.side && sameMoment(r, t);
/** Cosa non torna con le regole scritte (vuoto = in regola). */
export function ruleBreaks(tr: Trial, t: Trade): string[] {
  const r = tr.rule, out: string[] = [], live = r.when === "live", no = (bad: boolean, text: string) => { if (bad) out.push(text); };
  no(!!r.mkey && r.mkey !== t.mkey, "mercato diverso");
  no(r.side !== t.side, "lato diverso");
  if (!sameMoment(r, t)) out.push(live ? "non in diretta" : "in diretta");
  else if (live && r.mins) { if (t.em === undefined || t.em === null) out.push("minuto non scritto"); else no(!inside(t.em, r.mins), `minuto ${t.em}`); }
  no(!inside(Number(t.q), r.odds), `quota ${e2(Number(t.q))}`);
  no(Math.abs(risk(t) / tr.risk - 1) > 0.2001, `rischio ${e2(risk(t))} €`);
  return out;
}

export interface TrialStats {
  /** trade chiusi che contano (i rimborsi no) */ n: number; open: number; won: number; pl: number;
  /** rendimento medio per trade, sul rischio */ roi: number; margin: number | null;
  /** quota di trade vinti per andare in pari, con le vincite e le perdite medie avute */ even: number | null;
  /** punto più basso del risultato cumulato (0 o meno) */ low: number;
  /** risultato cumulato dopo ogni trade */ pts: number[]; dates: string[];
  /** oscillazione di un trade, in rischi */ sd: number;
  state: "run" | "target" | "loss" | "end"; verdict: "up" | "down" | "luck" | null;
  /** fuori regola e scritti a risultato già noto */ off: number; late: number;
  /** stessi mercato, lato, momento, minuto e quota, ma lasciati fuori */ out: { n: number; pl: number };
  /** stima all'ingresso contro esiti usciti a fine partita */ est: { n: number; exp: number; real: number; margin: number } | null;
  clv: { n: number; avg: number } | null;
  eta: string | null;
}
const DAY = 86400000;
const linked = (t: Trade, tr: Trial) => t.tr === tr.id && !t.sim;

export function trialStats(tr: Trial, list: Trade[], today = ""): TrialStats {
  const mine = list.filter((t) => linked(t, tr) && t.res !== "void").sort((a, b) => a.d.localeCompare(b.d) || a.id - b.id);
  const closed = mine.filter((t) => tradePL(t) !== null), n = closed.length;
  const r = closed.map((t) => tradePL(t)! / risk(t)), roi = n ? mean(r) : 0;
  let pl = 0, low = 0;
  const pts = closed.map((t) => { pl += tradePL(t)!; low = Math.min(low, pl); return pl; });
  const sdNow = n >= MIN_MARGIN ? Math.sqrt(r.reduce((s, x) => s + (x - roi) ** 2, 0) / (n - 1)) : null;
  const margin = sdNow === null ? null : (1.96 * sdNow) / Math.sqrt(n);
  const win = r.filter((x) => x > 0), lose = r.filter((x) => x <= 0).map((x) => -x);
  const state = low <= -tr.maxLoss ? "loss" : n >= tr.target ? "target" : tr.end ? "end" : "run";
  const known = mine.flatMap((t) => {
    const m = t.p && t.mid && t.mkey ? getStore().byId.get(t.mid) : undefined, w = m ? selectionWon(t.mkey!, m) : null;
    return w === null ? [] : [{ p: t.p!, w: w ? 1 : 0 }];
  });
  const clvs = mine.map(clv).filter((x): x is number => x !== null);
  const out = list.filter((t) => !t.sim && t.tr !== tr.id && (t.d > tr.from || (t.d === tr.from && t.id > tr.id)) && (!tr.end || t.d <= tr.end) && t.res !== "void" && ruleBreaks({ ...tr, risk: risk(t) }, t).length === 0);
  const days = today ? Math.round((Date.parse(today) - Date.parse(tr.from)) / DAY) + 1 : 0;
  return {
    n, open: mine.length - n, won: win.length, pl, roi, margin, low, pts, dates: closed.map((t) => t.d), state,
    even: win.length && lose.length ? mean(lose) / (mean(win) + mean(lose)) : null,
    sd: sdNow ?? fairSd(tr, closed[0]?.comm ?? 5),
    verdict: state !== "target" || margin === null ? null : roi - margin > 0 ? "up" : roi + margin < 0 ? "down" : "luck",
    off: mine.filter((t) => ruleBreaks(tr, t).length).length, late: mine.filter((t) => t.late).length,
    out: { n: out.length, pl: out.reduce((s, t) => s + (tradePL(t) ?? 0), 0) },
    est: known.length ? { n: known.length, exp: mean(known.map((x) => x.p)), real: mean(known.map((x) => x.w)), margin: (1.96 * Math.sqrt(known.reduce((s, x) => s + x.p * (1 - x.p), 0))) / known.length } : null,
    clv: clvs.length ? { n: clvs.length, avg: mean(clvs) } : null,
    eta: state === "run" && n >= 5 && days >= 7 ? new Date(Date.parse(today) + Math.ceil(((tr.target - n) * days) / n) * DAY).toISOString().slice(0, 10) : null,
  };
}

/** Il trade può entrare nella prova? Chi c'è già resta; i posti sono quelli decisi all'inizio. */
export function canJoin(tr: Trial, list: Trade[], t: Trade): boolean {
  if (t.sim || t.d < tr.from) return false;
  if (list.some((x) => x.id === t.id && linked(x, tr))) return true;
  const s = trialStats(tr, list);
  return s.state === "run" && s.n + s.open < tr.target;
}
/** La prova in corso (una alla volta): null se non c'è, se è chiusa o se è arrivata in fondo. */
export const activeTrial = (trials: Trial[], list: Trade[]): Trial | null => [...trials].reverse().find((x) => trialStats(x, list).state === "run") ?? null;

/** Le prove dell'account; `change` riparte sempre da quelle salvate, così un altro dispositivo non perde le sue. */
export async function saveTrials(change: (now: Trial[]) => Trial[]): Promise<Trial[]> {
  const sb = await supa(), s = await getSession();
  if (!s) throw new Error("Accedi per usare la prova.");
  const next = change(trialsOf(await loadPersonal("settings")));
  const { error } = await sb.from("ta_user_data").upsert({ user_id: s.user.id, kind: "settings", key: "trials", value: next, updated_at: new Date().toISOString() }, { onConflict: "user_id,kind,key" });
  if (error) throw new Error(error.message);
  return next;
}

// Piano di uscita: obiettivo, stop e minuto massimo scritti prima di entrare. Solo conti, niente rete.
import { theMin } from "../stats/minutes";
import { tradePL, type Trade } from "./personal";

/** t = quota a cui esci in guadagno, s = quota a cui esci in perdita, m = minuto massimo (0 = prima del via). */
export interface ExitPlan { t?: number | null; s?: number | null; m?: number | null }

const isQ = (q: number | null | undefined): q is number => !!q && q > 1;
export const hasPlan = (t: Pick<Trade, "plan">) => !!t.plan && (isQ(t.plan.t) || isQ(t.plan.s) || (t.plan.m ?? null) !== null);
/** Quello che si salva: niente campi vuoti, niente piano se non c'è scritto nulla. */
export function cleanPlan(p: ExitPlan | undefined): ExitPlan | undefined {
  const o: ExitPlan = {};
  if (isQ(p?.t)) o.t = p!.t; if (isQ(p?.s)) o.s = p!.s;
  if (p && (p.m ?? null) !== null) o.m = p.m;
  return Object.keys(o).length ? o : undefined;
}

/**
 * Risultato netto se si esce a quella quota dividendo il guadagno (o la perdita) su tutti gli esiti.
 * Back a q con stake s: si banca s·q/uscita, e qualunque cosa succeda restano s·(q/uscita − 1). Per il lay è il contrario.
 */
export function exitPL(t: Trade, out: number | null | undefined): number | null {
  const q = Number(t.q), s = Number(t.s);
  if (!isQ(out) || !(q > 1) || !(s > 0)) return null;
  const g = t.side === "lay" ? s * (1 - q / out) : s * (q / out - 1);
  return g > 0 ? g * (1 - (t.comm ?? 5) / 100) : g + 0;
}

/** Obiettivo o stop dalla parte sbagliata della quota d'ingresso. */
export function planProblem(t: Trade): string | null {
  const q = Number(t.q), p = t.plan;
  if (!p || !(q > 1)) return null;
  const lay = t.side === "lay", in_ = q.toFixed(2).replace(".", ",");
  if (isQ(p.t) && (lay ? p.t <= q : p.t >= q)) return `Con il ${t.side} si guadagna se la quota ${lay ? "sale" : "scende"}: l'obiettivo va ${lay ? "sopra" : "sotto"} ${in_}.`;
  if (isQ(p.s) && (lay ? p.s >= q : p.s <= q)) return `Con il ${t.side} si perde se la quota ${lay ? "scende" : "sale"}: lo stop va ${lay ? "sotto" : "sopra"} ${in_}.`;
  return null;
}

const quota = (v: number) => v.toFixed(2).replace(".", ",");
/** "obiettivo 1,80 · stop 3,20 · fuori entro il 70'" */
export function planLine(p: ExitPlan): string {
  return [isQ(p.t) && `obiettivo ${quota(p.t)}`, isQ(p.s) && `stop ${quota(p.s)}`,
    (p.m ?? null) !== null && (p.m === 0 ? "fuori prima del via" : `fuori entro ${theMin(p.m!)}`)].filter(Boolean).join(" · ");
}

/** Trade chiuso con un piano: la domanda ha senso (non per i rimborsi). */
export const planClosed = (t: Trade) => hasPlan(t) && tradePL(t) !== null && t.res !== "void";
export const planToAnswer = (t: Trade) => planClosed(t) && t.kept !== 1 && t.kept !== 0;

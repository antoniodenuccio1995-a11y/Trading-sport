// Strategie su una partita: quali si possono applicare, cosa rende la giocata alla quota di oggi
// (se vince e se perde) e cosa avrebbe reso in passato nelle partite simili e con le due squadre.
// I numeri del passato sono quelli di runStrategy (gli stessi della pagina Strategie), su tre gruppi:
// stesso campionato con la stessa favorita e fascia di quota, la squadra di casa in casa, l'ospite in trasferta.
// Sempre e solo partite giocate prima di questa.
import { played, type Match } from "../data/types";
import type { CurrentOdds, OddKey, OddNow } from "../data/currentOdds";
import { groupOf } from "./similar";
import { STRATS, roiAt, ruleDef, runStrategy, unitProfit, type Filters, type Rule, type StratDef, type StratResult } from "./strategies";

export type Fit = "yes" | "live" | "no";
export interface MatchStrat {
  def: StratDef;
  /** yes = si applica già prima del via; live = dipende da cosa succede in partita; no = questa partita non rientra */
  fit: Fit;
  /** perché non si applica (o a cosa guardare in diretta) */
  why: string;
  /** quota di oggi per la giocata prima del via (chiusura, altrimenti l'ultima media; lay: Betfair se c'è) */
  nowOdds: number | null;
  /** con 1 di rischio: quanto si vince se la giocata va bene (se perde si perde 1) */
  ifWin: number | null;
  /** rendimento atteso alla quota di oggi, con la percentuale vincente delle partite simili (in %) */
  ev: number | null;
  /** da dove viene la quota di oggi (se sono state passate le quote di oggi) */
  nowSrc: OddNow | null;
  /** margine d'errore del rendimento atteso (±, circa 95%), dall'incertezza della percentuale vincente */
  evMargin: number | null;
  sim: StratResult; home: StratResult; away: StratResult;
}
export interface MatchStrats { list: MatchStrat[]; nSim: number; nHome: number; nAway: number }

const qh = (m: Match) => m.ch ?? m.oh, qd = (m: Match) => m.cd ?? m.od, qa = (m: Match) => m.ca ?? m.oa;
const n2 = (v: number) => v.toFixed(2).replace(".", ",");

/** Quota di oggi della giocata (null = l'archivio non ce l'ha o la strategia è in diretta). */
export function nowOddsOf(def: StratDef, m: Match): number | null {
  if (def.kind === "live") return null;
  const r = def.rule;
  if (r) {
    const h = qh(m), a = qa(m), favH = !!h && !!a && h <= a;
    const pick = (k: "1" | "X" | "2") => (r.side === "back" ? { "1": h, X: qd(m), "2": a }[k] : { "1": m.bh ?? h, X: m.bd ?? qd(m), "2": m.ba ?? a }[k]) ?? null;
    switch (r.market) {
      case "1": case "X": case "2": return pick(r.market);
      case "fav": return pick(favH ? "1" : "2");
      case "dog": return pick(favH ? "2" : "1");
      case "over": return r.side === "back" && r.line === 2.5 ? m.co ?? m.oo : null;
      case "under": return r.side === "back" && r.line === 2.5 ? m.cu ?? m.ou : null;
    }
    return null;
  }
  switch (def.id) {
    case "over25": return m.co ?? m.oo;
    case "under25": return m.cu ?? m.ou;
    case "layDrawPre": return m.bd ?? qd(m);
    case "homeFav": return qh(m);
    case "drawEven": return qd(m);
  }
  return null;
}

/** Quale quota di oggi serve alla giocata: lato e esito (null = in diretta o non nell'archivio). */
export function oddKeyOf(def: StratDef, m: Match): { side: "back" | "lay"; k: OddKey } | null {
  if (def.kind === "live") return null;
  const r = def.rule;
  if (r) {
    const h = qh(m), a = qa(m), favH = !!h && !!a && h <= a;
    const k: OddKey | null = r.market === "1" || r.market === "X" || r.market === "2" ? r.market
      : r.market === "fav" ? (favH ? "1" : "2") : r.market === "dog" ? (favH ? "2" : "1")
      : r.side === "back" && r.line === 2.5 && r.market === "over" ? "o25" : r.side === "back" && r.line === 2.5 && r.market === "under" ? "u25" : null;
    return k ? { side: r.side, k } : null;
  }
  const map: Partial<Record<string, { side: "back" | "lay"; k: OddKey }>> = {
    over25: { side: "back", k: "o25" }, under25: { side: "back", k: "u25" }, layDrawPre: { side: "lay", k: "X" }, homeFav: { side: "back", k: "1" }, drawEven: { side: "back", k: "X" },
  };
  return map[def.id] ?? null;
}

/** La partita rientra nelle condizioni della strategia? (quote di oggi; in diretta si guarda solo ciò che si sa prima) */
export function fitOf(def: StratDef, m: Match): { fit: Fit; why: string } {
  const h = qh(m), a = qa(m), fo = h && a ? Math.min(h, a) : null, favH = !!h && !!a && h <= a;
  const r = def.rule;
  if (r) {
    if (r.league !== "all" && r.league !== m.lg) return { fit: "no", why: "è per un altro campionato" };
    const needFav = r.favSide !== "any" || r.favMin !== null || r.favMax !== null || ["fav", "dog"].includes(r.market) || r.score === "favLead" || r.score === "favBehind";
    if (needFav && fo === null) return { fit: "no", why: "mancano le quote 1 e 2" };
    if (r.favSide === "h" && !favH) return { fit: "no", why: "la favorita non gioca in casa" };
    if (r.favSide === "a" && favH) return { fit: "no", why: "la favorita non gioca in trasferta" };
    if (r.favMin !== null && fo! < r.favMin) return { fit: "no", why: `la favorita è a ${n2(fo!)}, sotto ${n2(r.favMin)}` };
    if (r.favMax !== null && fo! > r.favMax) return { fit: "no", why: `la favorita è a ${n2(fo!)}, sopra ${n2(r.favMax)}` };
    if (r.when === "live") return { fit: "live", why: `si decide al ${r.minute}'` };
    return { fit: "yes", why: "" };
  }
  switch (def.id) {
    case "homeFav": return h === null ? { fit: "no", why: "manca la quota 1" } : h <= 1.8 ? { fit: "yes", why: "" } : { fit: "no", why: `la quota 1 è ${n2(h)}, sopra 1,80` };
    case "drawEven": return !h || !a ? { fit: "no", why: "mancano le quote 1 e 2" } : h >= 2.3 && a >= 2.3 ? { fit: "yes", why: "" } : { fit: "no", why: "c'è una favorita (1 o 2 sotto 2,30)" };
    case "layDrawLive": return { fit: "live", why: `serve la parità al ${def.minute}'` };
    case "goalAt00": return { fit: "live", why: `serve lo 0-0 al ${def.minute}'` };
    case "noMoreGoals": return { fit: "live", why: `si entra al ${def.minute}'` };
  }
  return nowOddsOf(def, m) ? { fit: "yes", why: "" } : { fit: "no", why: "manca la quota" };
}

/** Le strategie pronte e quelle scritte da chi gioca, applicate a questa partita. */
export function matchStrategies(m: Match, all: Match[], opts: { commission: number; rules?: Rule[]; odds?: CurrentOdds }): MatchStrats {
  const g = groupOf(m);
  const before = all.filter((x) => x.id !== m.id && x.d < m.d && played(x));
  const sim = g ? before.filter((x) => x.lg === m.lg && (() => { const y = groupOf(x); return !!y && y.fav === g.fav && y.band === g.band; })()) : [];
  const home = before.filter((x) => x.h === m.h), away = before.filter((x) => x.a === m.a);
  const defs = [...STRATS, ...(opts.rules ?? []).map(ruleDef)];
  const list = defs.map((def): MatchStrat => {
    const f: Filters = { league: "all", fav: "all", minute: def.minute ?? 65, onlyNil: false, commission: opts.commission };
    const { fit, why } = fitOf(def, m);
    let c = def.kind === "live" || def.exchange ? opts.commission : 0;
    let nowOdds = fit === "yes" ? nowOddsOf(def, m) : null, nowSrc: OddNow | null = null;
    const ok0 = fit === "yes" && opts.odds ? oddKeyOf(def, m) : null;
    if (ok0) {
      // quota di oggi con la sua commissione (una quota tua su un exchange paga la commissione anche nel back)
      const o = ok0.side === "lay" ? opts.odds!.lay[ok0.k as "1" | "X" | "2"] ?? null : opts.odds!.back[ok0.k];
      if (o) { nowOdds = o.v; nowSrc = o; c = ok0.side === "lay" && o.src === "scaricata" ? opts.commission : o.comm; }
    }
    const rs = runStrategy(def, sim, f);
    const ok = nowOdds !== null && nowOdds > 1;
    return {
      def, fit, why, nowOdds: ok ? nowOdds : null, nowSrc: ok ? nowSrc : null,
      ifWin: ok ? unitProfit(def.side, nowOdds!, true, c) : null,
      ev: ok && rs.n ? roiAt(def.side, nowOdds!, rs.p, c) : null,
      // il rendimento atteso cambia di (vincita + 1) per ogni punto di probabilità
      evMargin: ok && rs.n ? 100 * (unitProfit(def.side, nowOdds!, true, c) + 1) * 1.96 * Math.sqrt((rs.p * (1 - rs.p)) / rs.n) : null,
      sim: rs, home: runStrategy(def, home, f), away: runStrategy(def, away, f),
    };
  });
  const order: Record<Fit, number> = { yes: 0, live: 1, no: 2 };
  list.sort((x, y) => order[x.fit] - order[y.fit]);
  return { list, nSim: sim.length, nHome: home.length, nAway: away.length };
}

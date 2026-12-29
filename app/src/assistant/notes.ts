// "Il parere del capitano": letture brevi dei numeri della pagina aperta, con la voce di Fulvio.
// Funzioni pure (dati in ingresso, frasi in uscita) verificate nei test con un ricalcolo indipendente.
// Tono (docs/TONO.md): dà del tu, prima il numero, frasi corte, niente commenti ripetuti,
// nessuna promessa e nessun invito a puntare: sono numeri del passato.
import type { PreGoals } from "../stats/implied";
import { liveProbabilities } from "../stats/live";
import { tradePL, type Trade } from "../data/personal";
import type { TradeSettings } from "../data/trades";
import { todayStatus, type TimeOf } from "../data/control";
import { played, type Match } from "../data/types";
import { h2hSummary } from "../stats/h2h";
import { halfLeague, halfTeam, type HalfAgg } from "../stats/halves";
import { streaks } from "../stats/indicators";
import { pp, type Insight } from "../stats/insights";
import { implied, type Forecast } from "../stats/poisson";
import { formTable, standings } from "../stats/standings";
import { h2h, leagueAgg, leagueTeamAgg, teamAgg, teamMatches, type Agg } from "../stats/team";

export type Tone = "info" | "value" | "warn" | "good";
export interface Note { tone: Tone; text: string }
type Name = (id: number) => string;

/** 0,42 → "42%" */
export const P = (x: number) => `${Math.round(x * 100)}%`;
/** 1.234 → "1,2" (decimali con la virgola) */
export const D = (x: number, d = 1) => x.toFixed(d).replace(".", ",");
/** importo con segno e meno tipografico */
export const EUR = (v: number) => `${v < 0 ? "−" : ""}${Math.abs(v).toFixed(2).replace(".", ",")} €`;
const cap = (s: string) => `${s[0].toUpperCase()}${s.slice(1)}`;
const MAX = 4;

// ---------- Partite del giorno ----------

/** Over 2,5 combinato come nella lista partite: casa (in casa) e ospite (fuori) nella stagione, prima della partita. */
export function combinedO25(m: Match, league: Match[]): { o25: number; n: number } | null {
  const hs = teamAgg(teamMatches(league, m.h, "home", { season: m.s, before: m.d }), m.h);
  const as = teamAgg(teamMatches(league, m.a, "away", { season: m.s, before: m.d }), m.a);
  if (!hs.n || !as.n) return null;
  return { o25: (hs.o25 / hs.n + as.o25 / as.n) / 2, n: Math.min(hs.n, as.n) };
}

export function homeNotes(day: Match[], dayLabel: string, leagueOf: (lg: string) => Match[], fcOf: (m: Match) => Forecast | null, name: Name): Note[] {
  const open = day.filter((m) => !played(m));
  if (!day.length) return [{ tone: "info", text: `Nessuna partita per ${dayLabel}. Scegli un altro giorno qui sopra.` }];
  // "Oggi in campo 16 partite" / "Domenica 8 novembre 2026: in campo 16 partite"
  const when = /^(oggi|ieri|domani)$/i.test(dayLabel) ? cap(dayLabel) : `${cap(dayLabel)}:`;
  const out: Note[] = [{ tone: "info", text: `${when} in campo ${day.length === 1 ? "una partita" : `${day.length} partite`}${open.length && open.length < day.length ? `, ${open.length} ancora da giocare` : ""}.` }];
  // differenza più grande tra modello e quote medie (1X2), almeno 5 punti
  let best: { m: Match; k: "home" | "draw" | "away"; model: number; market: number } | null = null;
  for (const m of open) {
    const fc = fcOf(m), imp = implied(m.oh, m.od, m.oa);
    if (!fc || !imp) continue;
    for (const k of ["home", "draw", "away"] as const) {
      const g = Math.abs(fc[k] - imp[k]);
      if (g >= 0.05 && (!best || g > Math.abs(best.model - best.market))) best = { m, k, model: fc[k], market: imp[k] };
    }
  }
  if (best) {
    const lab = best.k === "home" ? `1 (${name(best.m.h)})` : best.k === "draw" ? "X" : `2 (${name(best.m.a)})`;
    out.push({ tone: "info", text: `Lo scarto più ampio tra stima e mercato: ${name(best.m.h)}–${name(best.m.a)}, ${lab}. Stima ${P(best.model)}, mercato ${P(best.market)}. In casi così ha avuto ragione il mercato.` });
  }
  // la più ricca di gol sulla carta (almeno 5 partite per squadra)
  let goals: { m: Match; o25: number } | null = null;
  for (const m of open) {
    const c = combinedO25(m, leagueOf(m.lg));
    if (c && c.n >= 5 && (!goals || c.o25 > goals.o25)) goals = { m, o25: c.o25 };
  }
  if (goals) out.push({ tone: "info", text: `La più ricca di gol sulla carta: ${name(goals.m.h)}–${name(goals.m.a)}, Over 2,5 ${pp("nel", goals.o25)} delle loro partite.` });
  return out.slice(0, MAX);
}

// ---------- Partita ----------

export interface MatchCtx { league: Match[]; all: Match[]; fc: Forecast | null; /** gol attesi della diretta (dalle quote di prima del via) */ goals?: PreGoals | null; insights?: Insight[]; name: Name }

function resultNote(m: Match, fc: Forecast | null, name: Name): Note[] {
  const out: Note[] = [];
  const r = m.fh! > m.fa! ? "home" : m.fh === m.fa ? "draw" : "away";
  const lab = r === "home" ? `della vittoria di ${name(m.h)}` : r === "draw" ? "del pareggio" : `della vittoria di ${name(m.a)}`;
  if (!fc) return [{ tone: "info", text: `Finita ${m.fh}–${m.fa}. Per questa partita non c'era una stima: pochi dati.` }];
  const top = Math.max(fc.home, fc.draw, fc.away);
  out.push({ tone: "info", text: `Finita ${m.fh}–${m.fa}. Alla vigilia la probabilità ${lab} era ${pp("del", fc[r])}, ${fc[r] === top ? "esito favorito" : "non l'esito favorito"}.` });
  const t = m.fh! + m.fa!;
  out.push({ tone: "info", text: t > 2 ? `Over 2,5 arrivato: la probabilità era ${pp("del", fc.o25)}.` : `Under 2,5: la probabilità dell'Over era ${pp("del", fc.o25)}.` });
  return out;
}

interface Cand { score: number; text: string }
/** Statistiche: le differenze più nette dalla media del campionato nella stessa sede (stagione, prima della partita). */
export function statsCandidates(m: Match, league: Match[], name: Name): Note[] {
  const opt = { season: m.s, before: m.d };
  const season = league.filter((x) => x.s === m.s && x.d < m.d);
  const H = teamAgg(teamMatches(league, m.h, "home", opt), m.h), A = teamAgg(teamMatches(league, m.a, "away", opt), m.a);
  const LH = leagueTeamAgg(season, "home"), LA = leagueTeamAgg(season, "away");
  const c: Cand[] = [];
  const goals = (who: string, where: string, g: Agg, ref: Agg, key: "gf" | "ga") => {
    if (g.n < 5 || !ref.n) return;
    const v = g[key] / g.n, r = ref[key] / ref.n;
    if (!r) return;
    const rel = (v - r) / r;
    if (Math.abs(rel) < 0.2) return;
    c.push({ score: Math.abs(rel), text: `${who} ${where} ${key === "gf" ? "segna" : "subisce"} ${D(v)} gol a partita (media del campionato ${D(r)}).` });
  };
  const over = (who: string, where: string, g: Agg, ref: Agg) => {
    if (g.n < 5 || !ref.n) return;
    const v = g.o25 / g.n, r = ref.o25 / ref.n;
    if (Math.abs(v - r) < 0.12) return;
    c.push({ score: Math.abs(v - r) * 2, text: `Over 2,5 ${pp("nel", v)} delle partite di ${who} ${where} (media del campionato ${P(r)}).` });
  };
  goals(name(m.h), "in casa", H, LH, "gf"); goals(name(m.h), "in casa", H, LH, "ga");
  goals(name(m.a), "fuori casa", A, LA, "gf"); goals(name(m.a), "fuori casa", A, LA, "ga");
  over(name(m.h), "in casa", H, LH); over(name(m.a), "fuori casa", A, LA);
  if (H.n < 5 || A.n < 5) return [{ tone: "warn", text: `Pochi dati: ${H.n} ${H.n === 1 ? "partita" : "partite"} in casa per ${name(m.h)}, ${A.n} fuori per ${name(m.a)}. Numeri da leggere con cautela.` }];
  c.sort((x, y) => y.score - x.score);
  if (!c.length) return [{ tone: "info", text: "Nessuno scarto netto dalla media del campionato." }];
  return c.slice(0, 3).map((x) => ({ tone: "info" as const, text: x.text }));
}

const share2 = (g: HalfAgg) => { const t = g.f1 + g.a1 + g.f2 + g.a2; return t ? (g.f2 + g.a2) / t : null; };

export function halvesNotes(m: Match, league: Match[], name: Name): Note[] {
  const opt = { season: m.s, before: m.d };
  const H = halfTeam(teamMatches(league, m.h, "home", opt), m.h), A = halfTeam(teamMatches(league, m.a, "away", opt), m.a);
  const L = halfLeague(league.filter((x) => x.s === m.s && x.d < m.d));
  if (H.n < 4 || A.n < 4) return [{ tone: "warn", text: "Pochi risultati all'intervallo: sui tempi i dati non bastano." }];
  const out: Note[] = [];
  const sh = share2(H), sa = share2(A), sl = share2(L);
  if (sh !== null && sa !== null && sl !== null) out.push({ tone: "info", text: `Gol nel 2° tempo: ${P(sh)} del totale con ${name(m.h)} in casa, ${P(sa)} con ${name(m.a)} fuori (media del campionato ${P(sl)}).` });
  out.push({ tone: "info", text: `Gol nel 1° tempo: in ${H.g1} partite su ${H.n} di ${name(m.h)} in casa, in ${A.g1} su ${A.n} di ${name(m.a)} fuori.` });
  return out;
}

export function tableNotes(m: Match, league: Match[], name: Name): Note[] {
  const table = standings(league.filter((x) => x.s === m.s), "all", m.d);
  const h = table.find((r) => r.team === m.h), a = table.find((r) => r.team === m.a);
  if (!h || !a || (!h.p && !a.p)) return [{ tone: "info", text: "Classifica ancora vuota: la stagione è appena iniziata." }];
  const out: Note[] = [{ tone: "info", text: `${name(m.h)} ${h.pos}° con ${h.pts} punti, ${name(m.a)} ${a.pos}° con ${a.pts}: ${Math.abs(h.pts - a.pts) === 1 ? "un punto" : `${Math.abs(h.pts - a.pts)} punti`} di differenza.` }];
  const lead = table[0], second = table[1];
  if (lead && second && (lead.team === m.h || lead.team === m.a)) {
    const gap = lead.pts - second.pts;
    out.push({ tone: "info", text: gap ? `${name(lead.team)} in testa, +${gap} sulla seconda.` : `${name(lead.team)} in testa a pari punti con la seconda.` });
  }
  return out;
}

const pts = (list: Match[], team: number) => list.reduce((s, x) => { const f = x.h === team ? x.fh! : x.fa!, g = x.h === team ? x.fa! : x.fh!; return s + (f > g ? 3 : f === g ? 1 : 0); }, 0);

export function formNotes(m: Match, all: Match[], name: Name): Note[] {
  const lh = teamMatches(all, m.h, "all", { before: m.d, last: 5 }), la = teamMatches(all, m.a, "all", { before: m.d, last: 5 });
  const out: Note[] = [];
  if (lh.length && la.length) out.push({ tone: "info", text: `Ultime ${Math.min(lh.length, la.length) === 5 ? "5" : "partite"}: ${name(m.h)} ${pts(lh, m.h)} punti su ${lh.length * 3}, ${name(m.a)} ${pts(la, m.a)} su ${la.length * 3}.` });
  const meet = h2h(all, m.h, m.a, m.d);
  if (meet.length >= 3) {
    const x = h2hSummary(meet, m.h);
    out.push({ tone: "info", text: `Ultimi ${x.n} scontri diretti: ${x.w} ${x.w === 1 ? "vittoria" : "vittorie"} di ${name(m.h)}, ${x.d} ${x.d === 1 ? "pareggio" : "pareggi"}, ${x.l} di ${name(m.a)}.` });
  } else out.push({ tone: "info", text: "Pochi precedenti: conta di più la stagione in corso." });
  return out;
}

/** Due letture del minuto per minuto: lo 0-0 all'intervallo e al 75'. */
export function liveNotes(g: Pick<PreGoals, "lh" | "la">): Note[] {
  const at = (min: number) => liveProbabilities(g.lh, g.la, { min, h: 0, a: 0 });
  const a = at(45), b = at(75);
  return [
    { tone: "info", text: `Se è 0-0 all'intervallo: almeno un gol ${P(a.more)}, pareggio finale ${P(a.draw)}.` },
    { tone: "info", text: `Se è ancora 0-0 al 75': almeno un gol ${P(b.more)}, pareggio finale ${P(b.draw)}.` },
  ];
}

export function matchNotes(tab: string, m: Match, c: MatchCtx): Note[] {
  const done = played(m);
  const lead = done ? resultNote(m, c.fc, c.name) : [];
  let body: Note[] = [];
  if (tab === "statistiche") body = statsCandidates(m, c.league, c.name);
  else if (tab === "tempi") body = halvesNotes(m, c.league, c.name);
  else if (tab === "forma") body = [...formNotes(m, c.all, c.name), ...tableNotes(m, c.league, c.name)];
  else if (tab === "minuti") { const g = c.goals ?? c.fc; body = g ? liveNotes(g) : []; }
  else if (!done) {
    if (c.fc) body.push({ tone: "info", text: `Probabilità 1X2: 1 ${P(c.fc.home)}, X ${P(c.fc.draw)}, 2 ${P(c.fc.away)}. Gol attesi ${D(c.fc.lh)}–${D(c.fc.la)}.` });
    const ins = c.insights ?? [];
    const v = ins.find((x) => x.text.includes("Scarto ")), w = ins.find((x) => x.tone === "warn");
    if (v) body.push({ tone: "info", text: v.text });
    if (w) body.push({ tone: "warn", text: w.text });
    if (!c.fc && !w) body.push({ tone: "warn", text: "Pochi dati per una stima: servono più partite delle due squadre." });
  }
  return [...lead, ...body].slice(0, MAX);
}

// ---------- Campionato ----------

export function leagueNotes(tab: string, season: Match[], history: Match[][], name: Name): Note[] {
  const g = leagueAgg(season);
  const out: Note[] = [];
  if (g.n < 10) out.push({ tone: "warn", text: `Solo ${g.n} partite giocate: medie ancora in formazione.` });
  if (tab === "classifica" || tab === "andamento") {
    const t = standings(season, "all");
    if (t.length > 1 && t[0].p) out.push({ tone: "info", text: `${name(t[0].team)} in testa con ${t[0].pts} punti, +${t[0].pts - t[1].pts} su ${name(t[1].team)}.` });
  } else if (tab === "forma") {
    const f = formTable(season, 6);
    if (f.length > 1 && f[0].p >= 3) {
      const last = f[f.length - 1];
      out.push({ tone: "info", text: `Più in forma nelle ultime 6: ${name(f[0].team)} con ${f[0].pts} punti. In coda: ${name(last.team)} con ${last.pts}.` });
    }
  } else if (tab === "tempi") {
    const s = share2(halfLeague(season)), past = history.map((l) => share2(halfLeague(l))).filter((x): x is number => x !== null);
    if (s !== null) out.push({ tone: "info", text: `${cap(pp("il", s))} dei gol arriva nel 2° tempo${past.length ? ` (stagioni passate: ${P(past.reduce((a, b) => a + b, 0) / past.length)})` : ""}.` });
  }
  if (g.n >= 10) {
    const gpm = (g.hg + g.ag) / g.n, o25 = g.o25 / g.n;
    const hs = history.map(leagueAgg).filter((h) => h.n >= 50);
    if (hs.length) {
      const hg = hs.reduce((s, h) => s + (h.hg + h.ag) / h.n, 0) / hs.length, ho = hs.reduce((s, h) => s + h.o25 / h.n, 0) / hs.length;
      out.push({ tone: "info", text: `Quest'anno ${D(gpm, 2)} gol a partita, Over 2,5 ${pp("nel", o25)}. ${hs.length === 1 ? "La stagione prima" : `Le ${hs.length} stagioni prima`}: ${D(hg, 2)} gol, Over ${pp("nel", ho)}.` });
    } else out.push({ tone: "info", text: `Quest'anno ${D(gpm, 2)} gol a partita, Over 2,5 ${pp("nel", o25)}.` });
  }
  return out.slice(0, MAX);
}

// ---------- Squadra ----------

export function teamNotes(team: number, season: Match[], history: Match[], name: Name): Note[] {
  const s = teamAgg(teamMatches(season, team), team), h = teamAgg(teamMatches(history, team), team);
  const out: Note[] = [];
  if (!s.n) return [{ tone: "info", text: `${name(team)} non ha ancora giocato in campionato quest'anno.` }];
  if (h.n >= 10 && s.n >= 4) out.push({ tone: "info", text: `Quest'anno ${D(s.gf / s.n)} gol fatti e ${D(s.ga / s.n)} subiti a partita; nello storico ${D(h.gf / h.n)} e ${D(h.ga / h.n)}.` });
  else out.push({ tone: "info", text: `Quest'anno ${D(s.gf / s.n)} gol fatti e ${D(s.ga / s.n)} subiti a partita (${s.n} ${s.n === 1 ? "partita" : "partite"}).` });
  if (s.n >= 4) out.push({ tone: "info", text: `Over 2,5 ${pp("nel", s.o25 / s.n)} delle sue partite${h.n >= 10 ? ` (storico ${P(h.o25 / h.n)})` : ""}.` });
  const sk = streaks(teamMatches(season, team), team).slice(0, 2);
  if (sk.length) out.push({ tone: "info", text: `Serie aperta: ${sk.map((x) => `${x.n} ${x.label}`).join("; ")}.` });
  return out.slice(0, MAX);
}

// ---------- Disciplina (registro e control room) ----------

export interface Discipline { notes: Note[]; light: "ok" | "warn" | "stop"; lastLoss: boolean; key: string }
export function disciplineNotes(list: Trade[], set: TradeSettings, today: string, toClose: number, timeOf?: TimeOf): Discipline {
  const real = list.filter((t) => !t.sim);
  const td = todayStatus(real, set, today, timeOf);
  const open = real.filter((t) => tradePL(t) === null).length;
  const out: Note[] = [];
  if (td.light === "stop") out.push({ tone: "warn", text: `Limite di perdita raggiunto (${EUR(td.pl)}). Per oggi si va negli spogliatoi.` });
  else if (td.lastLoss) out.push({ tone: "warn", text: "Ultimo trade in perdita: mezz'ora di pausa. Poi chiediti se, partendo da zero, lo rifaresti con questo stake." });
  if (td.light === "warn") out.push({ tone: "warn", text: `Vicino al limite: puoi perdere ancora ${EUR(td.left)}. Riduci o fermati.` });
  if (toClose) out.push({ tone: "info", text: toClose === 1 ? "Un trade su una partita già finita: chiudilo nel registro." : `${toClose} trade su partite già finite: chiudili nel registro.` });
  if (open - toClose > 0 && td.light !== "stop") out.push({ tone: "info", text: `${open - toClose === 1 ? "Un trade aperto" : `${open - toClose} trade aperti`}: esci come da piano.` });
  if (td.light === "ok" && !td.lastLoss && !out.length) out.push({ tone: "good", text: real.length ? `Dentro il limite di oggi: puoi perdere ancora ${EUR(td.left)}. Un trade alla volta, con un piano.` : "Registro vuoto: il primo trade scrivilo con obiettivo e stop già decisi." });
  const lastLossId = td.lastLoss ? real.filter((t) => t.d === today && tradePL(t) !== null).map((t) => t.id).sort((a, b) => b - a)[0] ?? 0 : 0;
  return { notes: out.slice(0, MAX), light: td.light, lastLoss: td.lastLoss, key: `${today}|${td.light}|${lastLossId}` };
}

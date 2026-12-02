// "Il parere del capitano": letture brevi dei numeri della pagina aperta, con la voce di Fulvio.
// Funzioni pure (dati in ingresso, frasi in uscita) verificate nei test con un ricalcolo indipendente.
// Tono: dà del tu, frasi corte, nessuna promessa, nessun invito a puntare: sono numeri del passato.
import { tradePL, type Trade } from "../data/personal";
import type { TradeSettings } from "../data/trades";
import { todayStatus, type TimeOf } from "../data/control";
import { played, type Match } from "../data/types";
import { h2hSummary } from "../stats/h2h";
import { halfLeague, halfTeam, type HalfAgg } from "../stats/halves";
import { streaks } from "../stats/indicators";
import type { Insight } from "../stats/insights";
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
  if (!day.length) return [{ tone: "info", text: `Nessuna partita in archivio per ${dayLabel}. Scegli un altro giorno dalla barra in alto.` }];
  const out: Note[] = [{ tone: "info", text: `${dayLabel[0].toUpperCase()}${dayLabel.slice(1)} ${day.length === 1 ? "c'è una partita" : `ci sono ${day.length} partite`} in archivio${open.length && open.length < day.length ? `, ${open.length} ancora da giocare` : ""}.` }];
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
    out.push({ tone: "value", text: `La differenza più grande tra modello e quote medie: ${name(best.m.h)}–${name(best.m.a)}, ${lab}: modello ${P(best.model)}, quote ${P(best.market)}. Guardala bene, non seguirla a occhi chiusi.` });
  }
  // la più ricca di gol sulla carta (almeno 5 partite per squadra)
  let goals: { m: Match; o25: number } | null = null;
  for (const m of open) {
    const c = combinedO25(m, leagueOf(m.lg));
    if (c && c.n >= 5 && (!goals || c.o25 > goals.o25)) goals = { m, o25: c.o25 };
  }
  if (goals) out.push({ tone: "info", text: `Sulla carta la più ricca di gol: ${name(goals.m.h)}–${name(goals.m.a)}, Over 2,5 nel ${P(goals.o25)} delle loro partite (casa in casa, ospite fuori).` });
  return out.slice(0, MAX);
}

// ---------- Partita ----------

export interface MatchCtx { league: Match[]; all: Match[]; fc: Forecast | null; insights?: Insight[]; name: Name }

function resultNote(m: Match, fc: Forecast | null, name: Name): Note[] {
  const out: Note[] = [];
  const r = m.fh! > m.fa! ? "home" : m.fh === m.fa ? "draw" : "away";
  const lab = r === "home" ? `la vittoria di ${name(m.h)}` : r === "draw" ? "il pareggio" : `la vittoria di ${name(m.a)}`;
  if (!fc) return [{ tone: "info", text: `Finita ${m.fh}–${m.fa}. Per questa partita il modello non aveva abbastanza dati.` }];
  const top = Math.max(fc.home, fc.draw, fc.away);
  out.push({ tone: "info", text: `Finita ${m.fh}–${m.fa}. Prima del fischio il modello dava ${lab} al ${P(fc[r])}: ${fc[r] === top ? "era l'esito più probabile per lui" : "non era l'esito più probabile per lui"}.` });
  const t = m.fh! + m.fa!;
  out.push({ tone: "info", text: t > 2 ? `Over 2,5 arrivato: il modello lo dava al ${P(fc.o25)}.` : `Under 2,5: il modello dava l'Over al ${P(fc.o25)}.` });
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
    c.push({ score: Math.abs(rel), text: `${who} ${where} ${key === "gf" ? "segna" : "subisce"} ${D(v)} gol a partita: la media del campionato ${where} è ${D(r)}.` });
  };
  const over = (who: string, where: string, g: Agg, ref: Agg) => {
    if (g.n < 5 || !ref.n) return;
    const v = g.o25 / g.n, r = ref.o25 / ref.n;
    if (Math.abs(v - r) < 0.12) return;
    c.push({ score: Math.abs(v - r) * 2, text: `Over 2,5 nel ${P(v)} delle partite di ${who} ${where}, contro il ${P(r)} del campionato.` });
  };
  goals(name(m.h), "in casa", H, LH, "gf"); goals(name(m.h), "in casa", H, LH, "ga");
  goals(name(m.a), "fuori casa", A, LA, "gf"); goals(name(m.a), "fuori casa", A, LA, "ga");
  over(name(m.h), "in casa", H, LH); over(name(m.a), "fuori casa", A, LA);
  if (H.n < 5 || A.n < 5) return [{ tone: "warn", text: `Poche partite in questa stagione (${H.n} in casa di ${name(m.h)}, ${A.n} fuori di ${name(m.a)}): numeri da prendere con le pinze.` }];
  c.sort((x, y) => y.score - x.score);
  if (!c.length) return [{ tone: "info", text: "Nessuna differenza netta dalla media del campionato: qui contano i dettagli, guarda le barre una per una." }];
  return c.slice(0, 3).map((x) => ({ tone: "info" as const, text: x.text }));
}

const share2 = (g: HalfAgg) => { const t = g.f1 + g.a1 + g.f2 + g.a2; return t ? (g.f2 + g.a2) / t : null; };

export function halvesNotes(m: Match, league: Match[], name: Name): Note[] {
  const opt = { season: m.s, before: m.d };
  const H = halfTeam(teamMatches(league, m.h, "home", opt), m.h), A = halfTeam(teamMatches(league, m.a, "away", opt), m.a);
  const L = halfLeague(league.filter((x) => x.s === m.s && x.d < m.d));
  if (H.n < 4 || A.n < 4) return [{ tone: "warn", text: "Mancano i risultati all'intervallo di troppe partite: sui tempi meglio non trarre conclusioni." }];
  const out: Note[] = [];
  const sh = share2(H), sa = share2(A), sl = share2(L);
  if (sh !== null && sa !== null && sl !== null) out.push({ tone: "info", text: `Gol nel secondo tempo: ${P(sh)} di quelli visti con ${name(m.h)} in casa, ${P(sa)} con ${name(m.a)} fuori. Media del campionato: ${P(sl)}.` });
  out.push({ tone: "info", text: `Gol già nel primo tempo: in ${H.g1} partite su ${H.n} di ${name(m.h)} in casa e in ${A.g1} su ${A.n} di ${name(m.a)} fuori.` });
  return out;
}

export function tableNotes(m: Match, league: Match[], name: Name): Note[] {
  const table = standings(league.filter((x) => x.s === m.s), "all", m.d);
  const h = table.find((r) => r.team === m.h), a = table.find((r) => r.team === m.a);
  if (!h || !a || (!h.p && !a.p)) return [{ tone: "info", text: "Classifica ancora vuota: è l'inizio della stagione." }];
  const out: Note[] = [{ tone: "info", text: `${name(m.h)} ${h.pos}° con ${h.pts} punti, ${name(m.a)} ${a.pos}° con ${a.pts}: ${Math.abs(h.pts - a.pts) === 1 ? "un punto" : `${Math.abs(h.pts - a.pts)} punti`} di differenza.` }];
  const lead = table[0], second = table[1];
  if (lead && second && (lead.team === m.h || lead.team === m.a)) out.push({ tone: "info", text: `${name(lead.team)} è in testa con ${lead.pts - second.pts} ${lead.pts - second.pts === 1 ? "punto" : "punti"} sul secondo posto.` });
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
    out.push({ tone: "info", text: `Scontri diretti in archivio: ${x.w} ${x.w === 1 ? "vittoria" : "vittorie"} di ${name(m.h)}, ${x.d} ${x.d === 1 ? "pareggio" : "pareggi"}, ${x.l} di ${name(m.a)} su ${x.n}. Anni diversi, rose diverse: è contesto.` });
  } else out.push({ tone: "info", text: "Pochi precedenti in archivio: conta di più la stagione di adesso." });
  return out;
}

export function matchNotes(tab: string, m: Match, c: MatchCtx): Note[] {
  const done = played(m);
  const lead = done ? resultNote(m, c.fc, c.name) : [];
  let body: Note[] = [];
  if (tab === "statistiche") body = statsCandidates(m, c.league, c.name);
  else if (tab === "tempi") body = halvesNotes(m, c.league, c.name);
  else if (tab === "classifica") body = tableNotes(m, c.league, c.name);
  else if (tab === "forma") body = formNotes(m, c.all, c.name);
  else if (!done) {
    if (c.fc) body.push({ tone: "info", text: `Il modello vede: 1 ${P(c.fc.home)}, X ${P(c.fc.draw)}, 2 ${P(c.fc.away)}. Gol attesi ${D(c.fc.lh)}–${D(c.fc.la)}.` });
    const ins = c.insights ?? [];
    const v = ins.find((x) => x.tone === "value"), w = ins.find((x) => x.tone === "warn");
    if (v) body.push({ tone: "value", text: v.text });
    if (w) body.push({ tone: "warn", text: w.text });
    if (!c.fc && !w) body.push({ tone: "warn", text: "Dati insufficienti per il modello: servono più partite giocate delle due squadre." });
  }
  return [...lead, ...body].slice(0, MAX);
}

// ---------- Campionato ----------

export function leagueNotes(tab: string, season: Match[], history: Match[][], name: Name): Note[] {
  const g = leagueAgg(season);
  const out: Note[] = [];
  if (g.n < 10) out.push({ tone: "warn", text: `Solo ${g.n} partite giocate in questa stagione: le medie si stanno ancora formando.` });
  if (tab === "classifica" || tab === "andamento") {
    const t = standings(season, "all");
    if (t.length > 1 && t[0].p) out.push({ tone: "info", text: `${name(t[0].team)} in testa con ${t[0].pts} punti, ${t[0].pts - t[1].pts} sul secondo posto (${name(t[1].team)}).` });
  } else if (tab === "forma") {
    const f = formTable(season, 6);
    if (f.length > 1 && f[0].p >= 3) {
      const last = f[f.length - 1];
      out.push({ tone: "info", text: `Più in forma nelle ultime 6: ${name(f[0].team)} con ${f[0].pts} punti. In fondo: ${name(last.team)} con ${last.pts}.` });
    }
  } else if (tab === "tempi") {
    const s = share2(halfLeague(season)), past = history.map((l) => share2(halfLeague(l))).filter((x): x is number => x !== null);
    if (s !== null) out.push({ tone: "info", text: `Il ${P(s)} dei gol arriva nel secondo tempo${past.length ? `; nelle stagioni passate il ${P(past.reduce((a, b) => a + b, 0) / past.length)}` : ""}.` });
  }
  if (g.n >= 10) {
    const gpm = (g.hg + g.ag) / g.n, o25 = g.o25 / g.n;
    const hs = history.map(leagueAgg).filter((h) => h.n >= 50);
    if (hs.length) {
      const hg = hs.reduce((s, h) => s + (h.hg + h.ag) / h.n, 0) / hs.length, ho = hs.reduce((s, h) => s + h.o25 / h.n, 0) / hs.length;
      out.push({ tone: "info", text: `In questa stagione ${D(gpm, 2)} gol a partita e Over 2,5 nel ${P(o25)}; ${hs.length === 1 ? "nella stagione precedente" : `nelle ${hs.length} stagioni precedenti`} ${D(hg, 2)} gol e Over nel ${P(ho)}.` });
    } else out.push({ tone: "info", text: `In questa stagione ${D(gpm, 2)} gol a partita e Over 2,5 nel ${P(o25)}.` });
  }
  return out.slice(0, MAX);
}

// ---------- Squadra ----------

export function teamNotes(team: number, season: Match[], history: Match[], name: Name): Note[] {
  const s = teamAgg(teamMatches(season, team), team), h = teamAgg(teamMatches(history, team), team);
  const out: Note[] = [];
  if (!s.n) return [{ tone: "info", text: `${name(team)} non ha ancora giocato partite di campionato in questa stagione.` }];
  if (h.n >= 10 && s.n >= 4) out.push({ tone: "info", text: `Quest'anno ${D(s.gf / s.n)} gol fatti e ${D(s.ga / s.n)} subiti a partita; nello storico ${D(h.gf / h.n)} e ${D(h.ga / h.n)}.` });
  else out.push({ tone: "info", text: `Quest'anno ${D(s.gf / s.n)} gol fatti e ${D(s.ga / s.n)} subiti a partita in ${s.n} partite.` });
  if (s.n >= 4) out.push({ tone: "info", text: `Over 2,5 nel ${P(s.o25 / s.n)} delle sue partite${h.n >= 10 ? ` (storico ${P(h.o25 / h.n)})` : ""}.` });
  const sk = streaks(teamMatches(season, team), team).slice(0, 2);
  if (sk.length) out.push({ tone: "info", text: `Serie in corso: ${sk.map((x) => `${x.n} ${x.label}`).join("; ")}. Le serie prima o poi si interrompono.` });
  return out.slice(0, MAX);
}

// ---------- Disciplina (registro e control room) ----------

export interface Discipline { notes: Note[]; light: "ok" | "warn" | "stop"; lastLoss: boolean; key: string }
export function disciplineNotes(list: Trade[], set: TradeSettings, today: string, toClose: number, timeOf?: TimeOf): Discipline {
  const real = list.filter((t) => !t.sim);
  const td = todayStatus(real, set, today, timeOf);
  const open = real.filter((t) => tradePL(t) === null).length;
  const out: Note[] = [];
  if (td.light === "stop") out.push({ tone: "warn", text: `Per oggi si va negli spogliatoi: limite di perdita raggiunto (${EUR(td.pl)}). Domani si riparte da zero, a mente fresca.` });
  else if (td.lastLoss) out.push({ tone: "warn", text: "Fermo un attimo. L'ultimo trade è andato male: mezz'ora di pausa, poi chiediti se, partendo da zero oggi, lo rifaresti con questa puntata." });
  if (td.light === "warn") out.push({ tone: "warn", text: `Sei vicino al limite di oggi: puoi perdere ancora ${EUR(td.left)}. Riduci o fermati.` });
  if (toClose) out.push({ tone: "info", text: `${toClose === 1 ? "Hai un trade" : `Hai ${toClose} trade`} su partite già finite: ${toClose === 1 ? "chiudilo" : "chiudili"} nel registro.` });
  if (open - toClose > 0 && td.light !== "stop") out.push({ tone: "info", text: `${open - toClose === 1 ? "Un trade aperto" : `${open - toClose} trade aperti`}: esci come avevi deciso. Il gol ce l'hai, non serve cercare il secondo.` });
  if (td.light === "ok" && !td.lastLoss && !out.length) out.push({ tone: "good", text: real.length ? `Oggi sei dentro il limite: puoi perdere ancora ${EUR(td.left)}. Un trade alla volta, con il piano scritto.` : "Registro vuoto: il primo trade scrivilo con obiettivo e stop già decisi." });
  const lastLossId = td.lastLoss ? real.filter((t) => t.d === today && tradePL(t) !== null).map((t) => t.id).sort((a, b) => b - a)[0] ?? 0 : 0;
  return { notes: out.slice(0, MAX), light: td.light, lastLoss: td.lastLoss, key: `${today}|${td.light}|${lastLossId}` };
}

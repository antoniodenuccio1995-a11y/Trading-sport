// Punti chiave di una partita: una lettura automatica dei numeri (modello, mercato, tempi, forma, minuti dei gol).
// Sono indicazioni statistiche, non certezze. Tono (docs/TONO.md): prima il numero, frasi brevi, niente commenti ripetuti.
import type { Match } from "../data/types";
import { h2hSummary } from "./h2h";
import { halfTeam } from "./halves";
import { minuteAgg } from "./minutes";
import { implied, type Forecast } from "./poisson";
import { teamMatches } from "./team";

export type Tone = "value" | "info" | "warn";
export interface Insight { tone: Tone; text: string }

const P = (x: number) => `${Math.round(x * 100)}%`;
const Q = (x: number) => x.toFixed(2).replace(".", ",");

/**
 * Percentuale con la preposizione giusta: pp("nel", 0.45) → "nel 45%", pp("nel", 0.8) → "nell'80%"
 * (uno, otto, undici, ottanta… iniziano per vocale), pp("nel", 0) → "nello 0%".
 */
export function pp(prep: "il" | "nel" | "del" | "al", x: number): string {
  const n = Math.round(x * 100);
  const base = prep === "il" ? "l" : `${prep}l`; // il → l', nel → nell', del → dell', al → all'
  if (n === 0) return `${base}o 0%`;
  const vowel = n === 1 || n === 8 || n === 11 || (n >= 80 && n <= 89);
  return vowel ? `${base}'${n}%` : `${prep} ${n}%`;
}

/**
 * Avviso unico quando stima e mercato sono lontani. Verificato due volte sui risultati veri delle stagioni 2024/25 e 2025/26
 * (circa 4.600 segnalazioni, quote di chiusura): gli esiti sono stati vicini al mercato e non alla stima, quindi uno scarto
 * non è un vantaggio e l'app non lo chiama value (vedi docs/ARCHITETTURA_v1.md, v1.21).
 */
export const GAP_NOTE = "Scarto ampio non vuol dire value: nelle ultime due stagioni, in casi così, i risultati hanno dato ragione al mercato.";

/** Confronto modello/mercato su una selezione: differenza di almeno 5 punti percentuali. */
function compare(label: string, model: number, market: number, odd: number | null): Insight | null {
  const d = model - market;
  if (Math.abs(d) < 0.05) return null;
  return { tone: "info", text: `${label}: stima ${P(model)}, mercato ${P(market)}${odd ? ` (quota media ${Q(odd)})` : ""}. Scarto ${d > 0 ? "+" : "−"}${Math.round(Math.abs(d) * 100)} punti.` };
}

const pointsLast = (list: Match[], team: number) =>
  list.reduce((s, m) => {
    const f = m.h === team ? m.fh! : m.fa!, a = m.h === team ? m.fa! : m.fh!;
    return s + (f > a ? 3 : f === a ? 1 : 0);
  }, 0);

export function matchInsights(m: Match, fc: Forecast | null, league: Match[], names: { h: string; a: string }, minuteLeagues?: Set<string>, meetings?: Match[]): Insight[] {
  const out: Insight[] = [];
  if (!fc) return [{ tone: "warn", text: "Pochi dati per una stima: servono più partite delle due squadre in questo campionato." }];

  // 1) modello contro mercato (quote medie dei bookmaker)
  const imp = implied(m.oh, m.od, m.oa);
  if (imp) {
    const c = [compare(`1 (${names.h})`, fc.home, imp.home, m.oh), compare("X (pareggio)", fc.draw, imp.draw, m.od), compare(`2 (${names.a})`, fc.away, imp.away, m.oa)].filter(Boolean) as Insight[];
    out.push(...c);
    if (!c.length) out.push({ tone: "info", text: "1X2: stima e mercato allineati, scarti sotto i 5 punti." });
  }
  if (m.oo && m.ou) {
    const s = 1 / m.oo + 1 / m.ou, pOver = 1 / m.oo / s;
    const c = compare("Over 2,5", fc.o25, pOver, m.oo) ?? compare("Under 2,5", 1 - fc.o25, 1 - pOver, m.ou);
    if (c) out.push(c);
  }
  if (out.some((x) => x.text.includes("Scarto "))) out.push({ tone: "warn", text: GAP_NOTE });
  if (!imp && !(m.oo && m.ou)) out.push({ tone: "info", text: "Quote non ancora disponibili. Per il confronto scrivi quelle di Betfair o Betflag qui sotto." });

  // 2) primo e secondo tempo
  const opts = { season: m.s, before: m.d };
  const hH = halfTeam(teamMatches(league, m.h, "home", opts), m.h), aA = halfTeam(teamMatches(league, m.a, "away", opts), m.a);
  if (hH.n >= 4 && aA.n >= 4) {
    const r1 = (hH.g1 / hH.n + aA.g1 / aA.n) / 2, r2 = (hH.g2 / hH.n + aA.g2 / aA.n) / 2;
    if (fc.ht05 >= 0.72 && r1 >= 0.7) out.push({ tone: "info", text: `La probabilità di gol nel 1° tempo è ${pp("del", fc.ht05)}. È arrivato in ${hH.g1} partite su ${hH.n} di ${names.h} in casa e in ${aA.g1} su ${aA.n} di ${names.a} fuori.` });
    else if (fc.ht05 <= 0.6 && r1 <= 0.6) out.push({ tone: "info", text: `Primo tempo bloccato: gol nel 1° tempo solo ${pp("nel", r1)} delle loro partite. Probabilità stimata ${P(fc.ht05)}.` });
    if (r2 - r1 >= 0.15) out.push({ tone: "info", text: `Ripresa più viva: gol nel 2° tempo ${pp("nel", r2)} delle loro partite, nel 1° tempo ${pp("nel", r1)}.` });
  }

  // 3) forma: ultime 5 partite nello stesso campionato
  const lastH = teamMatches(league, m.h, "all", { before: m.d, last: 5 }), lastA = teamMatches(league, m.a, "all", { before: m.d, last: 5 });
  if (lastH.length === 5 && lastA.length === 5) {
    const ph = pointsLast(lastH, m.h), pa = pointsLast(lastA, m.a);
    if (Math.abs(ph - pa) >= 6) {
      const [hot, cold, ptHot, ptCold] = ph > pa ? [names.h, names.a, ph, pa] : [names.a, names.h, pa, ph];
      out.push({ tone: "info", text: `Momento opposto: ${ptHot} punti nelle ultime 5 per ${hot}, ${ptCold} per ${cold}. La stima pesa tutta la stagione, non solo la forma.` });
    }
  }

  // 4) minuti dei gol (dove la fonte li ha)
  if (minuteLeagues && minuteLeagues.has(`${m.lg}|${m.s}`)) {
    const mh = minuteAgg(teamMatches(league, m.h, "all", opts), minuteLeagues), ma = minuteAgg(teamMatches(league, m.a, "all", opts), minuteLeagues);
    if (mh.n >= 5 && ma.n >= 5) {
      const late = (mh.after75 / mh.n + ma.after75 / ma.n) / 2, early = (mh.firstBy30 / mh.n + ma.firstBy30 / ma.n) / 2;
      if (late >= 0.6) out.push({ tone: "info", text: `Finali caldi: gol dopo il 75' ${pp("nel", mh.after75 / mh.n)} delle partite di ${names.h}, ${pp("nel", ma.after75 / ma.n)} di quelle di ${names.a}.` });
      if (early >= 0.6) out.push({ tone: "info", text: `Partenze sprint: primo gol entro il 30' ${pp("nel", early)} delle loro partite.` });
      if (late <= 0.3) out.push({ tone: "info", text: `Finali chiusi: gol dopo il 75' solo ${pp("nel", late)} delle loro partite.` });
    }
  }

  // 5) scontri diretti: solo schemi netti e con abbastanza precedenti
  if (meetings && meetings.length >= 4) {
    const x = h2hSummary(meetings, m.h), n = x.n;
    const draws = `${x.d} ${x.d === 1 ? "pareggio" : "pareggi"}`;
    if (n >= 5 && x.o25 / n >= 0.8) out.push({ tone: "info", text: `Precedenti ricchi di gol: Over 2,5 in ${x.o25} degli ultimi ${n} scontri diretti.` });
    else if (n >= 5 && x.o25 / n <= 0.2) out.push({ tone: "info", text: x.o25 ? `Precedenti chiusi: Over 2,5 solo in ${x.o25} degli ultimi ${n} scontri diretti.` : `Precedenti chiusi: nessun Over 2,5 negli ultimi ${n} scontri diretti.` });
    if (n >= 4 && x.l === 0 && x.w >= 2) out.push({ tone: "info", text: `${names.h} non perde da ${n} scontri diretti: ${x.w} vittorie, ${draws}.` });
    else if (n >= 4 && x.w === 0 && x.l >= 2) out.push({ tone: "info", text: `${names.a} non perde da ${n} scontri diretti: ${x.l} vittorie, ${draws}.` });
  }

  // 6) affidabilità del campione
  if (fc.sample.home < 5 || fc.sample.away < 5) {
    out.push({ tone: "warn", text: `Pochi dati: ${fc.sample.home} ${fc.sample.home === 1 ? "partita" : "partite"} in casa per ${names.h}, ${fc.sample.away} fuori per ${names.a}. Numeri da leggere con cautela.` });
  }
  return out.slice(0, 7);
}

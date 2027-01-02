// Che cosa sta guardando chi usa l'app: pagina, scheda, abito di Fulvio, giro e parere disponibili.
import { preGoals } from "../stats/implied";
import { localQuotes } from "../data/personal";
import { dayLong, dayToIso, isoToDay, relativeDay, todayDay } from "../data/dates";
import { currentSeasonOf, getStore, lateText, leagueName, teamName } from "../data/store";
import { MATCH_PARTS, matchTab } from "../data/matchTabs";
import { played } from "../data/types";
import { suggestedResult } from "../data/trades";
import { tradePL } from "../data/personal";
import { leagueAll, matchForecast } from "../stats/derived";
import { matchInsights } from "../stats/insights";
import { minuteLeagues } from "../stats/minutes";
import { h2h } from "../stats/team";
import type { Route } from "../ui/router";
import type { Outfit } from "./art";
import { disciplineNotes, homeNotes, leagueNotes, matchNotes, teamNotes, type Note } from "./notes";
import { getTrades } from "./prefs";
import { getLegs, report } from "../data/schedina";
import { getLayout } from "../data/layout";
import { tourFor } from "./tours";
import { isLeague } from "../data/competitions";

export interface View {
  key: string;
  page: string;
  label: string;
  /** abito a riposo e abito quando dice la sua */
  outfit: Outfit;
  talkOutfit: Outfit;
  tour: string | null;
  notes: () => Note[];
}

const TAB_NAMES = Object.fromEntries(MATCH_PARTS) as Record<string, string>;
const LEAGUE_TABS: Record<string, string> = { classifica: "Classifica", andamento: "Classifica nel tempo", gol: "Statistiche gol", tempi: "Gol e tempi", quote: "Movimenti quote", forma: "Forma", risultati: "Risultati", calendario: "Calendario" };

let mlCache: { matches: unknown; v: Set<string> } | null = null;
const mlSet = () => {
  const s = getStore();
  if (!mlCache || mlCache.matches !== s.matches) mlCache = { matches: s.matches, v: minuteLeagues(s.matches) };
  return mlCache.v;
};

export function viewOf(route: Route): View {
  const s = getStore();
  const page = route.path[0] ?? "";
  const tab = route.q.get("tab");
  const base = { page, tour: tourFor(page, tab) };
  if (page === "partita") {
    const m = s.byId.get(Number(route.path[1]));
    const t = matchTab(tab);
    if (!m) return { ...base, key: `match:${route.path[1]}`, label: "Partita", outfit: "kit", talkOutfit: "hoodie", notes: () => [] };
    return {
      ...base, key: `match:${m.id}:${t}`, label: `${teamName(m.h)} – ${teamName(m.a)} · ${TAB_NAMES[t]}`, outfit: "kit", talkOutfit: "hoodie",
      notes: () => {
        const league = leagueAll(m.lg), fc = matchForecast(m);
        const insights = !played(m) && (t === "sintesi" || t === "mercati") ? matchInsights(m, fc, league, { h: teamName(m.h), a: teamName(m.a) }, mlSet(), h2h(s.matches, m.h, m.a, m.d)) : [];
        return matchNotes(t, m, { league, all: s.matches, fc, goals: preGoals(m, fc, localQuotes(m.id)), insights, name: teamName });
      },
    };
  }
  if (page === "lega") {
    const code = route.path[1];
    const t = tab && LEAGUE_TABS[tab] ? tab : "classifica";
    const season = route.q.get("s") ?? currentSeasonOf(code);
    return {
      ...base, key: `league:${code}:${season}:${t}`, label: `${leagueName(code)} · ${LEAGUE_TABS[t]}`, outfit: "kit", talkOutfit: "hoodie",
      notes: () => {
        const list = s.byLeagueSeason.get(`${code}|${season}`) ?? [];
        const hist = s.seasons.filter((x) => x < season).map((x) => s.byLeagueSeason.get(`${code}|${x}`) ?? []).filter((l) => l.length);
        return leagueNotes(t, list, hist, teamName);
      },
    };
  }
  if (page === "squadra") {
    const id = Number(route.path[1]);
    const all = s.byTeam.get(id) ?? [];
    const seasons = [...new Set(all.map((m) => m.s))].sort().reverse();
    const season = route.q.get("s") && seasons.includes(route.q.get("s")!) ? route.q.get("s")! : seasons[0];
    return {
      ...base, key: `team:${id}:${season}`, label: teamName(id), outfit: "kit", talkOutfit: "hoodie",
      notes: () => {
        const inSeason = all.filter((m) => m.s === season);
        const lg = [...new Set(inSeason.map((m) => m.lg))].find((l) => isLeague(l)) ?? inSeason[0]?.lg;
        return teamNotes(id, inSeason.filter((m) => m.lg === lg), all.filter((m) => m.lg === lg && m.s < season), teamName);
      },
    };
  }
  if (page === "registro" || page === "personale") {
    return {
      ...base, key: page, label: page === "registro" ? "Trade" : "Andamento", outfit: "coach", talkOutfit: "coach",
      notes: () => {
        const tr = getTrades();
        if (!tr) return [{ tone: "info", text: "Fai l'accesso e apri Trade: ti dico com'è messa la giornata." }];
        return disciplineNotes(tr.list, tr.settings, dayToIso(todayDay()), toCloseCount(tr.list), timeOf).notes;
      },
    };
  }
  if (page === "schedina") {
    return {
      ...base, key: "schedina", label: "Schedina", outfit: "hoodie", talkOutfit: "hoodie",
      notes: () => {
        let stake: number | undefined;
        try { const v = JSON.parse(localStorage.getItem("ta.schedinaStake") ?? "5"); if (typeof v === "number") stake = v; } catch { /* importo non disponibile */ }
        return report(getLegs(), stake).notes.slice(0, 4);
      },
    };
  }
  if (page === "impostazioni") {
    return {
      ...base, key: "impostazioni", label: "Impostazioni", outfit: "coach", talkOutfit: "coach",
      notes: () => {
        const n = getLayout().hidden.length;
        return [n
          ? { tone: "info", text: `In panchina ${n === 1 ? "una sezione" : `${n} sezioni`}: con un tocco tornano in campo.` }
          : { tone: "info", text: "Tieni in campo solo quello che usi." }];
      },
    };
  }
  if (page === "dati") {
    return {
      ...base, key: "dati", label: "Stato dei dati", outfit: "kit", talkOutfit: "kit",
      notes: () => [
        { tone: "info", text: s.dataAt ? `${s.matches.length.toLocaleString("it-IT")} partite in archivio, dati del ${new Date(s.dataAt).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}.` : "Dati non ancora caricati." },
        ...(s.late.length ? [{ tone: "warn" as const, text: `${lateText(s.late)}: la fonte non ha risposto.` }] : []),
      ],
    };
  }
  // Partite del giorno
  const today = todayDay();
  const day = isoToDay(route.q.get("d") ?? "") ?? today;
  const rel = relativeDay(day, today);
  const label = /^(oggi|ieri|domani)$/i.test(rel) ? rel.toLowerCase() : dayLong(day);
  return {
    ...base, key: `home:${day}`, label: `Partite · ${dayLong(day)}`, outfit: "kit", talkOutfit: "hoodie",
    notes: () => homeNotes((s.byDay.get(day) ?? []).filter((m) => s.leagueByCode.has(m.lg)), label, leagueAll, matchForecast, teamName),
  };
}

/** Ordine nella giornata: calcio d'inizio della partita collegata, altrimenti il momento d'inserimento (come la control room). */
export const timeOf = (t: { mid?: number | null; id: number }) => (t.mid ? getStore().byId.get(t.mid)?.ko : null) ?? Math.floor(t.id / 60000);
export const toCloseCount = (list: Parameters<typeof suggestedResult>[0][]) => list.filter((t) => tradePL(t) === null && suggestedResult(t)).length;

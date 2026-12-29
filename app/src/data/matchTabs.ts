/** Schede della partita: cinque, tutte visibili sul telefono senza scorrere (1.40; prima erano sette). */
export const MATCH_TABS: [string, string][] = [
  ["sintesi", "Sintesi"], ["mercati", "Mercati"], ["simili", "Strategie"], ["squadre", "Squadre"], ["minuti", "Stadio"],
];
/** Dentro "Squadre": le tre schede di prima, con gli stessi indirizzi (?tab=statistiche, tempi, forma). */
export const TEAM_TABS: [string, string][] = [["statistiche", "Statistiche"], ["tempi", "Gol e tempi"], ["forma", "Forma"]];
/** Tutte le parti della partita con il loro nome (Impostazioni e capitano). */
export const MATCH_PARTS: [string, string][] = [
  ["sintesi", "Sintesi"], ["mercati", "Mercati"], ["simili", "Strategie"], ["statistiche", "Squadre · Statistiche"], ["tempi", "Squadre · Gol e tempi"], ["forma", "Squadre · Forma e classifica"], ["minuti", "Stadio e diretta"],
];
/** Nomi usati prima: i collegamenti salvati continuano a funzionare. */
const OLD: Record<string, string> = { panoramica: "sintesi", classifica: "forma", squadre: "statistiche" };
/** Parte aperta dall'indirizzo (?tab=…); se manca o non esiste, la Sintesi. */
export function matchTab(q: string | null): string {
  const t = q ? OLD[q] ?? q : "sintesi";
  return MATCH_PARTS.some(([k]) => k === t) ? t : "sintesi";
}
/** La scheda che la contiene. */
export const mainTab = (part: string) => (TEAM_TABS.some(([k]) => k === part) ? "squadre" : part);

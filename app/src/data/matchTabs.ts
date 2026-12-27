/** Schede della partita: l'essenziale nella Sintesi, il resto diviso per domanda. */
export const MATCH_TABS: [string, string][] = [
  ["sintesi", "Sintesi"], ["mercati", "Mercati"], ["simili", "Partite simili"], ["minuti", "Minuto per minuto"], ["statistiche", "Statistiche"], ["tempi", "Gol e tempi"], ["forma", "Forma e classifica"],
];
/** Nomi usati prima della 1.22: i collegamenti salvati continuano a funzionare. */
const OLD: Record<string, string> = { panoramica: "sintesi", classifica: "forma" };
/** Scheda aperta dall'indirizzo (?tab=…); se manca o non esiste, la Sintesi. */
export function matchTab(q: string | null): string {
  const t = q ? OLD[q] ?? q : "sintesi";
  return MATCH_TABS.some(([k]) => k === t) ? t : "sintesi";
}

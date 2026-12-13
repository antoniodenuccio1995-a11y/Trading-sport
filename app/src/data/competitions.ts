// Tipo di competizione di una partita: campionato, coppa nazionale o coppa europea.
// Il tipo arriva dal database (colonna `kind` di ta_leagues); per i dati pubblicati prima
// della colonna si ricava dal codice (le coppe europee hanno codici fissi).
import { getStore } from "./store";

export type CompKind = "league" | "cup" | "europe";

/** Codici delle coppe europee (Champions, Europa League, Conference League). */
export const EUROPE_CODES = new Set(["CL", "EL", "ECL"]);
/** Codici previsti per le coppe nazionali (attive quando il database le accende). */
export const CUP_CODES = new Set(["CI", "FAC", "LC", "CDR", "DFB", "CDF", "KNVB", "TDP"]);

export const KIND_LABEL: Record<CompKind, string> = {
  league: "Campionato", cup: "Coppa nazionale", europe: "Coppa europea",
};

/** Nome breve per le etichette strette (telefono). */
const SHORT: Record<string, string> = {
  I1: "Serie A", I2: "Serie B", CL: "Champions", EL: "Europa L.", ECL: "Conference",
  E0: "Premier", E1: "Championship", E2: "League One", SP1: "Liga", SP2: "Segunda",
  F1: "Ligue 1", F2: "Ligue 2", D1: "Bundesliga", D2: "2. Bundesliga", N1: "Eredivisie",
  P1: "Primeira", DNK: "Superliga", ROU: "SuperLiga", CRO: "HNL",
  CI: "Coppa Italia", FAC: "FA Cup", LC: "Carabao Cup", CDR: "Copa del Rey", DFB: "DFB-Pokal",
  CDF: "Coupe de France", KNVB: "KNVB Beker", TDP: "Taça",
};

export function compKind(code: string): CompKind {
  const k = getStore().leagueByCode.get(code)?.kind;
  if (k === "league" || k === "cup" || k === "europe") return k;
  return EUROPE_CODES.has(code) ? "europe" : CUP_CODES.has(code) ? "cup" : "league";
}

/** È un campionato (con classifica): esclude coppe nazionali ed europee. */
export const isLeague = (code: string) => compKind(code) === "league";

export const compShort = (code: string) => SHORT[code] ?? getStore().leagueByCode.get(code)?.name ?? code;

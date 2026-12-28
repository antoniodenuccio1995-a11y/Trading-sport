export interface League {
  code: string; name: string; country: string; countryName: string; tier: number; sort: number;
  /** campionato, coppa nazionale o coppa europea (assente nei dati pubblicati prima della 1.20) */
  kind?: "league" | "cup" | "europe";
}
export interface Team { id: number; country: string; name: string; status: string; logo?: string | null }

/** Una partita. Valori assenti = null. */
export interface Match {
  i: number;            // posizione nell'archivio in memoria (ordinato per data)
  id: number;
  lg: string;           // codice campionato
  s: string;            // stagione '2026/27'
  d: number;            // giorno (giorni dal 1/1/1970)
  ko: number | null;    // calcio d'inizio UTC in minuti dal 1/1/1970
  h: number; a: number; // id squadre
  fh: number | null; fa: number | null; hh: number | null; ha: number | null;
  shh: number | null; sha: number | null; soh: number | null; soa: number | null;
  coh: number | null; coa: number | null; yeh: number | null; yea: number | null;
  reh: number | null; rea: number | null;
  oh: number | null; od: number | null; oa: number | null; oo: number | null; ou: number | null;
  ch: number | null; cd: number | null; ca: number | null; co: number | null; cu: number | null;
  bh: number | null; bd: number | null; ba: number | null;
  /** Pinnacle, solo come prezzo di riferimento: al momento del file (apertura) e di chiusura. 1X2 e Over/Under 2,5. */
  ph?: number | null; pd?: number | null; pa?: number | null; po?: number | null; pu?: number | null;
  pch?: number | null; pcd?: number | null; pca?: number | null; pco?: number | null; pcu?: number | null;
  /** minuti dei gol in ordine ("12,49,93"; "" = 0-0), solo dove la fonte li dà; con la squadra se nota ("5h,27a": h casa, a ospite) */
  gm?: string | null;
  /** marcatori nello stesso ordine dei minuti, separati da "|" (dove la fonte li dà) */
  gb?: string | null;
}

/** Istantanea colonnare di una stagione (prodotta da ta_snapshot). */
export interface SeasonSnapshot {
  v: number; season: string; n: number; updatedAt: string;
  [col: string]: unknown;
}
export interface RefSnapshot {
  v: number; leagues: League[]; teams: ([number, string, string, string] | [number, string, string, string, string | null])[];
}
export interface Manifest {
  v: number; generatedAt: string; ref: { path: string };
  seasons: { season: string; path: string; n: number; updatedAt: string }[];
}

export const played = (m: Match) => m.fh !== null && m.fa !== null;

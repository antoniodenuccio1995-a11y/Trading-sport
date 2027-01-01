// Quote di oggi di una partita per le schede che le usano (Sintesi, Partite simili): la più recente
// tra quella scaricata e quella scritta nella scheda Mercati, quota per quota.
import { useEffect, useMemo, useState } from "preact/hooks";
import { currentOdds, syncSeen, withCurrentOdds, type CurrentOdds, type Seen } from "../../data/currentOdds";
import { oddsHistory, type OddsSnap } from "../../data/odds";
import { QUOTES_EVENT, localQuotes, mergeSnaps, remoteQuotes, type MatchQuotes } from "../../data/personal";
import { played, type Match } from "../../data/types";
import { useStore } from "./common";

/** Bozza di prima della 1.31 senza ora: vale da adesso (era stata scritta apposta). */
export function readQuotes(id: number): MatchQuotes {
  const q = localQuotes(id);
  if (q.draft && q.draftT === undefined && Object.values(q.draft).some((x) => x?.b || x?.l)) {
    q.draftT = Date.now();
    try { localStorage.setItem(`ta.quotes.${id}`, JSON.stringify(q)); } catch { /* memoria piena */ }
  }
  return q;
}

/** Da quando vale ogni quota scaricata: subito quello che ricorda il dispositivo, poi l'ora vera dello storico. */
export function useSeen(m: Match): Seen {
  const s = useStore(), at = s.generatedAt ? Date.parse(s.generatedAt) : Date.now();
  const [hist, setHist] = useState<{ id: number; rows: OddsSnap[] } | null>(null);
  useEffect(() => {
    if (played(m)) return;
    let alive = true;
    oddsHistory(m.id).then((rows) => { if (alive) setHist({ id: m.id, rows }); }).catch(() => { /* senza rete resta l'ora del dispositivo */ });
    return () => { alive = false; };
  }, [m.id]);
  return useMemo(() => syncSeen(m, at, hist?.id === m.id ? hist.rows : []), [m, at, hist]);
}

export function useCurrentOdds(m: Match): { m: Match; odds: CurrentOdds; q: MatchQuotes } {
  const seen = useSeen(m);
  const [q, setQ] = useState<MatchQuotes>(() => readQuotes(m.id));
  useEffect(() => {
    setQ(readQuotes(m.id));
    if (played(m)) return;
    remoteQuotes(m.id).then((snaps) => { if (snaps && snaps.length) setQ((d) => ({ ...d, snaps: mergeSnaps(d.snaps, snaps) })); });
  }, [m.id]);
  // quote scritte nella scheda Mercati: valgono subito anche qui, senza ricaricare la pagina
  useEffect(() => {
    const on = (e: Event) => { if ((e as CustomEvent<number>).detail === m.id) setQ(readQuotes(m.id)); };
    window.addEventListener(QUOTES_EVENT, on);
    return () => window.removeEventListener(QUOTES_EVENT, on);
  }, [m.id]);
  return useMemo(() => { const odds = currentOdds(m, q, seen); return { m: withCurrentOdds(m, odds), odds, q }; }, [m, q, seen]);
}

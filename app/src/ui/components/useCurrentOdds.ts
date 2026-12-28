// Quote di oggi di una partita per le schede che le usano (Sintesi, Partite simili): la più recente
// tra quella scaricata e quella scritta nella scheda Mercati, quota per quota.
import { useEffect, useMemo, useState } from "preact/hooks";
import { currentOdds, updateSeen, withCurrentOdds, type CurrentOdds, type Seen } from "../../data/currentOdds";
import { localQuotes, mergeSnaps, remoteQuotes, type MatchQuotes } from "../../data/personal";
import { played, type Match } from "../../data/types";
import { useStore } from "./common";

const seenKey = (id: number) => `ta.quoteseen.${id}`;
export function readSeen(id: number): Seen { try { return JSON.parse(localStorage.getItem(seenKey(id)) ?? "{}") ?? {}; } catch { return {}; } }

/** Bozza di prima della 1.31 senza ora: vale da adesso (era stata scritta apposta). */
export function readQuotes(id: number): MatchQuotes {
  const q = localQuotes(id);
  if (q.draft && q.draftT === undefined && Object.values(q.draft).some((x) => x?.b || x?.l)) {
    q.draftT = Date.now();
    try { localStorage.setItem(`ta.quotes.${id}`, JSON.stringify(q)); } catch { /* memoria piena */ }
  }
  return q;
}

/** Ricorda da quando ogni quota scaricata ha il suo valore (at = ora dei dati pubblicati). */
export function syncSeen(m: Match, at: number): Seen {
  const old = readSeen(m.id), next = updateSeen(m, old, at);
  if (JSON.stringify(next) !== JSON.stringify(old)) try { localStorage.setItem(seenKey(m.id), JSON.stringify(next)); } catch { /* memoria piena */ }
  return next;
}

export function useCurrentOdds(m: Match): { m: Match; odds: CurrentOdds } {
  const s = useStore();
  const [q, setQ] = useState<MatchQuotes>(() => readQuotes(m.id));
  useEffect(() => {
    setQ(readQuotes(m.id));
    if (played(m)) return;
    remoteQuotes(m.id).then((snaps) => { if (snaps && snaps.length) setQ((d) => ({ ...d, snaps: mergeSnaps(d.snaps, snaps) })); });
  }, [m.id]);
  const at = s.generatedAt ? Date.parse(s.generatedAt) : Date.now();
  const seen = useMemo(() => syncSeen(m, at), [m, at]);
  return useMemo(() => { const odds = currentOdds(m, q, seen); return { m: withCurrentOdds(m, odds), odds }; }, [m, q, seen]);
}

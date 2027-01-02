// Il registro letto fuori dalla pagina Registro (Partite, In diretta, Mercati): una copia sola, condivisa con Rigio (1.38).
import { useEffect, useState } from "preact/hooks";
import { getTrades, onTrades, publishTrades, type TradesSnapshot } from "../../assistant/prefs";
import { hasStoredSession, tradePL, type Trade } from "../../data/personal";
import { TradeConflict, enrich, loadTrades, saveTrade } from "../../data/trades";
import { useOnReturn } from "./session";

/** Aperto = senza risultato e non rimborsato. */
export const isOpen = (t: Trade) => tradePL(t) === null && t.res !== "void";
const FRESH = 60000;

/** Rilegge il registro dall'account e lo mette a disposizione di tutte le pagine; null se non c'è accesso o rete. */
export async function refreshTrades(maxAge = 0): Promise<TradesSnapshot | null> {
  if (!hasStoredSession()) return null;
  const now = getTrades();
  if (now && maxAge && Date.now() - now.at < maxAge) return now;
  try { const r = await loadTrades(); publishTrades(r.trades.map(enrich), r.settings, r.trials); } catch { return now; }
  return getTrades();
}

export function useMyTrades(): { snap: TradesSnapshot | null; load: () => Promise<TradesSnapshot | null>; save: (t: Trade) => Promise<Trade> } {
  const [snap, setSnap] = useState<TradesSnapshot | null>(getTrades);
  useEffect(() => onTrades(() => setSnap(getTrades())), []);
  useEffect(() => { void refreshTrades(FRESH); }, []);
  useOnReturn(() => { void refreshTrades(); });
  /** Salva; se non riesce lancia l'errore (chi chiama lo mostra). */
  const save = async (t: Trade) => {
    try {
      const v = await saveTrade(t), s = getTrades();
      if (s) publishTrades([...s.list.filter((x) => x.id !== v.id), v], s.settings);
      else await refreshTrades();
      return v;
    } catch (e) { if (e instanceof TradeConflict) void refreshTrades(); throw e; }
  };
  return { snap, load: () => refreshTrades(FRESH), save };
}

import { useEffect, useState } from "preact/hooks";
import { SECTIONS, useLayout, type PageKey } from "../../data/layout";

/** Nomi corti per i pulsanti (gli altri usano il nome della sezione). */
const SHORT: Record<string, string> = {
  "partita.procontro": "Pro e contro", "partita.simstrategie": "Tutte le strategie", "partita.punti": "Punti chiave", "partita.profili": "Profilo", "partita.movimenti": "Movimenti quota", "partita.poisson": "Probabilità",
  "partita.risultati": "Risultati esatti", "partita.quote": "Quote", "partita.tuttimercati": "Tutti i mercati", "partita.mercato": "Confronta le tue quote",
  "partita.live": "Probabilità", "partita.reazione": "Come reagiscono", "partita.tempimodello": "Stima", "partita.tempisquadre": "Le due squadre", "partita.incrocio": "Incrocio",
  "partita.ultime": "Ultime 10", "partita.posizione": "Posizione", "partita.categoria": "Stagioni passate", "partita.classifica": "Classifica",
  "partita.confronto": "Confronto", "partita.scala": "Over", "partita.sede": "Casa / trasferta", "partita.storico": "Storico", "partita.periodo": "Tutte le partite",
  "squadra.profilo": "Profilo", "squadra.prossime": "Prossime", "squadra.esatti": "Risultati esatti", "squadra.posizione": "Posizione",
  "squadra.storico": "Storico", "squadra.risultati": "Risultati", "squadra.categoria": "Categorie", "squadra.stagioni": "Stagioni",
  "partita.simconfronto": "Campionato, casa e trasferta", "partita.simminuti": "Gol per minuti", "partita.precedenti": "Tutti i precedenti",
  "partita.minuti": "Minuti dei gol",
};
/** Nome corto di una sezione (pulsanti "Vai a" e riquadri spenti in fondo alla pagina). */
export const shortName = (cid: string) => SHORT[cid] ?? SECTIONS.find((s) => s.cid === cid)!.label;
export const find = (cid: string) => document.querySelector<HTMLElement>(".content [data-cid='" + cid + "']");

/** Porta alla sezione; false se in questa pagina non c'è. */
export function jump(cid: string): boolean {
  const el = find(cid), calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  el?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  return !!el;
}

/** Indice delle pagine lunghe: un tocco porta alla sezione. Mostra solo le sezioni presenti (non quelle nascoste). */
export function SectionJump({ page, tab }: { page: PageKey; tab?: string }) {
  useLayout();
  const [have, setHave] = useState("");
  useEffect(() => {
    // si legge dalla pagina già disegnata: alcune sezioni compaiono solo se ci sono i dati
    const t = requestAnimationFrame(() => {
      const list = SECTIONS.filter((s) => s.page === page && (!tab || s.tab === tab)).map((s) => ({ cid: s.cid, y: find(s.cid)?.getBoundingClientRect().top }));
      setHave(list.filter((x) => x.y !== undefined).sort((a, b) => a.y! - b.y!).map((x) => x.cid).join());
    });
    return () => cancelAnimationFrame(t);
  });
  const list = have ? have.split(",") : [];
  if (list.length < 3) return null;
  return (
    <nav class="jump" aria-label="Vai a una sezione">
      <span class="jump-l">Vai a</span>
      {list.map((cid) => <button key={cid} type="button" class="chip" onClick={() => jump(cid)}>{shortName(cid)}</button>)}
    </nav>
  );
}

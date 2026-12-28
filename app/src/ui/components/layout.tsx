// Nascondere le sezioni sul posto e ritrovarle: tasto nell'intestazione, riga in fondo alla pagina, "Annulla".
import { useEffect, useState } from "preact/hooks";
import { matchTab } from "../../data/matchTabs";
import { hiddenIn, lastHidden, sectionDef, setHidden, useLayout, type PageKey } from "../../data/layout";

/** Occhio barrato (icona a linea). */
export function EyeOff({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M3 3l18 18" />
      <path d="M10.6 5.1A9.9 9.9 0 0 1 12 5c5 0 8.6 4.1 9.7 6.2a1.7 1.7 0 0 1 0 1.6 15 15 0 0 1-2.6 3.4" />
      <path d="M6.6 6.6C4.4 8 3 10.2 2.3 11.2a1.7 1.7 0 0 0 0 1.6C3.4 14.9 7 19 12 19a9.6 9.6 0 0 0 5.4-1.6" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </svg>
  );
}

/** Il tasto "nascondi" nell'intestazione di una sezione (solo per le sezioni dell'elenco "Cosa vedere"). */
export function HideButton({ cid }: { cid: string }) {
  const def = sectionDef(cid);
  if (!def) return null;
  return (
    <button type="button" class="card-hide" aria-label={`Nascondi ${def.label}`} title="Nascondi questa sezione (la ritrovi in fondo alla pagina o in Impostazioni)"
      onClick={() => setHidden(cid, true)}><EyeOff /></button>
  );
}

/** La riga in fondo alla pagina aperta (partite, partita con la sua scheda, campionato, squadra). */
export function PageHidden({ route }: { route: { path: string[]; q: URLSearchParams } }) {
  const p = route.path[0] ?? "";
  if (p === "") return <HiddenNote page="home" />;
  if (p === "partita") return <HiddenNote page="partita" tab={matchTab(route.q.get("tab"))} />;
  if (p === "lega") return <HiddenNote page="lega" tab={route.q.get("tab") ?? "classifica"} />;
  if (p === "squadra") return <HiddenNote page="squadra" />;
  return null;
}

const UNDO_MS = 6000;
/**
 * In fondo alla pagina: quante sezioni sono nascoste, con "Mostra" e "Personalizza", così non si perdono mai.
 * Appena si nasconde qualcosa compare anche "Annulla" per qualche secondo.
 */
export function HiddenNote({ page, tab }: { page: PageKey; tab?: string }) {
  useLayout();
  const list = hiddenIn(page, tab);
  const l = lastHidden();
  const def = l ? sectionDef(l.cid) : null;
  const fresh = !!l && !!def && def.page === page && (tab === undefined || def.tab === tab) && Date.now() - l.at < UNDO_MS && list.some((s) => s.cid === l.cid);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!fresh) return;
    const t = setTimeout(() => tick((x) => x + 1), UNDO_MS - (Date.now() - l!.at) + 50);
    return () => clearTimeout(t);
  }, [fresh, l?.at]);
  if (!list.length) return null;
  const show = () => { for (const s of list) setHidden(s.cid, false); };
  return (
    <>
      <div class="hidden-note" role="status">
        <EyeOff size={16} />
        <span class="hn-text">{list.length === 1 ? `1 sezione nascosta: ${list[0].label}` : `${list.length} sezioni nascoste`}</span>
        <span class="hn-actions">
          <button type="button" class="btn" onClick={show}>{list.length === 1 ? "Mostra" : "Mostra tutte"}</button>
          <a class="btn" href="#/impostazioni?tab=vedere">Personalizza</a>
        </span>
      </div>
      {fresh && (
        <div class="hide-toast" role="status">
          <span>Nascosta: <b>{def!.label}</b></span>
          <button type="button" class="btn" onClick={() => setHidden(l!.cid, false)}>Annulla</button>
        </div>
      )}
    </>
  );
}

// Nascondere le sezioni sul posto e ritrovarle: tasto nell'intestazione, riga in fondo alla pagina, "Annulla".
// Dalla 1.40, nella vista semplice, in fondo ci sono anche i riquadri spenti in partenza: uno per uno o tutti insieme.
import { useEffect, useState } from "preact/hooks";
import { matchTab } from "../../data/matchTabs";
import { extraIn, hasExtra, hiddenIn, lastHidden, mineIn, sectionDef, setFull, setHidden, useLayout, type PageKey, type SectionDef } from "../../data/layout";
import { matchById } from "../../data/store";
import { played } from "../../data/types";
import { jump, shortName } from "./SectionJump";
import { usePref } from "./common";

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
  if (p === "partita") {
    const tab = matchTab(route.q.get("tab")), m = matchById(Number(route.path[1]));
    // i punti chiave ci sono solo prima della partita
    return m ? <HiddenNote key={tab} page="partita" tab={tab} skip={played(m) ? ["partita.punti"] : undefined} /> : null;
  }
  if (p === "lega") { const tab = route.q.get("tab") ?? "classifica"; return <HiddenNote key={tab} page="lega" tab={tab} />; }
  if (p === "squadra") return <HiddenNote page="squadra" />;
  return null;
}

const UNDO_MS = 6000;
/**
 * In fondo alla pagina: quante sezioni hai nascosto, con "Mostra" e "Personalizza", così non si perdono mai.
 * Appena si nasconde qualcosa compare anche "Annulla" per qualche secondo.
 */
export function HiddenNote({ page, tab, skip }: { page: PageKey; tab?: string; skip?: string[] }) {
  const { full } = useLayout();
  const list = mineIn(page, tab), extra = extraIn(page, tab).filter((s) => !skip?.includes(s.cid));
  const l = lastHidden();
  const def = l ? sectionDef(l.cid) : null;
  const fresh = !!l && !!def && def.page === page && (tab === undefined || def.tab === tab) && Date.now() - l.at < UNDO_MS && hiddenIn(page, tab).some((s) => s.cid === l.cid);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!fresh) return;
    const t = setTimeout(() => tick((x) => x + 1), UNDO_MS - (Date.now() - l!.at) + 50);
    return () => clearTimeout(t);
  }, [fresh, l?.at]);
  const show = () => { for (const s of list) setHidden(s.cid, false); };
  return (
    <>
      {extra.length > 0 && <MoreNumbers list={extra} />}
      {full && hasExtra(page, tab) && <p class="more-back"><button type="button" class="link-btn" onClick={() => { setFull(false); scrollTo(0, 0); }}>Torna alla vista semplice</button></p>}
      {list.length > 0 && (
        <div class="hidden-note" role="status">
          <EyeOff size={16} />
          <span class="hn-text">{list.length === 1 ? `1 sezione nascosta: ${list[0].label}` : `${list.length} sezioni nascoste`}</span>
          <span class="hn-actions">
            <button type="button" class="btn" onClick={show}>{list.length === 1 ? "Mostra" : "Mostra tutte"}</button>
            <a class="btn" href="#/impostazioni?tab=vedere">Personalizza</a>
          </span>
        </div>
      )}
      {fresh && (
        <div class="hide-toast" role="status">
          <span>Nascosta: <b>{def!.label}</b></span>
          <button type="button" class="btn" onClick={() => setHidden(l!.cid, false)}>Annulla</button>
        </div>
      )}
    </>
  );
}

/** In "Statistiche" alcuni riquadri ci sono solo nella vista a grafico o solo in quella a tabella. */
const STATS_VIEW: Record<string, "chart" | "table"> = { "partita.scala": "chart", "partita.segnali": "chart", "partita.storico": "table", "partita.periodo": "table" };
/** Vista semplice: i riquadri spenti in partenza. Un tocco ne apre uno (e resta aperto), il tasto li apre tutti, ovunque. */
function MoreNumbers({ list }: { list: SectionDef[] }) {
  const [none, setNone] = useState("");
  const [, setView] = usePref<"chart" | "table">("stats.view", "chart");
  const open = (cid: string) => {
    setNone("");
    if (STATS_VIEW[cid]) setView(STATS_VIEW[cid]);
    setHidden(cid, false);
    setTimeout(() => { if (!jump(cid)) setNone(shortName(cid)); }, 120);
  };
  return (
    <section class="more-nums" aria-label="Altri numeri">
      <h2>Altri numeri</h2>
      <div class="mn-list">{list.map((s) => <button key={s.cid} type="button" class="chip add" data-open={s.cid} title={s.label} onClick={() => open(s.cid)}>{shortName(s.cid)}</button>)}</div>
      {none && <p class="muted" role="status">{none}: qui non ci sono dati.</p>}
      <button type="button" class="btn mn-all" onClick={() => setFull(true)}>Vedi tutti i numeri</button>
    </section>
  );
}

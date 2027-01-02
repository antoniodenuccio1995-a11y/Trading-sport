// Tasto Indietro (telefono e browser): tornando a una pagina la si ritrova dove la si era lasciata,
// e con il menu o un modulo aperti Indietro chiude quelli, non la pagina.
// La posizione sta nella voce della cronologia (history.state.y); un pezzo aperto sopra la pagina
// (menu, modulo) è una voce in più con lo stesso indirizzo (history.state.layer).
import { useLayoutEffect, useRef } from "preact/hooks";

interface State { y?: number; layer?: number }
const state = (): State => { try { return (history.state as State | null) ?? {}; } catch { return {}; } };
const put = (s: State) => { try { history.replaceState({ ...state(), ...s }, ""); } catch { /* troppe scritture (Safari): si riprova al prossimo scorrimento */ } };

const layers: { id: number; close: () => void }[] = [];
let lastId = 0, leaving = 0;

/** Chiude i pezzi aperti sopra la voce in cui siamo arrivati. */
function closeAbove() {
  const id = state().layer;
  while (layers.length && layers[layers.length - 1].id !== id) layers.pop()!.close();
}

/** Da chiamare una volta, prima di disegnare l'app. */
export function setupHistory() {
  try { history.scrollRestoration = "manual"; } catch { /* browser vecchio: fa da sé */ }
  lastId = Date.now();
  if (state().layer) history.back(); // pagina ricaricata con un modulo aperto: si torna alla voce della pagina

  let timer = 0, run = 0;
  const save = () => { clearTimeout(timer); timer = 0; const y = Math.round(scrollY); if (y !== (state().y ?? 0)) put({ y }); };
  addEventListener("scroll", () => { if (!timer) timer = window.setTimeout(save, 150); }, { passive: true });
  addEventListener("click", save, true);
  for (const k of ["wheel", "touchstart", "keydown"]) addEventListener(k, () => { run++; }, { passive: true }); // chi scorre comanda

  addEventListener("popstate", () => {
    closeAbove();
    if (state().layer && !layers.length) history.back(); // voce di un modulo già chiuso: si salta
  });
  addEventListener("hashchange", () => {
    clearTimeout(timer); timer = 0;
    closeAbove();
    const y = state().y ?? 0, me = ++run;
    scrollTo(0, 0);
    if (!y) return;
    // la pagina si riempie in più passaggi: si insiste finché la posizione regge (al massimo un secondo e mezzo)
    let held = 0, left = 90;
    const step = () => {
      if (me !== run) return;
      if (Math.abs(scrollY - y) <= 1) held++; else { held = 0; scrollTo(0, y); }
      if (held < 5 && --left > 0) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

/** Mentre `open` è vero, Indietro chiama `close` invece di cambiare pagina. */
export function useLayer(open: boolean, close: () => void) {
  const fn = useRef(close);
  fn.current = close;
  useLayoutEffect(() => {
    if (!open) return;
    const id = ++lastId, s = { layer: id, y: Math.round(scrollY) };
    layers.push({ id, close: () => fn.current() });
    try {
      // un modulo al posto di un altro: si riusa la stessa voce
      if (leaving) { clearTimeout(leaving); leaving = 0; history.replaceState(s, ""); } else history.pushState(s, "");
    } catch { /* senza cronologia Indietro resta quello del browser */ }
    return () => {
      const i = layers.findIndex((l) => l.id === id);
      if (i < 0) return; // già chiuso da Indietro o da un cambio di pagina
      layers.splice(i, 1);
      leaving = window.setTimeout(() => { leaving = 0; if (state().layer === id) history.back(); }, 0);
    };
  }, [open]);
}

/** Schede della stessa pagina: si cambia scheda senza aggiungere un passo a Indietro. */
export function replaceLink(e: MouseEvent) {
  if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; // nuova scheda del browser
  e.preventDefault();
  location.replace((e.currentTarget as HTMLAnchorElement).getAttribute("href")!);
}

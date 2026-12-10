// Chi vede l'area creatore: solo l'account presente in ta_admins (controllo fatto dal database).
// La risposta resta in memoria nel browser, così la voce di menu compare subito alle aperture successive.
import { useEffect, useState } from "preact/hooks";
import { hasStoredSession, supa } from "../data/personal";

const KEY = "ta.creator", EVT = "ta-creator";

export function cachedAdmin(): boolean {
  try { return localStorage.getItem(KEY) === "1"; } catch { return false; }
}
function remember(v: boolean) {
  const was = cachedAdmin();
  try { if (v) localStorage.setItem(KEY, "1"); else localStorage.removeItem(KEY); } catch { /* memoria non disponibile */ }
  if (was !== v) dispatchEvent(new Event(EVT));
}

/** Chiede al database se l'account collegato è il creatore. Senza rete tiene l'ultima risposta. */
export async function checkAdmin(): Promise<boolean> {
  if (!hasStoredSession()) { remember(false); return false; }
  const sb = await supa();
  const { data: s } = await sb.auth.getSession();
  if (!s.session) { remember(false); return false; }
  const { data, error } = await sb.rpc("ta_is_admin");
  if (error) return cachedAdmin();
  remember(data === true);
  return data === true;
}

/** true se mostrare la voce "Area creatore" nel menu. */
export function useIsAdmin(): boolean {
  const [v, setV] = useState(cachedAdmin());
  useEffect(() => {
    let alive = true, had: boolean | null = null;
    const sync = () => setV(cachedAdmin());
    const run = () => {
      const has = hasStoredSession();
      if (has === had) return;
      had = has;
      if (!has) { remember(false); return; }
      checkAdmin().then((x) => { if (alive) setV(x); }).catch(() => {});
    };
    run();
    addEventListener("hashchange", run);
    addEventListener(EVT, sync);
    return () => { alive = false; removeEventListener("hashchange", run); removeEventListener(EVT, sync); };
  }, []);
  return v;
}

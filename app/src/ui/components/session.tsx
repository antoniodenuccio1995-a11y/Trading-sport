// Sessione Supabase condivisa e modulo di accesso.
import type { Session } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "preact/hooks";
import { getSession, hasStoredSession, supa } from "../../data/personal";
import { syncMyRules } from "../../data/myRules";
import { Card } from "./common";

/** undefined = controllo in corso, null = non hai fatto l'accesso. */
export function useSession(): Session | null | undefined {
  const [session, setSession] = useState<Session | null | undefined>(hasStoredSession() ? undefined : null);
  useEffect(() => {
    let unsub = () => {};
    getSession().then(setSession).catch(() => setSession(null));
    let gone = false;
    supa().then((sb) => { if (gone) return; const { data } = sb.auth.onAuthStateChange((_e, s) => setSession(s)); unsub = () => data.subscription.unsubscribe(); }).catch(() => {});
    return () => { gone = true; unsub(); };
  }, []);
  return session;
}

/** Quando l'app torna in primo piano dopo almeno 20 secondi (telefono e PC aperti insieme). */
export function useOnReturn(fn: () => void) {
  const cb = useRef(fn); cb.current = fn;
  useEffect(() => {
    let left = 0;
    const on = () => { if (document.visibilityState === "hidden") left = Date.now(); else if (left && Date.now() - left > 20000) { left = 0; cb.current(); } };
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
}

export function Login({ title = "Accedi" }: { title?: string }) {
  const [email, setEmail] = useState(""), [pw, setPw] = useState(""), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  const act = async () => {
    setBusy(true); setMsg("");
    try {
      const { error } = await (await supa()).auth.signInWithPassword({ email, password: pw });
      if (error) throw new Error(error.message === "Invalid login credentials" ? "Email o password non corretti." : error.message);
      void syncMyRules();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Card title={title} tour="login">
      <form class="row" style="max-width:520px" onSubmit={(e) => { e.preventDefault(); void act(); }}>
        <input class="input" type="email" autocomplete="email" required placeholder="Email" value={email} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} />
        <input class="input" type="password" autocomplete="current-password" placeholder="Password" value={pw} onInput={(e) => setPw((e.target as HTMLInputElement).value)} />
        <button class="btn primary" disabled={busy || !email || pw.length < 6}>Accedi</button>
      </form>
      {msg && <p class="note" role="status">{msg}</p>}
      <p class="note">Le statistiche sono libere. L'accesso serve solo per i tuoi dati, leggibili solo dal tuo account. Per ora entra solo chi ha già un account.</p>
    </Card>
  );
}


// Ingresso dell'area creatore: accesso, controllo del database, poi la pagina (caricata a parte, solo per il creatore).
import type { FunctionComponent } from "preact";
import { useEffect, useState } from "preact/hooks";
import { checkAdmin } from "../../admin/access";
import { Card } from "../components/common";
import { Login, useSession } from "../components/session";

export function CreatorGate() {
  const session = useSession();
  const [ok, setOk] = useState<boolean | null>(null);
  const [Page, setPage] = useState<FunctionComponent | null>(null);
  useEffect(() => {
    if (!session) { setOk(null); return; }
    checkAdmin().then(setOk).catch(() => setOk(false));
  }, [session?.user.id]);
  useEffect(() => {
    if (ok && !Page) import("./Creator").then((m) => setPage(() => m.Creator)).catch(() => setOk(false));
  }, [ok]);
  const head = <div class="page-head"><h1>Area creatore</h1><span class="sub">Abbonati, incassi, nuovi e persi.</span></div>;
  if (session === undefined) return <>{head}<Card><p class="empty">Controllo dell'accesso…</p></Card></>;
  if (session === null) return <>{head}<Login title="Accedi con l'account del creatore" /></>;
  if (ok === false) return <>{head}<Card><p class="empty">Pagina riservata al creatore dell'app.</p></Card></>;
  if (!ok || !Page) return <>{head}<Card><p class="empty">Caricamento…</p></Card></>;
  return <Page />;
}

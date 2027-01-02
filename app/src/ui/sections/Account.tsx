// Il tuo account, in Impostazioni: uscita, copia e ripristino, dati salvati, stato dei dati e (solo per il creatore) la sua area.
import { useEffect, useState } from "preact/hooks";
import { clearLocalPersonal, loadPersonal, supa, type UserRow } from "../../data/personal";
import { forgetTrades } from "../../assistant/prefs";
import { forgetAccountLayout } from "../../data/layout";
import { RULE_KIND, syncMyRules } from "../../data/myRules";
import { Card } from "../components/common";
import { useIsAdmin } from "../../admin/access";
import { Login, useSession } from "../components/session";
import { DataCopy } from "./DataCopy";

export function Account() {
  const session = useSession(), admin = useIsAdmin();
  const [leaving, setLeaving] = useState(false);
  return (
    <>
      {session === undefined ? <Card><p class="empty">Controllo dell'accesso…</p></Card> : session === null ? <Login /> : (
        <Card title="Il tuo account" right={<button class="btn" type="button" aria-expanded={leaving} onClick={() => setLeaving(!leaving)}>Esci</button>}>
          <p class="acc-mail">{session.user.email}</p>
        </Card>
      )}
      {session && leaving && <SignOut onDone={() => setLeaving(false)} />}
      {session && <Saved />}
      <Card flush>
        <a class="sy-row acc-link" href="#/dati"><span>Stato dei dati<small class="muted">Campionati, fonti e ultimo aggiornamento</small></span><span class="sy-go" aria-hidden="true">›</span></a>
        {admin && <a class="sy-row acc-link" href="#/creatore"><span>Area creatore<small class="muted">Solo per te</small></span><span class="sy-go" aria-hidden="true">›</span></a>}
      </Card>
    </>
  );
}

/** Uscita dall'account su questo dispositivo, con la scelta di cancellare anche i dati rimasti nel browser. */
function SignOut({ onDone }: { onDone: () => void }) {
  const [err, setErr] = useState("");
  const out = async (wipe: boolean) => {
    try {
      // le strategie scritte qui devono essere nell'account prima di toglierle dal browser
      if (!(await syncMyRules()) && wipe) { setErr("Le tue strategie non sono ancora tutte nell'account, quindi non ho cancellato niente. Riprova quando c'è rete, oppure scegli Esci."); return; }
      const { error } = await (await supa()).auth.signOut({ scope: "local" });
      if (error) throw new Error(error.message);
      forgetTrades(); forgetAccountLayout();
      if (wipe) { clearLocalPersonal(); location.reload(); return; }
      onDone();
    } catch (e) { setErr(`Uscita non riuscita: ${(e as Error).message}`); }
  };
  return (
    <Card title="Uscire dall'account?">
      <p class="muted" style="margin-top:0">I trade e le tue strategie restano nel tuo account. In questo browser restano una copia delle strategie, le quote scritte nelle partite, la schedina e i filtri del registro: su un dispositivo condiviso conviene cancellarli. Le quote salvate senza accesso e la schedina non si recuperano.</p>
      <div class="row">
        <button class="btn primary" type="button" onClick={() => out(false)}>Esci</button>
        <button class="btn" type="button" onClick={() => out(true)}>Esci e cancella i dati da qui</button>
        <button class="btn" type="button" onClick={onDone}>Annulla</button>
      </div>
      {err && <p class="form-err" role="alert">{err}</p>}
    </Card>
  );
}

function Saved() {
  const [rows, setRows] = useState<UserRow[] | null>(null), [err, setErr] = useState("");
  const reload = () => loadPersonal().then(setRows).catch((e) => setErr((e as Error).message));
  useEffect(() => { reload(); }, []);
  const counts = new Map<string, number>();
  rows?.forEach((r) => counts.set(r.kind, (counts.get(r.kind) ?? 0) + 1));
  const trades = counts.get("trade") ?? 0;
  return (
    <>
      {err && <div class="banner err">{err}</div>}
      <DataCopy rows={rows} onDone={reload} />
      <details class="card more-box">
        <summary><b>Dati salvati</b><span class="muted">{rows === null ? "caricamento…" : `${rows.length} elementi${trades ? ` · ${trades} trade` : ""}`}</span></summary>
        {rows === null ? <p class="muted">Caricamento…</p> : rows.length === 0 ? <p class="muted">Nessun dato personale ancora.</p> :
          <div class="tiles" style="margin-top:10px">{[...counts].map(([k, n]) => <div class="tile" key={k}><b>{n}</b><span>{LABELS[k] ?? k}</span></div>)}</div>}
      </details>
    </>
  );
}

const LABELS: Record<string, string> = {
  trade: "trade", quote: "quote salvate", forecast: "previsioni registrate", context: "note di contesto", journal: "voci di diario",
  alias: "alias personali", alert: "avvisi", settings: "impostazioni", manual: "partite manuali", strategy: "strategie (v0.3)", [RULE_KIND]: "strategie sul passato", clubRule: "associazioni club", goalEvent: "eventi gol",
};

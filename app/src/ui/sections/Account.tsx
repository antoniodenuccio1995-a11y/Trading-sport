// Il tuo account, in Impostazioni: uscita, dati salvati e importazione, stato dei dati e (solo per il creatore) la sua area.
import { useEffect, useState } from "preact/hooks";
import { clearLocalPersonal, extractPersonal, loadPersonal, supa, uploadPersonal, type Trade, type UserRow } from "../../data/personal";
import { forgetTrades } from "../../assistant/prefs";
import { forgetAccountLayout } from "../../data/layout";
import { Card } from "../components/common";
import { useIsAdmin } from "../../admin/access";
import { Login, useSession } from "../components/session";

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
      const { error } = await (await supa()).auth.signOut({ scope: "local" });
      if (error) throw new Error(error.message);
      forgetTrades(); forgetAccountLayout();
      if (wipe) { clearLocalPersonal(); location.reload(); return; }
      onDone();
    } catch (e) { setErr(`Uscita non riuscita: ${(e as Error).message}`); }
  };
  return (
    <Card title="Uscire dall'account?">
      <p class="muted" style="margin-top:0">I trade restano nel tuo account. In questo browser restano le quote scritte nelle partite, la schedina e i filtri del registro: su un dispositivo condiviso conviene cancellarli. Le quote salvate senza accesso e la schedina non si recuperano.</p>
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
  const trades = (rows ?? []).filter((r) => r.kind === "trade").map((r) => r.value as Trade).sort((a, b) => b.d.localeCompare(a.d) || b.id - a.id);
  return (
    <>
      {err && <div class="banner err">{err}</div>}
      <details class="card more-box">
        <summary><b>Dati salvati e importazione</b><span class="muted">{rows === null ? "caricamento…" : `${rows.length} elementi${trades.length ? ` · ${trades.length} trade` : ""}`}</span></summary>
        {rows === null ? <p class="muted">Caricamento…</p> : rows.length === 0 ? <p class="muted">Nessun dato personale ancora. Puoi importare il backup della v0.3 qui sotto.</p> :
          <div class="tiles" style="margin-top:10px">{[...counts].map(([k, n]) => <div class="tile" key={k}><b>{n}</b><span>{LABELS[k] ?? k}</span></div>)}</div>}
        <ImportBackup onDone={reload} />
      </details>
    </>
  );
}

const LABELS: Record<string, string> = {
  trade: "trade", quote: "quote salvate", forecast: "previsioni registrate", context: "note di contesto", journal: "voci di diario",
  alias: "alias personali", settings: "impostazioni", manual: "partite manuali", strategy: "strategie", clubRule: "associazioni club", goalEvent: "eventi gol",
};

function ImportBackup({ onDone }: { onDone: () => void }) {
  const [state, setState] = useState<{ msg: string; busy: boolean }>({ msg: "", busy: false });
  const onFile = async (f?: File) => {
    if (!f) return;
    setState({ msg: `Lettura di ${f.name}…`, busy: true });
    try {
      const doc = JSON.parse(await f.text());
      const rows = extractPersonal(doc);
      if (!rows.length) throw new Error("Nel file non ci sono dati personali da importare.");
      await uploadPersonal(rows, (n) => setState({ msg: `Caricati ${n} di ${rows.length} elementi…`, busy: true }));
      setState({ msg: `Importazione completata: ${rows.length} elementi (trade, quote, previsioni…). Le partite non servono: arrivano già aggiornate dalle fonti.`, busy: false });
      onDone();
    } catch (e) { setState({ msg: `Importazione non riuscita: ${(e as Error).message}`, busy: false }); }
  };
  return (
    <div class="import-box"><h3>Importa il backup della v0.3</h3>
      <p class="muted" style="margin-top:0">Seleziona il file <code>backup_trading_analytics_….json</code>. Vengono letti solo trade, quote, previsioni, note, strategie e partite manuali; le partite dell'archivio sono già presenti e più complete. Puoi ripetere l'import: gli elementi con lo stesso identificativo vengono aggiornati, non duplicati.</p>
      <input type="file" accept=".json,application/json" disabled={state.busy} onChange={(e) => onFile((e.target as HTMLInputElement).files?.[0])} />
      {state.msg && <p class="note" role="status">{state.msg}</p>}
    </div>
  );
}


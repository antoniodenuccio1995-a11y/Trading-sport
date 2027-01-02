// Copia dei tuoi dati, in Impostazioni → Account: un file con tutto, le copie fatte di notte dal database e il ripristino, che mostra cosa cambia prima di scrivere.
import { useEffect, useState } from "preact/hooks";
import { syncRules } from "../../data/alerts";
import { autoCopies, makeCopy, markCopy, parseCopy, planRestore, readAutoCopy, restoreCopy, type Copy } from "../../data/backup";
import type { UserRow } from "../../data/personal";
import { netError } from "../../data/trades";
import { Card } from "../components/common";
import { refreshTrades } from "../components/useMyTrades";

const DAY = 864e5, OLD = 30;
const day = (iso: string) => new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
const things = (n: number) => (n === 1 ? "1 elemento" : `${n} elementi`);
const trades = (rows: UserRow[]) => { const n = rows.filter((r) => r.kind === "trade").length; return n ? ` (${n} trade)` : ""; };

export function DataCopy({ rows, onDone }: { rows: UserRow[] | null; onDone: () => void }) {
  const [msg, setMsg] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const [found, setFound] = useState<{ name: string; copy: Copy; plan: Awaited<ReturnType<typeof planRestore>> } | null>(null);
  const [autos, setAutos] = useState<Awaited<ReturnType<typeof autoCopies>>>([]), [pick, setPick] = useState("");
  useEffect(() => { autoCopies().then(setAutos).catch(() => {}); }, []);
  const last = (rows?.find((r) => r.kind === "settings" && r.key === "copia")?.value as { at?: string } | undefined)?.at;
  const old = rows !== null && (!last || Date.now() - Date.parse(last) > OLD * DAY);

  const act = async (fn: () => Promise<void>, fail: string) => {
    setBusy(true); setErr(""); setMsg("");
    try { await fn(); } catch (e) { setErr(`${fail}: ${netError((e as Error).message).replace(/^[A-Z](?=[a-z ])/, (x) => x.toLowerCase())}`); } finally { setBusy(false); }
  };
  const download = () => act(async () => {
    const { text, count } = await makeCopy();
    const a = document.createElement("a"), url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    a.href = url; a.download = `copia_trading_analytics_${new Date().toLocaleDateString("sv-SE")}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    await markCopy().catch(() => {});
    setMsg(`Copia scaricata: ${things(count)}.`);
    onDone();
  }, "Copia non riuscita");
  const show = (name: string, read: () => Promise<Copy>, fail: string) => act(async () => {
    setFound(null);
    const copy = await read();
    setFound({ name, copy, plan: await planRestore(copy) });
  }, fail);
  const open = (f?: File) => f && show(f.name, async () => parseCopy(await f.text()), "File non letto");
  const openAuto = () => show("Copia automatica", () => readAutoCopy(pick || autos[0]!.day), "Copia non letta");
  const close = () => setFound(null);
  const restore = (overwrite: boolean) => found && act(async () => {
    const r = await restoreCopy(found.copy, overwrite, (n, all) => setMsg(`Ripristino: ${n} di ${all}…`));
    close();
    setMsg(`Ripristino completato e ricontrollato: ${things(r.added)} in più${r.replaced ? `, ${r.replaced} ${r.replaced === 1 ? "sostituito" : "sostituiti"}` : ""}.`);
    void refreshTrades(); void syncRules();
    onDone();
  }, "Ripristino non riuscito");

  const p = found?.plan, add = !!p && p.missing.length + p.local > 0;
  return (
    <Card title="Copia dei tuoi dati">
      <p class="muted" style="margin-top:0">Un file con trade, quote, strategie e impostazioni. Conservalo fuori dall'app, per esempio su Drive: chi lo apre può leggere i tuoi trade.</p>
      <p class={`copy-last${old ? " old" : ""}`}>Ultima copia: <b>{rows === null ? "…" : last ? day(last) : "mai"}</b></p>
      <div class="row">
        <button class="btn primary" type="button" disabled={busy} onClick={download}>Scarica copia completa</button>
        <label class={`btn file-btn${busy ? " off" : ""}`}>Ripristina da un file
          <input type="file" accept=".json,application/json" disabled={busy} onChange={(e) => { const t = e.target as HTMLInputElement, f = t.files?.[0]; t.value = ""; open(f); }} />
        </label>
      </div>
      {autos.length > 0 && (
        <div class="copy-auto">
          <p>Copie automatiche, fatte di notte quando qualcosa è cambiato. Stanno nello stesso archivio dell'app: servono se cancelli o rovini qualcosa, non al posto del file su Drive.</p>
          <div class="row">
            <select class="input" aria-label="Copia automatica" disabled={busy} value={pick || autos[0]!.day} onChange={(e) => { setPick((e.target as HTMLSelectElement).value); close(); }}>
              {autos.map((a) => <option key={a.day} value={a.day}>{day(a.day)} · {things(a.items)}</option>)}
            </select>
            <button class="btn" type="button" disabled={busy} onClick={openAuto}>Confronta con adesso</button>
          </div>
        </div>
      )}
      {p && (
        <div class="copy-plan" role="group" aria-label="Contenuto della copia">
          <b>{found.name}</b>{found.copy.at && <span class="muted"> · copia del {day(found.copy.at)}</span>}
          <ul>
            <li>Da aggiungere: <b>{p.missing.length}</b>{trades(p.missing)}</li>
            <li>Diversi da quelli di adesso: <b>{p.changed.length}</b>{trades(p.changed)}</li>
            <li>Già uguali: <b>{p.same}</b></li>
            {p.local > 0 && <li>Preferenze di questo dispositivo da aggiungere: <b>{p.local}</b></li>}
          </ul>
          <p class="muted">{add || p.changed.length ? "Niente viene cancellato. Un trade che hai eliminato dopo la copia torna tra quelli da aggiungere." : "Niente da ripristinare: hai già tutto."}</p>
          <div class="row">
            {add && <button class="btn primary" type="button" disabled={busy} onClick={() => restore(false)}>Aggiungi quelli che mancano</button>}
            {p.changed.length > 0 && <button class="btn" type="button" disabled={busy} onClick={() => restore(true)}>{add ? "Aggiungi e sostituisci i diversi" : "Sostituisci i diversi"}</button>}
            <button class="btn" type="button" disabled={busy} onClick={close}>{add || p.changed.length ? "Annulla" : "Chiudi"}</button>
          </div>
        </div>
      )}
      {msg && <p class="note" role="status">{msg}</p>}
      {err && <p class="form-err" role="alert">{err}</p>}
    </Card>
  );
}

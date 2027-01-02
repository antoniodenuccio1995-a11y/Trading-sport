// Saldo di partenza, stake e limite giornaliero: lo stesso modulo nel registro e nella control room.
import { useState } from "preact/hooks";
import type { TradeSettings } from "../../data/trades";
import { Card, DecimalInput } from "./common";
import { useLayer } from "../history";

export function BalanceForm({ value, onSave, onCancel }: { value: TradeSettings; onSave: (v: TradeSettings) => void | Promise<void>; onCancel?: () => void }) {
  const [v, setV] = useState<TradeSettings>({ ...value, from: value.from ?? "" });
  useLayer(!!onCancel, () => onCancel?.());
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  return (
    <Card title="Saldo e limiti">
      <div class="form-grid">
        <label>Saldo di partenza (€)<DecimalInput class="input" money value={v.cap} onValue={(x) => setV({ ...v, cap: Math.max(0, x ?? 0) })} /></label>
        <label>Conta i trade dal (facoltativo)
          <span class="row" style="gap:6px">
            <input class="input" type="date" value={v.from ?? ""} onInput={(e) => setV({ ...v, from: (e.target as HTMLInputElement).value })} />
            {v.from && <button type="button" class="mini-btn" onClick={() => setV({ ...v, from: "" })}>togli la data</button>}
          </span>
        </label>
        <label>Stake per trade (% del saldo)<DecimalInput class="input" value={v.pct} onValue={(x) => setV({ ...v, pct: Math.max(0, x ?? 0) })} /></label>
        <label>Limite di perdita giornaliero (% del saldo di partenza)<DecimalInput class="input" value={v.dl} onValue={(x) => setV({ ...v, dl: Math.max(0, x ?? 0) })} /></label>
      </div>
      <p class="note">Saldo attuale = saldo di partenza + risultato dei trade reali{v.from ? ` dal ${v.from.split("-").reverse().join("/")} in poi` : ""}. Dopo un versamento o un prelievo scrivi il saldo e la data di oggi, senza contare il risultato dei trade di oggi (si aggiunge da solo): i trade precedenti restano nel registro ma non toccano più il saldo.</p>
      <div class="row" style="margin-top:10px">
        <button class="btn primary" type="button" disabled={busy} onClick={async () => {
          setBusy(true); setErr("");
          try { await onSave({ ...v, from: v.from || undefined }); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
        }}>Salva</button>
        {onCancel && <button class="btn" type="button" onClick={onCancel}>Annulla</button>}
      </div>
      {err && <p class="form-err" role="alert">Non salvato: {err}</p>}
    </Card>
  );
}

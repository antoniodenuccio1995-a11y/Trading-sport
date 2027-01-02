// Obiettivi nella control room: barre di avanzamento per risultato, protezione, qualità e disciplina, e il modulo per impostarli.
import { useState } from "preact/hooks";
import { evaluateGoals, type GoalGroup, type GoalRow, type GoalState } from "../../data/goals";
import type { TimeOf } from "../../data/control";
import type { GoalAmt, Goals, Trade, TradeSettings } from "../../data/trades";
import { Card, DecimalInput, Seg } from "../components/common";
import { useLayer } from "../history";

const GROUPS: GoalGroup[] = ["Risultato", "Protezione", "Qualità del mese", "Disciplina del mese"];
const STATE: Record<GoalState, string> = { done: "Raggiunto", ok: "In corso", warn: "Attenzione", bad: "Fuori obiettivo", few: "Pochi dati" };
/** Proposta di partenza (da adattare): prudente, pensata per chi vuole prima di tutto proteggere il saldo. */
const PROPOSAL: Goals = {
  month: { v: 5, unit: "pct" }, monthStop: { v: 15, unit: "pct" }, maxDD: 20,
  winRate: 50, roi: 3, clv: 0, maxTradesDay: 3, noChase: true, noOverLimit: true,
};

export function GoalsCard({ list, set, goals, today, timeOf, onSave }: {
  list: Trade[]; set: TradeSettings; goals: Goals; today: string; timeOf: TimeOf; onSave: (g: Goals) => Promise<void>;
}) {
  const [edit, setEdit] = useState<Goals | null>(null);
  const rows = evaluateGoals(list, set, goals, today, timeOf);
  const done = rows.filter((r) => r.state === "done").length, bad = rows.filter((r) => r.state === "bad").length;
  return (
    <Card id="cr-goals" title="Obiettivi" right={!edit && rows.length ? <button type="button" class="btn" onClick={() => setEdit(goals)}>Modifica obiettivi</button> : undefined}>
      {edit ? <GoalsForm value={edit} onCancel={() => setEdit(null)} onSave={async (g) => { await onSave(g); setEdit(null); }} />
        : !rows.length ? (
          <div class="goals-empty">
            <p style="margin-top:0">Fissa i traguardi: guadagno della settimana o del mese, perdita massima, regole di disciplina. Qui vedi a che punto sei, giorno per giorno.</p>
            <div class="row">
              <button type="button" class="btn primary" onClick={() => setEdit(PROPOSAL)}>Parti da una proposta</button>
              <button type="button" class="btn" onClick={() => setEdit({})}>Imposta da zero</button>
            </div>
          </div>
        ) : <>
          <p class="goals-sum">{done ? <b class="pos">{done} raggiunti</b> : null}{done && bad ? " · " : ""}{bad ? <b class="neg">{bad} fuori obiettivo</b> : null}{!done && !bad ? <span class="muted">Tutto in corso.</span> : null}</p>
          {GROUPS.map((g) => {
            const rs = rows.filter((r) => r.group === g);
            return rs.length ? <section key={g} class="goal-group"><h3>{g}</h3>{rs.map((r) => <GoalLine key={r.key} r={r} />)}</section> : null;
          })}
          <p class="note">Solo trade reali. Percentuali sul saldo a inizio periodo (settimana da lunedì, mese dal giorno 1).</p>
        </>}
    </Card>
  );
}

function GoalLine({ r }: { r: GoalRow }) {
  return (
    <div class={`goal ${r.state}`}>
      <div class="goal-top">
        <span class="goal-label">{r.label}</span>
        <span class={`goal-state ${r.state}`}>{r.state === "ok" && r.kind === "limit" ? "In regola" : STATE[r.state]}</span>
      </div>
      <div class="goal-nums"><b>{r.now}</b><span class="muted"> · obiettivo {r.target}</span></div>
      {r.group !== "Disciplina del mese" && r.state !== "few" && <div class={`goal-bar ${r.kind}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(r.progress * 100)} aria-label={r.label}>
        <i style={`transform:scaleX(${Math.max(r.progress > 0 ? 0.03 : 0, r.progress)})`} />
      </div>}
      <small class="muted">{r.note}</small>
    </div>
  );
}

function Amount({ label, value, onChange }: { label: string; value?: GoalAmt; onChange: (v?: GoalAmt) => void }) {
  // l'unità resta quella scelta anche se il campo viene svuotato e riscritto
  const [unit, setUnit] = useState<"pct" | "eur">(value?.unit ?? "pct");
  return (
    <label>{label}
      <span class="row amt-row">
        <DecimalInput class="input" placeholder="—" money={unit === "eur"} value={value?.v ?? null} onValue={(x) => onChange(x && x > 0 ? { v: x, unit } : undefined)} />
        <Seg<"pct" | "eur"> label="Unità" value={unit} onChange={(u) => { setUnit(u); if (value) onChange({ ...value, unit: u }); }} options={[["pct", "%"], ["eur", "€"]]} />
      </span>
    </label>
  );
}

function GoalsForm({ value, onSave, onCancel }: { value: Goals; onSave: (g: Goals) => Promise<void>; onCancel: () => void }) {
  const [g, setG] = useState<Goals>(value);
  useLayer(true, onCancel);
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const set = (p: Partial<Goals>) => setG({ ...g, ...p });
  const num = (k: "balance" | "maxDD" | "winRate" | "roi" | "clv" | "maxTradesDay", label: string, ph = "—", allowZero = false) => (
    <label>{label}<DecimalInput class="input" placeholder={ph} money={k === "balance"} value={g[k] ?? null} onValue={(x) => set({ [k]: x === null || (!allowZero && x <= 0) ? undefined : x })} /></label>
  );
  // un importo a 0 (solo unità scelta) non è un obiettivo
  const clean = (x: Goals): Goals => Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined && v !== false && !(typeof v === "object" && !(v as GoalAmt).v))) as Goals;
  return (
    <div class="goals-form">
      <p class="muted" style="margin-top:0">Lascia vuoto un campo per non usare quell'obiettivo. Le % si riferiscono al saldo all'inizio della settimana o del mese.</p>
      <h3>Risultato</h3>
      <div class="form-grid">
        <Amount label="Guadagno della settimana" value={g.week} onChange={(v) => set({ week: v })} />
        <Amount label="Guadagno del mese" value={g.month} onChange={(v) => set({ month: v })} />
        {num("balance", "Traguardo di saldo (€)", "es. 500")}
      </div>
      <h3>Protezione</h3>
      <div class="form-grid">
        <Amount label="Perdita massima del mese" value={g.monthStop} onChange={(v) => set({ monthStop: v })} />
        {num("maxDD", "Calo massimo dal punto più alto (%)", "es. 20")}
      </div>
      <h3>Qualità del mese</h3>
      <div class="form-grid">
        {num("winRate", "Trade vinti almeno (%)", "es. 50")}
        {num("roi", "Rendimento sul rischio almeno (%)", "es. 3", true)}
        {num("clv", "CLV medio almeno (%)", "es. 0", true)}
      </div>
      <h3>Disciplina del mese</h3>
      <div class="form-grid">
        {num("maxTradesDay", "Massimo trade al giorno", "es. 3")}
        <label class="check"><input type="checkbox" checked={!!g.noChase} onChange={(e) => set({ noChase: (e.target as HTMLInputElement).checked || undefined })} /> Nessun trade subito dopo una perdita</label>
        <label class="check"><input type="checkbox" checked={!!g.noOverLimit} onChange={(e) => set({ noOverLimit: (e.target as HTMLInputElement).checked || undefined })} /> Mai oltre il limite di perdita giornaliero</label>
      </div>
      <div class="row" style="margin-top:12px">
        <button type="button" class="btn primary" disabled={busy} onClick={async () => {
          setBusy(true); setErr("");
          try { await onSave(clean(g)); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
        }}>Salva obiettivi</button>
        <button type="button" class="btn" onClick={onCancel}>Annulla</button>
      </div>
      {err && <p class="form-err" role="alert">Non salvato: {err}</p>}
    </div>
  );
}

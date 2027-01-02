// Le tue strategie per gli avvisi (1.26, spostate in Impostazioni nella 1.33): notifiche, elenco, modelli e modulo.
import { useEffect, useRef, useState } from "preact/hooks";
import { deleteRule, disablePush, EMPTY_RULE, enablePush, getPreRules, histChoices, HIST_MIN_N, pushState, saveRule, TEMPLATES, testPush, toggleRule, usePreRules, useRules, type AlertRule, type PushState } from "../../data/alerts";
import { NO_LIVE } from "../../data/live";
import { leagueName } from "../../data/store";
import { cleanRule, HIST_GROUP, PROB_LABEL, SCORE_LABEL, type HistFilter, type HistGroup, type ProbFilter, type ProbKey, type ScoreRule } from "../../../../supabase/functions/ta-alerts/rules";
import { Card, DecimalInput, fmtOdd, useStore } from "../components/common";
import { useSession } from "../components/session";
import { parseHash } from "../router";
import { useLayer } from "../history";
import { Fold } from "./stratParts";

type Draft = Omit<AlertRule, "id"> & { id?: string };

const probText = (f: ProbFilter) => {
  const l = PROB_LABEL[f.k].toLowerCase();
  return f.min !== null && f.max !== null ? `${l} tra ${f.min}% e ${f.max}%` : f.min !== null ? `${l} almeno ${f.min}%` : `${l} al massimo ${f.max}%`;
};

const histText = (h: HistFilter) => {
  const name = histChoices().find((c) => c.id === h.s)?.name ?? "strategia non più presente";
  const req = [h.win !== null && `almeno ${h.win}% vincenti`, h.roi !== null && `rendimento almeno ${h.roi > 0 ? "+" : ""}${h.roi}%`.replace("-", "−"), h.n !== null && `almeno ${h.n} partite`].filter(Boolean);
  return `«${name}» nelle ${HIST_GROUP[h.g]}${req.length ? `: ${req.join(", ")}` : ""}`;
};

/** Le condizioni della strategia in parole, nell'ordine in cui si leggono. */
export function ruleSummary(r: AlertRule): string {
  const out = [`dal ${r.from}' al ${r.to}'`];
  if (r.score !== "any") out.push(SCORE_LABEL[r.score].toLowerCase());
  if (r.gMin !== null && r.gMax !== null) out.push(r.gMin === r.gMax ? `${r.gMin} gol in tutto` : `da ${r.gMin} a ${r.gMax} gol`);
  else if (r.gMin !== null) out.push(`almeno ${r.gMin} gol`);
  else if (r.gMax !== null) out.push(`al massimo ${r.gMax} gol`);
  if (r.sotMin !== null) out.push(`almeno ${r.sotMin} tiri in porta`);
  if (r.shMin !== null) out.push(`almeno ${r.shMin} tiri`);
  if (r.coMin !== null) out.push(`almeno ${r.coMin} corner`);
  if (r.noRed) out.push("nessun espulso");
  if (r.favMax !== null) out.push(`favorita a quota fino a ${fmtOdd(r.favMax)}`);
  for (const f of r.probs) out.push(probText(f));
  if (r.hist) out.push(histText(r.hist));
  if (r.pre) out.push(`solo le partite di «${getPreRules().find((p) => p.id === r.pre)?.name ?? "Prima del via"}»`);
  out.push(r.leagues.length ? r.leagues.map(leagueName).join(", ") : "tutti i campionati");
  return out.join(" · ");
}

/** Strategia da precompilare dall'indirizzo (?nuova=<JSON>), es. dalla pagina Strategie. */
function fromLink(q: URLSearchParams): Draft | null {
  const raw = q.get("nuova");
  if (!raw) return null;
  try {
    const r = cleanRule({ ...EMPTY_RULE, ...JSON.parse(raw), id: "x" });
    if (!r) return null;
    const { id: _id, ...rest } = r;
    return { ...rest, on: true };
  } catch { return null; }
}

/** Notifiche, elenco delle strategie, modelli pronti e modulo. Legge da solo ?nuova= dall'indirizzo. */
export function MyStrategies() {
  const s = useStore();
  const rules = useRules();
  const session = useSession();
  const [edit, setEdit] = useState<Draft | null>(() => fromLink(parseHash().q));
  // arrivati da un'altra pagina con il modulo già aperto: Indietro riporta lì
  const linked = useRef(!!edit);
  useEffect(() => { if (!edit) linked.current = false; }, [edit]);
  useLayer(!!edit && !linked.current, () => setEdit(null));
  useEffect(() => {
    const show = () => requestAnimationFrame(() => document.getElementById("strategie-avvisi")?.scrollIntoView({ block: "start" }));
    if (fromLink(parseHash().q)) show();
    const on = () => { const r = fromLink(parseHash().q); if (r) { linked.current = true; setEdit(r); show(); } };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  const [saved, setSaved] = useState("");
  const store = async (r: Draft) => {
    const cloud = await saveRule({ ...r, name: r.name.trim() || "Strategia" });
    setEdit(null);
    setSaved(cloud ? "Strategia salvata, anche sull'account." : session ? "Strategia salvata su questo dispositivo: l'account non ha risposto, riprova più tardi." : "Strategia salvata su questo dispositivo. Accedi per ricevere le notifiche.");
  };

  const [pick, setPick] = useState(false);
  const start = (r: Draft) => { setSaved(""); setPick(false); setEdit(r); };
  return (
    <div class="al-mine" id="strategie-avvisi">
      {edit ? <RuleEditor key={edit.id ?? "nuova"} value={edit} onSave={store} onCancel={() => setEdit(null)} leagues={s.leagues.filter((l) => !NO_LIVE.has(l.code)).map((l) => l.code)} />
      : <Card title="Avvisi in diretta" right={rules.length > 0 && rules.length < 20 && !pick ? <button type="button" class="btn primary" onClick={() => { setSaved(""); setPick(true); }}>+ Nuova</button> : undefined}>
        {saved && <p class="note" role="status">{saved}</p>}
        {(pick || !rules.length) && <Starts items={TEMPLATES} zero={() => start({ ...EMPTY_RULE, name: `Strategia ${rules.length + 1}` })} pick={(t) => start({ ...t.rule, on: true })} cancel={pick ? () => setPick(false) : undefined} />}
        {rules.length > 0 && (
          <ul class="al-rules">
            {rules.map((r) => (
              <li key={r.id} class={r.on ? "" : "off"}>
                <div class="al-rule-txt"><b>{r.name}</b><span class="muted">{ruleSummary(r)}</span></div>
                <div class="al-rule-act">
                  <label class="al-switch"><input type="checkbox" checked={r.on} onChange={() => toggleRule(r.id)} /> {r.on ? "Attiva" : "Spenta"}</label>
                  <button type="button" class="btn" onClick={() => start(r)}>Modifica</button>
                  <button type="button" class="btn" aria-label={`Elimina ${r.name}`} onClick={() => { if (confirm(`Eliminare «${r.name}»?`)) deleteRule(r.id); }}>Elimina</button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p class="note">Le partite che le rispettano sono nella pagina <a href="#/avvisi">Avvisi</a>.</p>
      </Card>}
      {!edit && <PushCard session={!!session} count={rules.filter((r) => r.on).length} />}
    </div>
  );
}

/** Da dove partire: da zero o da un modello. */
export function Starts<T extends { key: string; title: string; text: string }>({ items, zero, pick, cancel }: { items: T[]; zero: () => void; pick: (t: T) => void; cancel?: () => void }) {
  return (
    <div class="al-tpl">
      <p class="muted">Parti da un modello e cambia i numeri, o da zero.</p>
      {items.map((t) => <button type="button" key={t.key} class="al-tpl-b" onClick={() => pick(t)}><b>{t.title}</b><span>{t.text}</span></button>)}
      <div class="al-tpl-z"><button type="button" class="btn" onClick={zero}>Parti da zero</button>{cancel && <button type="button" class="btn" onClick={cancel}>Annulla</button>}</div>
    </div>
  );
}

function PushCard({ session, count }: { session: boolean; count: number }) {
  const [st, setSt] = useState<PushState | null>(null);
  const [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { pushState().then(setSt).catch(() => setSt("unsupported")); }, []);
  const run = async (fn: () => Promise<string | null | void>) => {
    setBusy(true); setMsg("");
    try { const m = await fn(); if (m) setMsg(m); } catch (e) { setMsg((e as Error).message); }
    finally { setBusy(false); setSt(await pushState().catch(() => "unsupported" as const)); }
  };
  return (
    <Card title="Notifiche su questo dispositivo">
      {st === null ? <p class="muted">Controllo…</p>
        : st === "ios-browser" ? <p>Su iPhone le notifiche arrivano solo all'app aggiunta alla schermata Home: apri il sito in Safari, tocca Condividi e poi «Aggiungi alla schermata Home», e attivale da lì.</p>
        : st === "unsupported" ? <p>Questo browser non riceve notifiche. Le partite che rispettano le strategie le vedi comunque nella pagina Avvisi, con l'app aperta.</p>
        : st === "denied" ? <p>Le notifiche sono bloccate per questo sito. Riattivale dalle impostazioni del telefono o del browser, poi torna qui.</p>
        : !session ? <p>Per ricevere le notifiche serve l'accesso: il server deve sapere a chi mandarle. <a href="#/impostazioni?tab=account">Accedi da Account</a>.</p>
        : st === "on" ? (
          <>
            <p><b>Attive.</b> {count ? `Ti avviso quando una partita rispetta ${count === 1 ? "la tua strategia attiva" : `una delle ${count} strategie attive`}, anche con l'app chiusa. Un avviso per strategia e partita.` : "Accendi almeno una strategia per ricevere avvisi."}</p>
            <div class="row">
              <button type="button" class="btn" disabled={busy} onClick={() => run(testPush)}>Manda una prova</button>
              <button type="button" class="btn" disabled={busy} onClick={() => run(disablePush)}>Spegni su questo dispositivo</button>
            </div>
          </>
        ) : (
          <>
            <p>Ricevi un avviso quando una partita rispetta una tua strategia, anche con l'app chiusa.</p>
            <button type="button" class="btn primary" disabled={busy} onClick={() => run(enablePush)}>Attiva le notifiche</button>
          </>
        )}
      {msg && <p class="note" role="status">{msg}</p>}
    </Card>
  );
}

export function IntIn({ label, value, onValue, min = 0, max = 90 }: { label: string; value: number | null; onValue: (v: number | null) => void; min?: number; max?: number }) {
  return (
    <label>{label}
      <input class="input" type="number" inputMode="numeric" min={min} max={max} placeholder="—" value={value ?? ""}
        onInput={(e) => { const t = (e.target as HTMLInputElement).value; const n = t === "" ? null : Math.round(Number(t)); onValue(n === null || !Number.isFinite(n) ? null : Math.min(max, Math.max(min, n))); }} />
    </label>
  );
}

function RuleEditor({ value, onSave, onCancel, leagues }: { value: Draft; onSave: (r: Draft) => void; onCancel: () => void; leagues: string[] }) {
  const [r, setR] = useState(value);
  const pre = usePreRules();
  const set = <K extends keyof AlertRule>(k: K, v: AlertRule[K]) => setR((x) => ({ ...x, [k]: v }));
  const toggleLg = (c: string) => set("leagues", r.leagues.includes(c) ? r.leagues.filter((x) => x !== c) : [...r.leagues, c]);
  const setProb = (i: number, f: Partial<ProbFilter>) => set("probs", r.probs.map((x, j) => (j === i ? { ...x, ...f } : x)));
  const used = new Set(r.probs.map((f) => f.k));
  const badProb = r.probs.find((f) => f.min !== null && f.max !== null && f.min > f.max);
  const bad = r.from > r.to ? "Il minuto di inizio è dopo quello di fine."
    : r.gMin !== null && r.gMax !== null && r.gMin > r.gMax ? "I gol minimi sono più dei massimi."
    : badProb ? `${PROB_LABEL[badProb.k]}: il minimo è più alto del massimo.`
    : r.probs.some((f) => f.min === null && f.max === null) ? "Scrivi almeno un numero per ogni filtro in percentuale, o toglilo."
    : r.hist && r.hist.win === null && r.hist.roi === null && r.hist.n === null ? "Scrivi almeno un numero per il filtro sul passato, o toglilo." : "";
  const play = [r.gMin !== null && `almeno ${r.gMin} gol`, r.gMax !== null && `al massimo ${r.gMax} gol`, r.sotMin !== null && `${r.sotMin} tiri in porta`, r.shMin !== null && `${r.shMin} tiri`, r.coMin !== null && `${r.coMin} corner`, r.noRed && "nessun espulso"].filter(Boolean).join(", ");
  const nums = [r.probs.length > 0 && `${r.probs.length} in percentuale`, r.hist && "sul passato"].filter(Boolean).join(", ");
  const where = [r.pre && "solo una lista", r.favMax !== null && `favorita fino a ${fmtOdd(r.favMax)}`, r.leagues.length > 0 && `${r.leagues.length} ${r.leagues.length === 1 ? "campionato" : "campionati"}`].filter(Boolean).join(", ");
  return (
    <Card title={value.id ? "Modifica avviso" : "Nuovo avviso in diretta"}>
      <form class="al-form" onSubmit={(e) => { e.preventDefault(); if (!bad) onSave(r); }}>
        <div class="form-grid">
          <label class="span2">Nome<input class="input" maxLength={60} value={r.name} onInput={(e) => set("name", (e.target as HTMLInputElement).value)} /></label>
          <IntIn label="Dal minuto" value={r.from} onValue={(v) => set("from", v ?? 0)} />
          <IntIn label="Al minuto" value={r.to} onValue={(v) => set("to", v ?? 90)} />
          <label class="span2">Risultato
            <select class="input" value={r.score} onChange={(e) => set("score", (e.target as HTMLSelectElement).value as ScoreRule)}>
              {(Object.keys(SCORE_LABEL) as ScoreRule[]).map((k) => <option key={k} value={k}>{SCORE_LABEL[k]}</option>)}
            </select>
          </label>
        </div>
        <Fold title="Gol, tiri e corner" set={play} none="nessun filtro">
          <div class="form-grid">
            <IntIn label="Gol in tutto, almeno" value={r.gMin} onValue={(v) => set("gMin", v)} max={15} />
            <IntIn label="Gol in tutto, al massimo" value={r.gMax} onValue={(v) => set("gMax", v)} max={15} />
            <IntIn label="Tiri in porta, almeno" value={r.sotMin} onValue={(v) => set("sotMin", v)} max={60} />
            <IntIn label="Tiri, almeno" value={r.shMin} onValue={(v) => set("shMin", v)} max={80} />
            <IntIn label="Corner, almeno" value={r.coMin} onValue={(v) => set("coMin", v)} max={40} />
            <label class="check"><input type="checkbox" checked={r.noRed} onChange={() => set("noRed", !r.noRed)} /> Nessun espulso</label>
          </div>
          <p class="note">Tiri e corner sono delle due squadre insieme. L'intervallo conta come 45'.</p>
        </Fold>
        <Fold title="Quali partite" set={where} none="tutte">
          <div class="form-grid">
            {pre.length > 0 && (
              <label class="span2">Quali partite
                <select class="input" value={r.pre ?? ""} onChange={(e) => set("pre", (e.target as HTMLSelectElement).value || null)}>
                  <option value="">Tutte</option>
                  {pre.map((p) => <option key={p.id} value={p.id}>Solo le partite di «{p.name}» (Prima del via)</option>)}
                  {r.pre && !pre.some((p) => p.id === r.pre) && <option value={r.pre}>Lista non più presente</option>}
                </select>
              </label>
            )}
            <label>Quota favorita fino a<DecimalInput class="input" placeholder="—" value={r.favMax} onValue={(v) => set("favMax", v)} /></label>
          </div>
          <LeagueChips all={leagues} on={r.leagues} toggle={toggleLg} />
          <p class="note">Quota di prima del via, media dei bookmaker.{r.pre && " La lista vale per il giorno della partita, con il suo massimo al giorno."}</p>
        </Fold>
        <Fold title="Percentuali" set={nums} none="nessun filtro">
          <p class="al-lab">Stima in diretta</p>
          {r.probs.map((f, i) => (
            <div class="al-prob" key={i}>
              <select class="input" aria-label="Probabilità" value={f.k} onChange={(e) => setProb(i, { k: (e.target as HTMLSelectElement).value as ProbKey })}>
                {(Object.keys(PROB_LABEL) as ProbKey[]).filter((k) => k === f.k || !used.has(k)).map((k) => <option key={k} value={k}>{PROB_LABEL[k]}</option>)}
              </select>
              <IntIn label="almeno %" value={f.min} onValue={(v) => setProb(i, { min: v })} max={100} />
              <IntIn label="al massimo %" value={f.max} onValue={(v) => setProb(i, { max: v })} max={100} />
              <button type="button" class="btn" aria-label={`Togli ${PROB_LABEL[f.k]}`} onClick={() => set("probs", r.probs.filter((_, j) => j !== i))}>Togli</button>
            </div>
          ))}
          {r.probs.length < 4 && (
            <button type="button" class="btn al-prob-add" onClick={() => { const k = (Object.keys(PROB_LABEL) as ProbKey[]).find((x) => !used.has(x))!; set("probs", [...r.probs, { k, min: null, max: null }]); }}>
              + Aggiungi un filtro in percentuale
            </button>
          )}
          <p class="al-lab">Com'è andata una strategia nel passato</p>
          <HistEditor value={r.hist} onValue={(h) => set("hist", h)} />
        </Fold>
        {(r.probs.length > 0 || r.hist || r.pre) && <p class="note">Per ricevere le notifiche apri l'app almeno una volta a settimana: questi calcoli li manda lei al server.</p>}
        {bad && <p class="note err" role="alert">{bad}</p>}
        <div class="row">
          <button class="btn primary" disabled={!!bad}>Salva</button>
          <button type="button" class="btn" onClick={onCancel}>Annulla</button>
        </div>
      </form>
    </Card>
  );
}

export const LeagueChips = ({ all, on, toggle }: { all: string[]; on: string[]; toggle: (c: string) => void }) => (
  <>
    <p class="al-lab">Campionati <span class="muted">{on.length ? `(${on.length} ${on.length === 1 ? "scelto" : "scelti"})` : "(nessuno scelto = tutti)"}</span></p>
    <div class="chips ed-chips">{all.map((c) => <button type="button" key={c} class={`chip${on.includes(c) ? " on" : ""}`} aria-pressed={on.includes(c)} onClick={() => toggle(c)}>{leagueName(c)}</button>)}</div>
  </>
);

export function HistEditor({ value, onValue }: { value: HistFilter | null; onValue: (h: HistFilter | null) => void }) {
  const choices = histChoices();
  if (!value) return (
    <button type="button" class="btn al-prob-add" onClick={() => onValue({ s: choices[0].id, g: "sim", n: HIST_MIN_N, win: null, roi: null })}>+ Aggiungi un filtro sul passato</button>
  );
  const set = (f: Partial<HistFilter>) => onValue({ ...value, ...f });
  const missing = !choices.some((c) => c.id === value.s);
  return (
    <div class="al-hist">
      <div class="form-grid">
        <label class="span2">Strategia
          <select class="input" value={value.s} onChange={(e) => set({ s: (e.target as HTMLSelectElement).value })}>
            {missing && <option value={value.s}>Strategia non più presente</option>}
            {choices.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label class="span2">Dove
          <select class="input" value={value.g} onChange={(e) => set({ g: (e.target as HTMLSelectElement).value as HistGroup })}>
            {(Object.keys(HIST_GROUP) as HistGroup[]).map((g) => <option key={g} value={g}>{HIST_GROUP[g][0].toUpperCase() + HIST_GROUP[g].slice(1)}</option>)}
          </select>
        </label>
        <IntIn label="Vincenti, almeno %" value={value.win} onValue={(v) => set({ win: v })} max={100} />
        <IntIn label="Rendimento, almeno %" value={value.roi} onValue={(v) => set({ roi: v })} min={-100} max={1000} />
        <IntIn label="Partite, almeno" value={value.n} onValue={(v) => set({ n: v })} min={1} max={100000} />
      </div>
      <button type="button" class="btn" onClick={() => onValue(null)}>Togli il filtro sul passato</button>
      <p class="note">Gli stessi numeri della scheda Strategie della partita. Il rendimento c'è solo per le strategie prima del via. Sotto {HIST_MIN_N} partite può essere solo caso.</p>
    </div>
  );
}

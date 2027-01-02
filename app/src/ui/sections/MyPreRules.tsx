// Prima del via (1.37): le regole sui numeri della vigilia (Impostazioni → Strategie), con i modelli pronti
// e il controllo sul passato. Le partite che le rispettano compaiono nella pagina Avvisi.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { appPreIndex, deletePreRule, savePreRule, togglePreRule, usePreRules, useRules } from "../../data/alerts";
import { todayDay } from "../../data/dates";
import { leagueName } from "../../data/store";
import {
  errPts, eventsOf, hasFilter, MAX_PRE, PRE_PROB_LABEL, preSig, runPreCheck, TEAM_LABEL, TEAM_N, WHO_LABEL,
  type PctFilter, type PreCheck, type PreProbKey, type PreRule, type TeamFilter, type TeamKey, type TeamWho,
} from "../../stats/prematch";
import { Card, DecimalInput, fmtOdd, useStore } from "../components/common";
import { HistEditor, IntIn, LeagueChips, Starts } from "./MyStrategies";
import { Fold } from "./stratParts";
import { useLayer } from "../history";

type Draft = Omit<PreRule, "id"> & { id?: string };

export const EMPTY_PRE: Omit<PreRule, "id"> = {
  name: "", on: true, leagues: [], probs: [], team: [], favMin: null, favMax: null, hist: null, cap: 5, check: null,
};

/** Modelli da cui partire: letture classiche della vigilia, da adattare. Non sono consigli. */
export const PRE_TEMPLATES: { key: string; title: string; text: string; rule: Omit<PreRule, "id" | "on"> }[] = [
  { key: "ht", title: "Gol nel 1° tempo", text: "Almeno un gol nel 1° tempo stimato al 75% o più.",
    rule: { ...EMPTY_PRE, name: "Gol nel 1° tempo", probs: [{ k: "ht05", min: 75, max: null }] } },
  { key: "goals", title: "Partita da gol", text: "Over 2,5 stimato al 60% o più, e uscito in 6 delle ultime 10 di tutte e due.",
    rule: { ...EMPTY_PRE, name: "Partita da gol", probs: [{ k: "o25", min: 60, max: null }], team: [{ who: "both", k: "o25", min: 60, max: null }] } },
  { key: "tight", title: "Partita bloccata", text: "Under 2,5 stimato al 55% o più, e uscito in metà delle ultime 10 di tutte e due.",
    rule: { ...EMPTY_PRE, name: "Partita bloccata", probs: [{ k: "u25", min: 55, max: null }], team: [{ who: "both", k: "u25", min: 50, max: null }] } },
  { key: "fav", title: "Favorita netta", text: "Favorita a quota tra 1,30 e 1,70, stimata al 60% o più.",
    rule: { ...EMPTY_PRE, name: "Favorita netta", favMin: 1.3, favMax: 1.7, probs: [{ k: "fav", min: 60, max: null }] } },
];

const range = (f: { min: number | null; max: number | null }) =>
  f.min !== null && f.max !== null ? `tra ${f.min}% e ${f.max}%` : f.min !== null ? `almeno ${f.min}%` : `al massimo ${f.max}%`;

/** Le condizioni della regola in parole. */
export function preSummary(r: PreRule): string {
  const out: string[] = [];
  for (const f of r.probs) out.push(`${PRE_PROB_LABEL[f.k].toLowerCase()} ${range(f)}`);
  for (const f of r.team) out.push(`${TEAM_LABEL[f.k]} ${range(f)} nelle ultime ${TEAM_N} (${WHO_LABEL[f.who].toLowerCase()})`);
  if (r.favMin !== null && r.favMax !== null) out.push(`favorita a quota tra ${fmtOdd(r.favMin)} e ${fmtOdd(r.favMax)}`);
  else if (r.favMin !== null) out.push(`favorita a quota da ${fmtOdd(r.favMin)}`);
  else if (r.favMax !== null) out.push(`favorita a quota fino a ${fmtOdd(r.favMax)}`);
  if (r.hist) out.push("con il filtro sul passato di una strategia");
  out.push(r.cap ? `al massimo ${r.cap} al giorno` : "tutte quelle che rispettano");
  out.push(r.leagues.length ? r.leagues.map(leagueName).join(", ") : "tutti i campionati");
  return out.join(" · ");
}

const p1 = (v: number) => `${v.toFixed(1).replace(".", ",")}%`;
const int = (v: number) => Math.round(v).toLocaleString("it-IT");

/** Il controllo sul passato in parole (stesso testo nell'editor e nella pagina Avvisi). */
export function CheckView({ c, short }: { c: PreCheck; short?: boolean }) {
  if (!c.n) return <p class="muted pre-check">Negli ultimi 12 mesi nessuna partita avrebbe rispettato questa regola.</p>;
  return (
    <div class="pre-check">
      <p>{short ? "Ultimi 12 mesi: " : "Negli ultimi 12 mesi questa regola avrebbe messo in lista "}<b>{int(c.n)} partite</b>{c.days ? `, circa ${(c.n / c.days).toFixed(1).replace(".", ",")} nei giorni in cui ce n'era almeno una` : ""}.</p>
      <ul>
        {c.ev.map((e) => {
          const gap = e.est !== null ? e.hit - e.est : 0;
          return (
            <li key={e.k}>
              <b>{PRE_PROB_LABEL[e.k]}</b>: è uscito <b>{p1(e.hit)}</b>{e.est !== null && <> · il modello diceva {p1(e.est)}</>} <span class="muted">(±{Math.max(1, Math.round(errPts(e.hit, e.n)))} punti, {int(e.n)} partite)</span>
              {!short && e.est !== null && gap <= -3 && <span class="pre-warn"> Il modello è stato ottimista: conta di più il numero uscito.</span>}
              {!short && e.n < 100 && <span class="pre-warn"> Poche partite: il numero può essere solo caso.</span>}
            </li>
          );
        })}
      </ul>
      {!short && c.noHist && <p class="note">Il filtro sul passato della strategia non entra in questo controllo: i suoi numeri li vedi già nel filtro.</p>}
    </div>
  );
}

export function MyPreRules() {
  const s = useStore();
  const list = usePreRules();
  const live = useRules();
  const [edit, setEdit] = useState<Draft | null>(null);
  useLayer(!!edit, () => setEdit(null));
  const [saved, setSaved] = useState("");
  const store = async (r: Draft) => {
    const cloud = await savePreRule({ ...r, name: r.name.trim() || "Prima del via" });
    setEdit(null);
    setSaved(cloud ? "Regola salvata, anche sull'account. Le partite le trovi in Avvisi." : "Regola salvata su questo dispositivo. Le partite le trovi in Avvisi.");
  };
  const [pick, setPick] = useState(false);
  const start = (r: Draft) => { setSaved(""); setPick(false); setEdit(r); };
  if (edit) return <div class="al-mine" id="prima-del-via"><PreEditor key={edit.id ?? "nuova"} value={edit} onSave={store} onCancel={() => setEdit(null)} leagues={s.leagues.map((l) => l.code)} /></div>;
  return (
    <div class="al-mine" id="prima-del-via">
      <Card title="Prima del via" right={list.length > 0 && list.length < MAX_PRE && !pick ? <button type="button" class="btn primary" onClick={() => { setSaved(""); setPick(true); }}>+ Nuova</button> : undefined}>
        <p class="muted" style="margin-top:0">Le partite di oggi e domani con i numeri che cerchi, nella pagina <a href="#/avvisi">Avvisi</a>.</p>
        {(pick || !list.length) && <Starts items={PRE_TEMPLATES} zero={() => start({ ...EMPTY_PRE, name: `Prima del via ${list.length + 1}` })} pick={(t) => start({ ...t.rule, on: true })} cancel={pick ? () => setPick(false) : undefined} />}
        {saved && <p class="note" role="status">{saved}</p>}
        {list.length > 0 && (
          <ul class="al-rules">
            {list.map((r) => {
              const linked = live.filter((x) => x.pre === r.id);
              return (
                <li key={r.id} class={r.on ? "" : "off"}>
                  <div class="al-rule-txt">
                    <b>{r.name}</b><span class="muted">{preSummary(r)}</span>
                    {linked.length > 0 && <span class="muted">In diretta: {linked.map((x) => `«${x.name}»`).join(", ")}</span>}
                  </div>
                  <div class="al-rule-act">
                    <label class="al-switch"><input type="checkbox" checked={r.on} onChange={() => togglePreRule(r.id)} /> {r.on ? "Attiva" : "Spenta"}</label>
                    <button type="button" class="btn" onClick={() => start(r)}>Modifica</button>
                    <button type="button" class="btn" aria-label={`Elimina ${r.name}`} onClick={() => { if (confirm(`Eliminare «${r.name}»?${linked.length ? " Le strategie in diretta collegate guarderanno di nuovo tutte le partite." : ""}`)) deletePreRule(r.id); }}>Elimina</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}

function PctRow<K extends string>({ f, labels, used, onChange, onRemove, children }: {
  f: PctFilter<K>; labels: Record<K, string>; used: Set<K>; onChange: (x: Partial<PctFilter<K>>) => void; onRemove: () => void; children?: ComponentChildren;
}) {
  return (
    <div class={`al-prob${children ? " pre-team" : ""}`}>
      {children}
      <select class="input" aria-label="Numero" value={f.k} onChange={(e) => onChange({ k: (e.target as HTMLSelectElement).value as K })}>
        {(Object.keys(labels) as K[]).filter((k) => k === f.k || !used.has(k)).map((k) => <option key={k} value={k}>{labels[k]}</option>)}
      </select>
      <IntIn label="almeno %" value={f.min} onValue={(v) => onChange({ min: v })} max={100} />
      <IntIn label="al massimo %" value={f.max} onValue={(v) => onChange({ max: v })} max={100} />
      <button type="button" class="btn" aria-label={`Togli ${labels[f.k]}`} onClick={onRemove}>Togli</button>
    </div>
  );
}

function PreEditor({ value, onSave, onCancel, leagues }: { value: Draft; onSave: (r: Draft) => void; onCancel: () => void; leagues: string[] }) {
  const s = useStore();
  const [r, setR] = useState(value);
  const [busy, setBusy] = useState<string | null>(null);
  const set = <K extends keyof PreRule>(k: K, v: PreRule[K]) => setR((x) => ({ ...x, [k]: v }));
  const toggleLg = (c: string) => set("leagues", r.leagues.includes(c) ? r.leagues.filter((x) => x !== c) : [...r.leagues, c]);
  const usedP = new Set(r.probs.map((f) => f.k));
  const teamKey = (f: TeamFilter) => `${f.who}:${f.k}`;
  const usedT = new Set(r.team.map(teamKey));
  const all = [...r.probs, ...r.team];
  const badPct = all.find((f) => f.min !== null && f.max !== null && f.min > f.max);
  const bad = !hasFilter({ ...r, id: "x" }) ? "Scegli almeno un filtro: senza filtri entrerebbero tutte le partite."
    : all.some((f) => f.min === null && f.max === null) ? "Scrivi almeno un numero per ogni filtro in percentuale, o toglilo."
    : badPct ? "In un filtro il minimo è più alto del massimo."
    : r.favMin !== null && r.favMax !== null && r.favMin > r.favMax ? "La quota minima della favorita è più alta della massima."
    : r.hist && r.hist.win === null && r.hist.roi === null && r.hist.n === null ? "Scrivi almeno un numero per il filtro sul passato, o toglilo." : "";
  const draft = (): PreRule => ({ ...r, id: r.id ?? "x" });
  const valid = r.check && r.check.sig === preSig(r) ? r.check : null;
  const check = async () => {
    setBusy("Controllo le partite dell'ultimo anno…");
    try {
      const c = await runPreCheck(draft(), s.matches, appPreIndex(), todayDay(), (d, t) => setBusy(`Controllo le partite dell'ultimo anno… ${t ? Math.round((100 * d) / t) : 100}%`));
      setR((x) => ({ ...x, check: c }));
      return c;
    } finally { setBusy(null); }
  };
  const save = async () => {
    if (bad) return;
    // il controllo sul passato va con la regola: se manca o è vecchio, si rifà prima di salvare
    const c = valid ?? await check();
    onSave({ ...r, check: c });
  };
  const where = [(r.favMin !== null || r.favMax !== null) && `favorita${r.favMin !== null ? ` da ${fmtOdd(r.favMin)}` : ""}${r.favMax !== null ? ` fino a ${fmtOdd(r.favMax)}` : ""}`, r.leagues.length > 0 && `${r.leagues.length} ${r.leagues.length === 1 ? "campionato" : "campionati"}`].filter(Boolean).join(", ");
  return (
    <Card title={value.id ? "Modifica regola prima del via" : "Nuova regola prima del via"}>
      <form class="al-form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div class="form-grid">
          <label class="span2">Nome<input class="input" maxLength={60} value={r.name} onInput={(e) => set("name", (e.target as HTMLInputElement).value)} /></label>
        </div>

        <p class="al-lab">Stima prima del via</p>
        {r.probs.map((f, i) => (
          <PctRow key={i} f={f} labels={PRE_PROB_LABEL} used={usedP} onChange={(x) => set("probs", r.probs.map((y, j) => (j === i ? { ...y, ...x } : y)))} onRemove={() => set("probs", r.probs.filter((_, j) => j !== i))} />
        ))}
        {r.probs.length < 4 && (
          <button type="button" class="btn al-prob-add" onClick={() => { const k = (Object.keys(PRE_PROB_LABEL) as PreProbKey[]).find((x) => !usedP.has(x))!; set("probs", [...r.probs, { k, min: null, max: null }]); }}>+ Aggiungi una probabilità</button>
        )}
        <Fold title="Ultime partite delle squadre" set={r.team.length ? `${r.team.length} ${r.team.length === 1 ? "filtro" : "filtri"}` : ""} none="nessun filtro">
          <p class="note">Ultime {TEAM_N}: la casa in casa, l'ospite in trasferta.</p>
          {r.team.map((f, i) => (
            <PctRow key={i} f={f} labels={TEAM_LABEL} used={new Set<TeamKey>()} onChange={(x) => set("team", r.team.map((y, j) => (j === i ? { ...y, ...x } : y)))} onRemove={() => set("team", r.team.filter((_, j) => j !== i))}>
              <select class="input" aria-label="Squadra" value={f.who} onChange={(e) => set("team", r.team.map((y, j) => (j === i ? { ...y, who: (e.target as HTMLSelectElement).value as TeamWho } : y)))}>
                {(Object.keys(WHO_LABEL) as TeamWho[]).map((w) => <option key={w} value={w}>{WHO_LABEL[w]}</option>)}
              </select>
            </PctRow>
          ))}
          {r.team.length < 3 && (
            <button type="button" class="btn al-prob-add" onClick={() => {
              const k = (Object.keys(TEAM_LABEL) as TeamKey[]).find((x) => !usedT.has(`both:${x}`)) ?? "o25";
              set("team", [...r.team, { who: "both", k, min: null, max: null }]);
            }}>+ Aggiungi un numero delle squadre</button>
          )}
        </Fold>
        <Fold title="Quali partite" set={where} none="tutte">
          <p class="al-lab">Quota della favorita</p>
          <div class="form-grid">
            <label>Da<DecimalInput class="input" placeholder="—" value={r.favMin} onValue={(v) => set("favMin", v)} /></label>
            <label>A<DecimalInput class="input" placeholder="—" value={r.favMax} onValue={(v) => set("favMax", v)} /></label>
          </div>
          <LeagueChips all={leagues} on={r.leagues} toggle={toggleLg} />
          <p class="note">Quota più bassa tra 1 e 2, media dei bookmaker o quella che scrivi in Mercati.</p>
        </Fold>
        <Fold title="Strategia nel passato" set={r.hist ? "1 filtro" : ""} none="nessun filtro">
          <HistEditor value={r.hist} onValue={(h) => set("hist", h)} />
        </Fold>
        <div class="form-grid ed-cap">
          <IntIn label="Partite al giorno, al massimo (vuoto = tutte)" value={r.cap} onValue={(v) => set("cap", v)} min={1} max={50} />
        </div>

        <p class="al-lab">Sul passato</p>
        {busy ? <p class="muted" role="status">{busy}</p>
          : valid ? <CheckView c={valid} />
          : <p class="muted">Prima di salvare controllo come sarebbe andata negli ultimi 12 mesi: quante partite sarebbero entrate e quante volte è uscito {eventsOf(draft()).map((k) => PRE_PROB_LABEL[k].toLowerCase()).join(", ") || "il risultato"}.</p>}
        {!busy && !bad && !valid && <button type="button" class="btn" onClick={() => { check(); }}>Controlla sul passato</button>}

        <p class="note">Se le partite sono più del massimo restano quelle che superano le soglie con più margine.</p>
        {bad && <p class="note err" role="alert">{bad}</p>}
        <div class="row">
          <button class="btn primary" disabled={!!bad || !!busy}>{busy ? "Controllo…" : "Salva"}</button>
          <button type="button" class="btn" onClick={onCancel}>Annulla</button>
        </div>
      </form>
    </Card>
  );
}

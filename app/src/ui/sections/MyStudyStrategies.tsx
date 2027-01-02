// Le tue strategie (Impostazioni → Sul passato): scritte da chi gioca, misurate con lo stesso calcolo delle strategie pronte.
// Dalla 1.41 tre passi brevi (quando, cosa, quali partite) e il risultato sul passato si aggiorna mentre si sceglie.
import "../editor.css";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { deleteMyRule, onMyRules, rulesState, saveMyRule } from "../../data/myRules";
import { leagueName } from "../../data/store";
import { breakEven, marketLabel, ruleDef, runStrategy, SCORE_LABEL, type Filters, type Market, type Rule, type ScoreCond, type StratId, type StratResult } from "../../stats/strategies";
import { Card, DecimalInput, Seg, fmtOdd, useComm, usePref, useStore } from "../components/common";
import { useMyRules } from "../components/useMyRules";
import { go } from "../router";
import { useLayer } from "../history";
import { DEFAULT, Fold, LiveNumbers, PreNumbers, TrustChip, n1, pct, sgn } from "./stratParts";

/** Bozza passata dalla pagina Strategie ("Copia e modifica"): si apre nell'editor all'arrivo in Impostazioni. */
let draft: Rule | null = null;
export function openDraft(r: Rule) { draft = r; go(["impostazioni"], { tab: "strategie", tipo: "passato" }); }

export function MyStudyStrategies() {
  const s = useStore();
  const [saved] = usePref<Partial<Filters>>("strat.f", {});
  const [commission] = useComm();
  const f: Filters = { ...DEFAULT, ...saved, commission };
  const mine = useMyRules();
  const [edit, setEdit] = useState<Rule | null>(() => { const d = draft; draft = null; return d; });
  // arrivati da "Copia e modifica" con il modulo già aperto: Indietro riporta alla pagina Strategie
  const linked = useRef(!!edit);
  useEffect(() => { if (!edit) linked.current = false; }, [edit]);
  useLayer(!!edit && !linked.current, () => setEdit(null));
  const [openId, setOpenId] = useState("");
  const save = (r: Rule) => { void saveMyRule(r); setEdit(null); setOpenId(r.id); };
  const leagues = s.leagues.filter((l) => s.matches.some((m) => m.lg === l.code));
  if (edit) return <RuleEditor key={edit.id} rule={edit} f={f} leagues={leagues} onSave={save} onCancel={() => setEdit(null)} />;
  return (
    <Card title={`Provate sul passato${mine.length ? ` (${mine.length})` : ""}`} right={mine.length > 0 && mine.length < 30 && <button type="button" class="btn primary" onClick={() => setEdit(newRule())}>+ Nuova</button>}>
      {!mine.length
        ? <div class="my-empty">
            <p>Scegli quando entri e cosa giochi: vedi subito com'è andata nelle partite già giocate.</p>
            <button type="button" class="btn primary" onClick={() => setEdit(newRule())}>+ Nuova strategia</button>
            <p class="note">Oppure parti da una pronta: <b>Copia e modifica</b> nella pagina <a href="#/strategie">Strategie</a>.</p>
          </div>
        : <>
            <div class="my-list">{mine.map((r) => <MyRow key={r.id} rule={r} f={f} open={openId === r.id} onEdit={() => setEdit(r)} onDelete={() => { void deleteMyRule(r.id); }} />)}</div>
            <Where />
            <p class="note">Commissione {String(f.commission).replace(".", ",")}% (si cambia in <a href="#/impostazioni?tab=altro">Impostazioni</a>). Più filtri provi, più è facile trovare un risultato buono solo per fortuna.</p>
          </>}
    </Card>
  );
}

/** Dove sono salvate: solo qui, nell'account o in attesa della rete. */
function Where() {
  const [st, set] = useState(rulesState);
  useEffect(() => onMyRules(() => set(rulesState())), []);
  return <p class="note" role="status">{st === "device" ? <>Sono solo su questo dispositivo: <a href="#/impostazioni?tab=account">accedi</a> per ritrovarle su telefono e computer.</>
    : st === "busy" ? "Salvataggio nel tuo account…" : st === "saved" ? "Salvate nel tuo account: le ritrovi su ogni dispositivo dove accedi." : "Non ancora nel tuo account: si salvano da sole quando torna la rete."}</p>;
}

// ---------- strategie scritte da chi gioca ----------

const RESULT: [Market, string][] = [["1", "Casa"], ["X", "X"], ["2", "Ospite"], ["fav", "Favorita"], ["dog", "Sfavorita"]];
const GOALS: [Market, string][] = [["over", "Over"], ["under", "Under"], ["more", "Altro gol"], ["none", "Nessun gol"]];
const SCORES = Object.entries(SCORE_LABEL) as [ScoreCond, string][];
const LINES = [0.5, 1.5, 2.5, 3.5, 4.5];

export const newRule = (): Rule => ({ id: String(Date.now()), name: "", when: "live", minute: 65, score: "level", favSide: "any", favMin: null, favMax: null, league: "all", side: "lay", market: "X", line: 2.5, myP: null });

/** La strategia pronta riscritta come regola (stessi numeri: lo controllano i test). */
export function builtinRule(id: StratId, f: Filters, minute: number): Rule {
  const fav = f.fav === "strong" ? { favMin: null, favMax: 1.6 } : f.fav === "mid" ? { favMin: 1.61, favMax: 2.2 } : f.fav === "even" ? { favMin: 2.21, favMax: null } : { favMin: null, favMax: null };
  const base: Rule = { ...newRule(), league: f.league, ...fav, when: "pre", score: "any", side: "back" };
  switch (id) {
    case "over25": return { ...base, market: "over", line: 2.5 };
    case "under25": return { ...base, market: "under", line: 2.5 };
    case "layDrawPre": return { ...base, side: "lay", market: "X" };
    case "homeFav": return { ...base, favSide: "h", favMax: Math.min(1.8, base.favMax ?? 1.8), market: "1" };
    case "drawEven": return { ...base, favMin: Math.max(2.3, base.favMin ?? 2.3), market: "X" };
    case "layDrawLive": return { ...base, when: "live", minute, score: f.onlyNil ? "nil" : "level", side: "lay", market: "X" };
    case "goalAt00": return { ...base, when: "live", minute, score: "nil", market: "more" };
    case "noMoreGoals": return { ...base, when: "live", minute, market: "none" };
  }
}

/** Collegamento alle strategie degli avvisi (Impostazioni) con le condizioni già scritte (solo diretta). */
function alertHref(r: Rule) {
  const score = { level: "draw", nil: "nil", favBehind: "favBehind", homeLead: "home", awayLead: "away", any: "any", favLead: "favAhead" }[r.score];
  const a: Record<string, unknown> = { name: r.name || "La mia strategia", from: r.minute, to: Math.min(90, r.minute + 10), score, leagues: r.league === "all" ? [] : [r.league] };
  if (r.favMax !== null) a.favMax = r.favMax;
  return `#/impostazioni?nuova=${encodeURIComponent(JSON.stringify(a))}`;
}

const favText = (r: Rule) => (r.favMin !== null || r.favMax !== null || r.favSide !== "any"
  ? `favorita ${r.favSide === "h" ? "in casa" : r.favSide === "a" ? "in trasferta" : ""} ${r.favMin !== null ? `da ${fmtOdd(r.favMin)}` : ""} ${r.favMax !== null ? `fino a ${fmtOdd(r.favMax)}` : ""}`.replace(/\s+/g, " ").trim() : "");
const whatText = (r: Rule) => `${r.side === "back" ? "Back" : "Lay"} ${marketLabel(r)}${r.when === "live" ? ` dal ${r.minute}', ${SCORE_LABEL[r.score]}` : ", prima del via"}`;
const whereText = (r: Rule) => [favText(r), r.league === "all" ? "" : leagueName(r.league)].filter(Boolean).join(" · ");
/** Il nome proposto se non se ne scrive uno. */
export const autoName = (r: Rule) => `${r.side === "back" ? "Back" : "Lay"} ${marketLabel(r)}${r.when === "live" ? ` dal ${r.minute}'` : " prima del via"}`;

/** Scelta con i tasti: si vede tutto quello che c'è, senza aprire un menu. */
function Chips<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return <div class="ed-chips" role="group" aria-label={label}>{options.map(([k, l]) => <button type="button" key={String(k)} class={`chip${k === value ? " on" : ""}`} aria-pressed={k === value} onClick={() => onChange(k)}>{l}</button>)}</div>;
}

function RuleEditor({ rule, f, leagues, onSave, onCancel }: { rule: Rule; f: Filters; leagues: { code: string; name: string }[]; onSave: (r: Rule) => void; onCancel: () => void }) {
  const s = useStore();
  const [r, setR] = useState<Rule>(rule), [shown, setShown] = useState<Rule>(rule);
  const up = (p: Partial<Rule>) => setR((x) => ({ ...x, ...p }));
  // il conto sul passato aspetta che si finisca di scegliere
  useEffect(() => { const id = setTimeout(() => setShown(r), 200); return () => clearTimeout(id); }, [r]);
  const res = useMemo(() => runStrategy(ruleDef(shown), s.matches, { ...f, minute: shown.minute }), [shown, s.matches, f.commission]);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.scrollIntoView({ block: "start" }); }, []);
  return (
    <div ref={box} class="form-anchor">
      <Card title={rule.name ? "Modifica la strategia" : "Nuova strategia"}>
        <div class="strat-form">
          <p class="strat-short">{whatText(r)}</p>
          <fieldset><legend>Quando entri</legend>
            <Seg label="Quando entri" value={r.when} onChange={(v) => up({ when: v })} options={[["live", "In diretta"], ["pre", "Prima del via"]]} />
            {r.when === "live" && <div class="ed-row">
              <label>Minuto<DecimalInput class="input" value={r.minute} onValue={(v) => up({ minute: v === null ? 65 : Math.round(Math.max(46, Math.min(89, v))) })} /></label>
              <label>Punteggio<select class="input" value={r.score} onChange={(e) => up({ score: (e.target as HTMLSelectElement).value as ScoreCond })}>{SCORES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            </div>}
          </fieldset>
          <fieldset><legend>Cosa giochi</legend>
            <Seg label="Giocata" value={r.side} onChange={(v) => up({ side: v })} options={[["back", "Back (punti)"], ["lay", "Lay (banchi)"]]} />
            <Chips label="Esito" value={r.market} options={RESULT} onChange={(v) => up({ market: v })} />
            <Chips label="Gol" value={r.market} options={GOALS} onChange={(v) => up({ market: v })} />
            {(r.market === "over" || r.market === "under") && <Chips label="Linea dei gol" value={r.line} options={LINES.map((x) => [x, String(x).replace(".", ",")] as [number, string])} onChange={(v) => up({ line: v })} />}
          </fieldset>
          <Fold title="Quali partite" set={whereText(r)} none="tutte">
            <Seg label="Favorita" value={r.favSide} onChange={(v) => up({ favSide: v })} options={[["any", "Tutte"], ["h", "Favorita in casa"], ["a", "Fuori"]]} />
            <div class="ed-row">
              <label>Quota favorita da<DecimalInput class="input" value={r.favMin} placeholder="libera" onValue={(v) => up({ favMin: v })} /></label>
              <label>fino a<DecimalInput class="input" value={r.favMax} placeholder="libera" onValue={(v) => up({ favMax: v })} /></label>
            </div>
            <label>Campionato<select class="input" value={r.league} onChange={(e) => up({ league: (e.target as HTMLSelectElement).value })}><option value="all">Tutti</option>{leagues.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}</select></label>
          </Fold>
          <Result r={res} />
          <div class="ed-row ed-name">
            <label>Nome<input class="input" value={r.name} maxLength={60} placeholder={autoName(r)} onInput={(e) => up({ name: (e.target as HTMLInputElement).value })} /></label>
            <label>La tua stima (%)<DecimalInput class="input" value={r.myP ?? null} placeholder="facoltativa" onValue={(v) => up({ myP: v === null ? null : Math.max(1, Math.min(99, v)) })} /></label>
          </div>
          <div class="strat-actions"><button type="button" class="btn primary" onClick={() => onSave({ ...r, name: r.name.trim() || autoName(r) })}>Salva</button><button type="button" class="btn" onClick={onCancel}>Annulla</button></div>
        </div>
      </Card>
    </div>
  );
}

/** Com'è andata nel passato, in tre numeri, mentre si costruisce la strategia. */
function Result({ r }: { r: StratResult }) {
  const pre = r.def.kind === "pre", half = (v: number | null) => (v === null ? "—" : pre ? sgn(v) : `${Math.round(v)}%`);
  return (
    <div class="ed-res" role="status">
      <div class="ed-res-h"><b>Sul passato</b>{(pre || r.trust === "few") && <TrustChip r={r} />}</div>
      {!r.n ? <p class="muted">Nessuna partita con queste condizioni.</p> : <>
        <div class="kpis pc-k">
          <div class="kpi"><b>{pct(r.p)}</b><span>vincente</span></div>
          {pre ? <div class="kpi"><b class={r.roi! > 0 ? "pos" : r.roi! < 0 ? "neg" : ""}>{sgn(r.roi!)}</b><span>rendimento, ± {n1(r.roiMargin!)}</span></div> : <div class="kpi"><b>{fmtOdd(r.be)}</b><span>in pari a quota</span></div>}
          <div class="kpi"><b>{r.n.toLocaleString("it-IT")}</b><span>partite</span></div>
        </div>
        <p class="note">Prima metà delle partite {half(r.halves[0])}, seconda metà {half(r.halves[1])}: se sono lontane, può essere caso.</p>
      </>}
    </div>
  );
}

/** Una riga per strategia; toccandola si aprono tutti i numeri e i comandi. */
function MyRow({ rule, f, open, onEdit, onDelete }: { rule: Rule; f: Filters; open: boolean; onEdit: () => void; onDelete: () => void }) {
  const s = useStore();
  const def = useMemo(() => ruleDef(rule), [rule]);
  const r = useMemo(() => runStrategy(def, s.matches, { ...f, minute: rule.minute }), [def, s.matches, f.commission]);
  const c = def.kind === "live" || def.exchange ? f.commission : 0;
  const myBe = rule.myP ? breakEven(rule.side, rule.myP / 100, c) : null;
  const [ask, setAsk] = useState(false), where = whereText(rule);
  return (
    <details class="my-strat" open={open}>
      <summary>
        <span class="my-t"><b>{def.name}</b><small>{whatText(rule)}{where ? ` · ${where}` : ""}</small></span>
        {r.n > 0 && <span class="my-n">{def.kind === "pre" ? <><b class={r.roi! > 0 ? "pos" : r.roi! < 0 ? "neg" : ""}>{sgn(r.roi!)}</b><small>rendimento</small></> : <><b>{pct(r.p)}</b><small>vincente</small></>}</span>}
      </summary>
      <div class="my-body">
        <TrustChip r={r} />
        {rule.myP ? <p class="strat-myp">La tua stima: <b>{n1(rule.myP)}%</b> (in pari a quota {fmtOdd(myBe)}) · nel passato <b>{pct(r.p)}</b></p> : null}
        {!r.n ? <p class="empty">Nessuna partita con queste condizioni.</p> : def.kind === "pre" ? <PreNumbers r={r} /> : <LiveNumbers r={r} f={{ ...f, minute: rule.minute }} />}
        <div class="strat-actions">
          <button type="button" class="btn" onClick={onEdit}>Modifica</button>
          {rule.when === "live" && <a class="btn" href={alertHref(rule)}>Crea un avviso</a>}
          {ask ? <><button type="button" class="btn danger" onClick={onDelete}>Sì, elimina</button><button type="button" class="btn" onClick={() => setAsk(false)}>No</button></> : <button type="button" class="btn" onClick={() => setAsk(true)}>Elimina</button>}
        </div>
      </div>
    </details>
  );
}

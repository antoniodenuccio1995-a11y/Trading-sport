// Le tue strategie (Impostazioni): scritte da chi gioca, misurate sul passato con lo stesso calcolo delle strategie pronte.
import { useEffect, useMemo, useState } from "preact/hooks";
import { leagueName } from "../../data/store";
import { breakEven, marketLabel, ruleDef, runStrategy, SCORE_LABEL, type Filters, type Market, type Rule, type ScoreCond, type StratId } from "../../stats/strategies";
import { Card, DecimalInput, Seg, fmtOdd, useComm, usePref, useStore } from "../components/common";
import { go } from "../router";
import { DEFAULT, LiveNumbers, PreNumbers, TrustChip, n1, pct } from "./stratParts";

/** Bozza passata dalla pagina Strategie ("Copia e modifica"): si apre nell'editor all'arrivo in Impostazioni. */
let draft: Rule | null = null;
export function openDraft(r: Rule) { draft = r; go(["impostazioni"], { tab: "strategie" }); }

export function MyStudyStrategies() {
  const s = useStore();
  const [saved] = usePref<Partial<Filters>>("strat.f", {});
  const [commission] = useComm();
  const f: Filters = { ...DEFAULT, ...saved, commission };
  const [mine, setMine] = usePref<Rule[]>("strat.mine", []);
  const [edit, setEdit] = useState<Rule | null>(() => { const d = draft; draft = null; return d; });
  useEffect(() => { if (edit) document.querySelector(".strat-form")?.scrollIntoView({ block: "center" }); }, []);
  const save = (r: Rule) => { setMine(mine.some((x) => x.id === r.id) ? mine.map((x) => (x.id === r.id ? r : x)) : [...mine, r]); setEdit(null); };
  const leagues = s.leagues.filter((l) => s.matches.some((m) => m.lg === l.code));
  return (
    <>
      <Card title={`Da provare sul passato${mine.length ? ` (${mine.length})` : ""}`} right={!edit && mine.length < 30 && <button type="button" class="btn primary" onClick={() => setEdit(newRule())}>+ Nuova</button>}>
        {!mine.length
          ? <p class="empty">Nessuna strategia tua. Tocca <b>+ Nuova</b>, oppure <b>Copia e modifica</b> sotto una strategia pronta nella pagina <a href="#/strategie">Strategie</a>.</p>
          : <p class="note sim-intro">Ogni strategia ha i suoi filtri ed è provata sulle partite del passato. La tua stima resta a parte e non cambia quei numeri. Commissione exchange {String(f.commission).replace(".", ",")}% (si cambia in <a href="#/impostazioni?tab=altro">Impostazioni</a>).</p>}
      </Card>
      {edit && <RuleEditor key={edit.id} rule={edit} leagues={leagues} onSave={save} onCancel={() => setEdit(null)} />}
      {mine.map((r) => <MyCard key={r.id} rule={r} f={f} onEdit={() => { setEdit(r); setTimeout(() => document.querySelector(".strat-form")?.scrollIntoView({ block: "center" }), 50); }} onDelete={() => setMine(mine.filter((x) => x.id !== r.id))} />)}
    </>
  );
}

// ---------- strategie scritte da chi gioca ----------

const MARKETS: [Market, string][] = [["1", "1 (casa)"], ["X", "X (pareggio)"], ["2", "2 (ospite)"], ["fav", "La favorita"], ["dog", "La sfavorita"], ["over", "Over"], ["under", "Under"], ["more", "Almeno un altro gol"], ["none", "Nessun altro gol"]];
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

function RuleEditor({ rule, leagues, onSave, onCancel }: { rule: Rule; leagues: { code: string; name: string }[]; onSave: (r: Rule) => void; onCancel: () => void }) {
  const [r, setR] = useState<Rule>(rule);
  const up = (p: Partial<Rule>) => setR({ ...r, ...p });
  const ou = r.market === "over" || r.market === "under";
  const sel = <T extends string | number>(label: string, value: T, opts: [T, string][], on: (v: T) => void) => (
    <label>{label}
      <select class="input" value={String(value)} onChange={(e) => { const v = (e.target as HTMLSelectElement).value; on((typeof value === "number" ? Number(v) : v) as T); }}>
        {opts.map(([k, t]) => <option key={String(k)} value={String(k)}>{t}</option>)}
      </select>
    </label>
  );
  return (
    <Card title={rule.name ? "Modifica la strategia" : "Nuova strategia"}>
      <div class="filters strat-form">
        <label class="strat-wide">Nome<input class="input" value={r.name} maxLength={60} placeholder="es. Lay X al 65' in Serie A" onInput={(e) => up({ name: (e.target as HTMLInputElement).value })} /></label>
        <label class="strat-kind">Quando entri<Seg label="Quando entri" value={r.when} onChange={(v) => up({ when: v })} options={[["live", "In diretta"], ["pre", "Prima del via"]]} /></label>
        {r.when === "live" && <label>Minuto (46–89)<DecimalInput class="input" value={r.minute} onValue={(v) => up({ minute: v === null ? 65 : Math.round(Math.max(46, Math.min(89, v))) })} /></label>}
        {r.when === "live" && sel("Punteggio al minuto", r.score, SCORES, (v) => up({ score: v }))}
        {sel("Giocata", r.side, [["back", "Back (punti)"], ["lay", "Lay (banchi)"]], (v) => up({ side: v }))}
        {sel("Su cosa", r.market, MARKETS, (v) => up({ market: v }))}
        {ou && sel("Linea dei gol", r.line, LINES.map((x) => [x, String(x).replace(".", ",")] as [number, string]), (v) => up({ line: v }))}
        {sel("Favorita", r.favSide, [["any", "Casa o ospite"], ["h", "In casa"], ["a", "In trasferta"]], (v) => up({ favSide: v }))}
        <label>Quota favorita da<DecimalInput class="input" value={r.favMin} placeholder="nessun limite" onValue={(v) => up({ favMin: v })} /></label>
        <label>Quota favorita fino a<DecimalInput class="input" value={r.favMax} placeholder="nessun limite" onValue={(v) => up({ favMax: v })} /></label>
        {sel("Campionato", r.league, [["all", "Tutti"], ...leagues.map((l) => [l.code, l.name] as [string, string])], (v) => up({ league: v }))}
        <label>La tua stima (%)<DecimalInput class="input" value={r.myP ?? null} placeholder="facoltativa" onValue={(v) => up({ myP: v === null ? null : Math.max(1, Math.min(99, v)) })} /></label>
      </div>
      <p class="note">La tua stima: quante volte su 100 pensi che la giocata sia vincente. La vedi accanto ai numeri del passato.</p>
      <div class="strat-actions"><button type="button" class="btn primary" onClick={() => onSave({ ...r, name: r.name.trim() })}>Salva</button><button type="button" class="btn" onClick={onCancel}>Annulla</button></div>
    </Card>
  );
}

function MyCard({ rule, f, onEdit, onDelete }: { rule: Rule; f: Filters; onEdit: () => void; onDelete: () => void }) {
  const s = useStore();
  const def = useMemo(() => ruleDef(rule), [rule]);
  const r = useMemo(() => runStrategy(def, s.matches, { ...f, minute: rule.minute }), [def, s.matches, f.commission]);
  const fav = rule.favMin !== null || rule.favMax !== null || rule.favSide !== "any"
    ? `favorita ${rule.favSide === "h" ? "in casa" : rule.favSide === "a" ? "in trasferta" : ""} ${rule.favMin !== null ? `da ${fmtOdd(rule.favMin)}` : ""} ${rule.favMax !== null ? `fino a ${fmtOdd(rule.favMax)}` : ""}`.replace(/\s+/g, " ").trim() : "qualsiasi favorita";
  const c = def.kind === "live" || def.exchange ? f.commission : 0;
  const myBe = rule.myP ? breakEven(rule.side, rule.myP / 100, c) : null;
  const [ask, setAsk] = useState(false);
  return (
    <Card title={def.name} right={<TrustChip r={r} />}>
      <p class="strat-short">{rule.side === "back" ? "Back" : "Lay"} {marketLabel(rule)}{rule.when === "live" ? ` dal ${rule.minute}', ${SCORE_LABEL[rule.score]}` : ", prima del via"}</p>
      <p class="muted strat-cond">{rule.league === "all" ? "Tutti i campionati" : leagueName(rule.league)} · {fav}</p>
      {rule.myP ? <p class="strat-myp">La tua stima: <b>{n1(rule.myP)}%</b> (quota di pareggio {fmtOdd(myBe)}) · nel passato <b>{pct(r.p)}</b></p> : null}
      <div class="sub-h">Nel passato</div>
      {!r.n ? <p class="empty">Nessuna partita con queste condizioni.</p> : def.kind === "pre" ? <PreNumbers r={r} /> : <LiveNumbers r={r} f={{ ...f, minute: rule.minute }} />}
      <div class="strat-actions">
        <button type="button" class="btn" onClick={onEdit}>Modifica</button>
        {rule.when === "live" && <a class="btn" href={alertHref(rule)}>Crea un avviso</a>}
        {ask ? <><button type="button" class="btn danger" onClick={onDelete}>Sì, elimina</button><button type="button" class="btn" onClick={() => setAsk(false)}>No</button></> : <button type="button" class="btn" onClick={() => setAsk(true)}>Elimina</button>}
      </div>
    </Card>
  );
}

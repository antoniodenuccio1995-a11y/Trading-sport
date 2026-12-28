// Strategie: come funzionano e cosa è successo nel passato a chi le ha ripetute sempre.
import { useMemo, useState } from "preact/hooks";
import { leagueName } from "../../data/store";
import { breakEven, marketLabel, roiAt, ruleDef, runStrategy, SCORE_LABEL, STRATS, MIN_N, type FavBand, type Filters, type Market, type Rule, type ScoreCond, type StratDef, type StratId, type StratResult } from "../../stats/strategies";
import { pp } from "../../stats/insights";
import { Card, DecimalInput, Seg, fmtOdd, usePref, useStore } from "../components/common";

interface Explain { what: string; win: string; lose: string; trade: string; watch: string }

const EXPLAIN: Record<StratId, Explain> = {
  over25: {
    what: "Back dell'Over 2,5: punti che nella partita ci saranno almeno 3 gol.",
    win: "La partita finisce con 3 gol o più.",
    lose: "Finisce con 0, 1 o 2 gol.",
    trade: "Chi fa trading esce in verde dopo un gol presto. Se resta 0-0, la quota sale minuto dopo minuto: lo stop va deciso prima.",
    watch: "La media dei bookmaker contiene il loro margine: ripetere la giocata alla cieca lo paga ogni volta.",
  },
  under25: {
    what: "Back dell'Under 2,5: punti che i gol saranno al massimo 2.",
    win: "La partita finisce con 0, 1 o 2 gol.",
    lose: "Arriva il terzo gol.",
    trade: "Il tempo lavora per te: senza gol la quota dell'Under scende e si può uscire in verde prima della fine. Un gol presto la fa salire molto.",
    watch: "Quote basse: vinci spesso ma poco, e una partita da 3 gol cancella più vincite.",
  },
  layDrawPre: {
    what: "Lay del pareggio: fai da banco a chi punta sulla X. Rischi la responsabilità, cioè puntata × (quota − 1).",
    win: "Una delle due squadre vince.",
    lose: "Finisce in parità: paghi la responsabilità.",
    trade: "È il classico \"lay the draw\": lay prima del via, poi al primo gol la quota della X sale e si chiude con un back della X, in verde.",
    watch: "Lo 0-0 che dura: ogni minuto senza gol la quota della X scende e la perdita aperta cresce. Qui si usa la quota Betfair in chiusura: il lay reale costa un tick in più.",
  },
  homeFav: {
    what: "Back della squadra di casa quando è nettamente favorita (quota 1,80 o meno in chiusura).",
    win: "Vince la squadra di casa.",
    lose: "Pareggio o vittoria dell'ospite.",
    trade: "Chi fa trading entra spesso dopo un gol subito dalla favorita, quando la quota sale. Quel caso non si può misurare: l'archivio non ha le quote in diretta.",
    watch: "Quote basse: vinci spesso ma poco. Due o tre pareggi di fila bruciano molte vincite.",
  },
  drawEven: {
    what: "Back del pareggio quando nessuna delle due è favorita (1 e 2 entrambe da 2,30 in su).",
    win: "Finisce in parità.",
    lose: "Vince una delle due.",
    trade: "Se resta in parità la quota della X scende col passare dei minuti e si può uscire in verde prima della fine. Un gol la fa salire.",
    watch: "Il pareggio esce circa una volta su quattro: servono molte partite per capire se il rendimento è vero o caso.",
  },
  layDrawLive: {
    what: "Al minuto scelto la partita è in parità (0-0, 1-1…) e banchi il pareggio.",
    win: "Arriva un gol e la partita non finisce in parità.",
    lose: "Resta in parità fino alla fine, oppure dopo un gol arriva il pari.",
    trade: "Perché al 65': la quota della X è già scesa, quindi la responsabilità è più bassa che a inizio gara, ma restano 25 minuti più il recupero per un gol. Al gol la X sale molto e si chiude con un back della X, in verde, senza aspettare la fine.",
    watch: "Ogni minuto senza gol la quota della X scende e la perdita aperta cresce: decidi prima fino a che minuto resti dentro.",
  },
  goalAt00: {
    what: "Sullo 0-0 al minuto scelto, back dell'Over 0,5: punti che arrivi almeno un gol.",
    win: "Arriva un gol prima della fine.",
    lose: "Finisce 0-0.",
    trade: "Più tardi entri, più alta è la quota ma meno tempo resta. Al gol la giocata è chiusa: non serve fare altro.",
    watch: "Sul finale una partita bloccata resta spesso bloccata: guarda il ritmo, non solo il minuto.",
  },
  noMoreGoals: {
    what: "Al minuto scelto, back dell'Under della linea successiva (sull'1-0 al 70', Under 1,5): punti che il punteggio non cambi più.",
    win: "Non arrivano altri gol.",
    lose: "Arriva un gol, di chiunque.",
    trade: "Il tempo lavora per te: la quota scende minuto dopo minuto e si può uscire prima della fine.",
    watch: "Quote molto basse: un solo gol cancella molte vincite. Le espulsioni e i recuperi lunghi cambiano tutto.",
  },
};

const GLOSSARY: [string, string][] = [
  ["Back", "Punti su un esito: vinci se esce."],
  ["Lay", "Fai da banco: vinci se l'esito non esce. Rischi la responsabilità: puntata × (quota − 1)."],
  ["ROI (rendimento)", "Quanto guadagni o perdi in media per ogni euro rischiato. −5% vuol dire 5 centesimi persi ogni euro, ripetendo la giocata."],
  ["Edge", "Il vantaggio sulla quota: probabilità vera contro quella che la quota dice. Con il 55% vero e quota 2,00 (che dice 50%), l'edge è +10%."],
  ["Hedge", "Copertura: chiudere o coprire una posizione per bloccare un profitto o fermare una perdita."],
  ["Quota di pareggio", "La quota alla quale la giocata, ripetuta, non guadagna e non perde. Nel back serve una quota più alta; nel lay più bassa."],
  ["Pattern", "Una situazione che si ripete (es. \"parità al 65'\" o \"favorita netta in casa\") di cui si misura cosa è successo nel passato."],
  ["Commissione", "La parte delle vincite che trattiene l'exchange. I bookmaker non la chiedono, ma il loro margine è già dentro la quota."],
];

const FAV: [FavBand, string][] = [["all", "Tutte le partite"], ["strong", "Favorita netta (fino a 1,60)"], ["mid", "Favorita leggera (1,61–2,20)"], ["even", "Equilibrate (oltre 2,20)"]];
const MINUTES = [50, 55, 60, 65, 70, 75, 80];

const n1 = (v: number) => v.toFixed(1).replace(".", ",");
const sgn = (v: number) => `${v < 0 ? "−" : v > 0 ? "+" : ""}${n1(Math.abs(v))}%`;
const eur = (v: number) => `${v < 0 ? "−" : v > 0 ? "+" : ""}${Math.abs(v).toFixed(2).replace(".", ",")} €`;
const pct = (v: number) => `${Math.round(v * 100)}%`;
const nMatch = (n: number) => `${n.toLocaleString("it-IT")} ${n === 1 ? "partita" : "partite"}`;

const DEFAULT: Filters = { league: "all", fav: "all", minute: 65, onlyNil: false, commission: 5 };

export function StrategiesPage() {
  const s = useStore();
  const [kind, setKind] = usePref<"pre" | "live">("strat.kind", "live");
  const [saved, setSaved] = usePref<Partial<Filters>>("strat.f", {});
  const [mins, setMins] = usePref<Partial<Record<StratId, number>>>("strat.min", {});
  const [mine, setMine] = usePref<Rule[]>("strat.mine", []);
  const [edit, setEdit] = useState<Rule | null>(null);
  const save = (r: Rule) => { setMine(mine.some((x) => x.id === r.id) ? mine.map((x) => (x.id === r.id ? r : x)) : [...mine, r]); setEdit(null); };
  const copy = (d: StratDef, minute: number) => { setEdit({ ...builtinRule(d.id as StratId, f, minute), id: String(Date.now()), name: `${d.name} (mia)` }); scrollTo({ top: 0 }); };
  const f: Filters = { ...DEFAULT, ...saved };
  const set = (p: Partial<Filters>) => setSaved({ ...saved, ...p });
  const leagues = s.leagues.filter((l) => s.matches.some((m) => m.lg === l.code));
  return (
    <>
      <div class="page-head"><h1>Strategie</h1></div>
      <p class="lead-line">Come funziona ogni strategia e cosa è successo nel passato a chi l'ha ripetuta sempre, partita dopo partita.</p>

      <Card title="Filtri">
        <div class="filters">
          <label class="strat-kind">Quando entri<Seg label="Quando entri" value={kind} onChange={setKind} options={[["live", "In diretta"], ["pre", "Prima del via"]]} /></label>
          <label>Campionato
            <select class={`input${f.league !== "all" ? " on" : ""}`} value={f.league} onChange={(e) => set({ league: (e.target as HTMLSelectElement).value })}>
              <option value="all">Tutti</option>
              {leagues.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
            </select>
          </label>
          <label>Quota della favorita
            <select class={`input${f.fav !== "all" ? " on" : ""}`} value={f.fav} onChange={(e) => set({ fav: (e.target as HTMLSelectElement).value as FavBand })}>
              {FAV.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
            </select>
          </label>
          <label>Commissione exchange (%)<DecimalInput class="input" value={f.commission} onValue={(v) => set({ commission: v === null ? 5 : Math.max(0, Math.min(20, v)) })} /></label>
        </div>
        <p class="note">La favorita si guarda dalle quote 1 e 2 di chiusura. La commissione vale per le giocate su exchange (Betfair, Betflag); i bookmaker hanno già il margine nella quota.</p>
      </Card>

      {edit && <RuleEditor key={edit.id} rule={edit} leagues={leagues} onSave={save} onCancel={() => setEdit(null)} />}
      <Card title={`Le tue strategie${mine.length ? ` (${mine.length})` : ""}`} right={!edit && mine.length < 30 && <button type="button" class="btn primary" onClick={() => setEdit(newRule())}>+ Nuova</button>}>
        {!mine.length
          ? <p class="empty">Nessuna strategia tua. Tocca <b>+ Nuova</b> o <b>Copia e modifica</b> sotto una strategia pronta.</p>
          : <p class="note sim-intro">Ognuna ha i suoi filtri (campionato e quota della favorita): quelli in alto valgono solo per le strategie pronte. La tua stima resta separata dai numeri del passato.</p>}
      </Card>
      {mine.map((r) => <MyCard key={r.id} rule={r} f={f} onEdit={() => { setEdit(r); scrollTo({ top: 0 }); }} onDelete={() => setMine(mine.filter((x) => x.id !== r.id))} />)}

      <div class="sub-h strat-ready">Strategie pronte</div>
      {STRATS.filter((d) => d.kind === kind).map((d) => {
        const minute = mins[d.id as StratId] ?? d.minute ?? 65;
        return <StratCard key={d.id} def={d} f={{ ...f, minute }} onMinute={(v) => setMins({ ...mins, [d.id]: v })} onNil={(v) => set({ onlyNil: v })} onCopy={() => copy(d, minute)} />;
      })}

      <Card title="Le parole del trading">
        <dl class="strat-gloss">{GLOSSARY.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      </Card>

      <p class="note">
        {kind === "live"
          ? "In diretta: l'archivio ha i minuti dei gol (stagione in corso in quasi tutti i campionati, più le stagioni passate di Austria e Danimarca) ma non le quote in diretta. Per questo si misura quanto spesso la giocata è vincente e la quota di pareggio: confrontala con la quota che trovi sull'exchange."
          : "Prima della partita: quote di chiusura dell'archivio, dal 2021/22 (Betfair dal 2024/25)."}
        {" "}Ogni trade vale 1 di rischio ed è tenuto fino alla fine, senza uscite a metà. Sono letture del passato: non dicono cosa succederà. Più filtri provi, più è facile trovare un risultato positivo per caso.
      </p>
      {f.league !== "all" && <p class="note">Campionato: {leagueName(f.league)}.</p>}
    </>
  );
}

function TrustChip({ r }: { r: StratResult }) {
  if (r.trust === "few") return <span class="chip strat-few">Pochi dati</span>;
  if (r.def.kind === "live") return <span class="chip">Base: {nMatch(r.n)}</span>;
  if (r.trust === "noise") return <span class="chip strat-noise">Può essere caso</span>;
  return <span class={`chip ${r.roi! > 0 ? "strat-up" : "strat-down"}`}>{r.roi! > 0 ? "Positivo oltre il caso" : "Negativo oltre il caso"}</span>;
}

function StratCard({ def, f, onMinute, onNil, onCopy }: { def: StratDef; f: Filters; onMinute: (v: number) => void; onNil: (v: boolean) => void; onCopy: () => void }) {
  const s = useStore();
  const r = useMemo(() => runStrategy(def, s.matches, f), [def, s.matches, f.league, f.fav, f.minute, f.onlyNil, f.commission]);
  const ex = EXPLAIN[def.id as StratId];
  return (
    <Card title={def.name} right={<TrustChip r={r} />}>
      <p class="strat-short">{def.short}{def.kind === "live" ? ` dal ${f.minute}'` : ""}</p>
      <dl class="strat-how">
        <div><dt>Cosa fai</dt><dd>{ex.what}</dd></div>
        <div><dt>Vincente se</dt><dd>{ex.win}</dd></div>
        <div><dt>Perdente se</dt><dd>{ex.lose}</dd></div>
        <div><dt>Come si esce</dt><dd>{ex.trade}</dd></div>
        <div><dt>Attenzione</dt><dd>{ex.watch}</dd></div>
      </dl>
      {def.kind === "live" && (
        <div class="strat-ctl">
          <label>Minuto di entrata
            <select class="input" value={f.minute} onChange={(e) => onMinute(Number((e.target as HTMLSelectElement).value))}>
              {MINUTES.map((x) => <option key={x} value={x}>{x}'</option>)}
            </select>
          </label>
          {def.id === "layDrawLive" && <label class="strat-check"><input type="checkbox" checked={f.onlyNil} onChange={(e) => onNil((e.target as HTMLInputElement).checked)} />Solo sullo 0-0</label>}
        </div>
      )}
      <div class="sub-h">Nel passato</div>
      {!r.n ? <p class="empty">Nessuna partita con questi filtri.</p> : def.kind === "pre" ? <PreNumbers r={r} /> : <LiveNumbers r={r} f={f} />}
      <div class="strat-actions"><button type="button" class="btn" onClick={onCopy}>Copia e modifica</button></div>
    </Card>
  );
}

function PreNumbers({ r }: { r: StratResult }) {
  return (
    <>
      <div class="kpis strat-kpis">
        <div class="kpi"><b class={r.roi! > 0 ? "pos" : r.roi! < 0 ? "neg" : ""}>{sgn(r.roi!)}</b><span>rendimento sul rischio (± {n1(r.roiMargin!)} punti)</span></div>
        <div class="kpi"><b>{pct(r.p)}</b><span>trade vincenti</span></div>
        <div class="kpi"><b>{fmtOdd(r.avgOdds)}</b><span>quota media</span></div>
        <div class="kpi"><b>{eur(r.roi! * 10)}</b><span>ogni 100 trade da 10 € (base: {nMatch(r.n)})</span></div>
        <div class="kpi"><b>{r.lossRun}</b><span>trade perdenti di fila, la serie peggiore</span></div>
      </div>
      <p class="note">Quota: {r.def.oddsLabel}{r.def.exchange ? ", commissione inclusa" : ""}. Prima metà delle partite {r.halves[0] === null ? "—" : sgn(r.halves[0])}, seconda metà {r.halves[1] === null ? "—" : sgn(r.halves[1])}.</p>
      <details class="strat-more">
        <summary>Stagione per stagione</summary>
        <div class="tw"><table class="t">
          <thead><tr><th class="l">Stagione</th><th>Partite</th><th>Vincenti</th><th>Rendimento</th></tr></thead>
          <tbody>{r.seasons.map((x) => <tr key={x.season}><td class="l">{x.season}</td><td>{x.n}</td><td>{Math.round(x.win)}%</td><td class={x.roi! > 0 ? "pos" : x.roi! < 0 ? "neg" : ""}>{x.roi === null ? "—" : sgn(x.roi)}</td></tr>)}</tbody>
        </table></div>
      </details>
    </>
  );
}

function LiveNumbers({ r, f }: { r: StratResult; f: Filters }) {
  const [odds, setOdds] = useState<number | null>(null);
  const lay = r.def.side === "lay";
  const mine = odds && odds > 1 ? roiAt(r.def.side, odds, r.p, f.commission) : null;
  const near = odds && r.beLow !== null && r.beHigh !== null && odds >= r.beLow && odds <= r.beHigh;
  return (
    <>
      <div class="kpis strat-kpis">
        <div class="kpi"><b>{pct(r.p)}</b><span>vincente ({r.wins.toLocaleString("it-IT")} su {nMatch(r.n)})</span></div>
        <div class="kpi"><b>{fmtOdd(r.be)}</b><span>quota di pareggio (tra {fmtOdd(r.beLow)} e {fmtOdd(r.beHigh)})</span></div>
        {r.goalAfter !== null && <div class="kpi"><b>{pct(r.goalAfter)}</b><span>arriva almeno un gol dopo il {f.minute}'</span></div>}
      </div>
      <p class="strat-read">
        {lay ? `In media si perde bancando sopra ${fmtOdd(r.be)}: più bassa è la quota del lay, meglio è.` : `In media si perde entrando sotto ${fmtOdd(r.be)}: serve una quota più alta.`}
        {" "}Commissione {String(f.commission).replace(".", ",")}% inclusa.
      </p>
      <div class="strat-ctl">
        <label>La quota che trovi di solito<DecimalInput class="input" value={odds} onValue={setOdds} placeholder={lay ? "es. 2,10" : "es. 1,80"} /></label>
        {mine !== null && (
          <p class="strat-mine">
            <b class={mine > 0 ? "pos" : mine < 0 ? "neg" : ""}>{sgn(mine)}</b> sul rischio a quota {fmtOdd(odds)}
            {near ? " · vicino alla pari: la differenza può essere caso." : ""}
          </p>
        )}
      </div>
      {r.n >= MIN_N && r.halves[0] !== null && r.halves[1] !== null && (
        <p class="note">Prima metà delle partite vincente {pp("nel", r.halves[0] / 100)}, seconda metà {pp("nel", r.halves[1] / 100)}.</p>
      )}
    </>
  );
}

// ---------- strategie scritte da chi gioca ----------

const MARKETS: [Market, string][] = [["1", "1 (casa)"], ["X", "X (pareggio)"], ["2", "2 (ospite)"], ["fav", "La favorita"], ["dog", "La sfavorita"], ["over", "Over"], ["under", "Under"], ["more", "Almeno un altro gol"], ["none", "Nessun altro gol"]];
const SCORES = Object.entries(SCORE_LABEL) as [ScoreCond, string][];
const LINES = [0.5, 1.5, 2.5, 3.5, 4.5];

const newRule = (): Rule => ({ id: String(Date.now()), name: "", when: "live", minute: 65, score: "level", favSide: "any", favMin: null, favMax: null, league: "all", side: "lay", market: "X", line: 2.5, myP: null });

/** La strategia pronta riscritta come regola (stessi numeri: lo controllano i test). */
function builtinRule(id: StratId, f: Filters, minute: number): Rule {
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
      <p class="note">La tua stima è la probabilità che pensi abbia la giocata: l'app la mette accanto ai numeri del passato, senza cambiarli.</p>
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

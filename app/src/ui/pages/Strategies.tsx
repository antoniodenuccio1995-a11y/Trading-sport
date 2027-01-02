// Strategie: come funzionano e cosa è successo nel passato a chi le ha ripetute sempre.
import { useMemo } from "preact/hooks";
import { leagueName } from "../../data/store";
import { runStrategy, STRATS, type FavBand, type Filters, type StratDef, type StratId } from "../../stats/strategies";
import { Card, DecimalInput, Seg, useComm, usePref, useStore } from "../components/common";
import { useMyRules } from "../components/useMyRules";
import { builtinRule, newRule, openDraft } from "../sections/MyStudyStrategies";
import { DEFAULT, LiveNumbers, PreNumbers, StratHead, TrustChip } from "../sections/stratParts";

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
  ["In pari a quota", "La quota alla quale la giocata, ripetuta, non guadagna e non perde. Nel back serve una quota più alta; nel lay più bassa."],
  ["Pattern", "Una situazione che si ripete (es. \"parità al 65'\" o \"favorita netta in casa\") di cui si misura cosa è successo nel passato."],
  ["Commissione", "La parte delle vincite che trattiene l'exchange. I bookmaker non la chiedono, ma il loro margine è già dentro la quota."],
];

const FAV: [FavBand, string][] = [["all", "Tutte le partite"], ["strong", "Favorita netta (fino a 1,60)"], ["mid", "Favorita leggera (1,61–2,20)"], ["even", "Equilibrate (oltre 2,20)"]];
const MINUTES = [50, 55, 60, 65, 70, 75, 80];

export function StrategiesPage() {
  const s = useStore();
  const [kind, setKind] = usePref<"pre" | "live">("strat.kind", "live");
  const [saved, setSaved] = usePref<Partial<Filters>>("strat.f", {});
  const [mins, setMins] = usePref<Partial<Record<StratId, number>>>("strat.min", {});
  const mine = useMyRules();
  const copy = (d: StratDef, minute: number) => openDraft({ ...builtinRule(d.id as StratId, f, minute), id: String(Date.now()), name: `${d.name} (mia)` });
  const [commission, setComm] = useComm();
  const f: Filters = { ...DEFAULT, ...saved, commission };
  const set = (p: Partial<Filters>) => setSaved({ ...saved, ...p });
  const leagues = s.leagues.filter((l) => s.matches.some((m) => m.lg === l.code));
  return (
    <>
      <StratHead active="strategie" />
      <p class="lead-line">Come funziona ogni strategia e quanto ha reso nel passato. Pro e contro di una partita: nella sua pagina, scheda Strategie.</p>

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
          <label>Commissione exchange (%)<DecimalInput class="input" value={f.commission} onValue={setComm} /></label>
        </div>
        <p class="note">Favorita: la quota più bassa prima del via. La commissione conta solo sugli exchange ed è la stessa in tutta l'app.</p>
      </Card>

      <Card title="Le tue strategie" right={mine.length ? <a class="btn" href="#/impostazioni?tab=strategie">Apri</a> : <button type="button" class="btn" onClick={() => openDraft(newRule())}>+ Nuova</button>}>
        <p class="muted" style="margin:0">{mine.length ? `Ne hai ${mine.length === 1 ? "una" : mine.length}, in Impostazioni.` : "Si creano in Impostazioni."}</p>
      </Card>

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
          ? "In diretta non abbiamo le quote: vedi quante volte la giocata è vincente e la quota minima per non perderci."
          : "Quote di poco prima del via, dal 2021/22."}
        {" "}Numeri del passato, non certezze. Più filtri provi, più è facile trovare un risultato buono solo per fortuna.
      </p>
      {f.league !== "all" && <p class="note">Campionato: {leagueName(f.league)}.</p>}
    </>
  );
}


function StratCard({ def, f, onMinute, onNil, onCopy }: { def: StratDef; f: Filters; onMinute: (v: number) => void; onNil: (v: boolean) => void; onCopy: () => void }) {
  const s = useStore();
  const r = useMemo(() => runStrategy(def, s.matches, f), [def, s.matches, f.league, f.fav, f.minute, f.onlyNil, f.commission]);
  const ex = EXPLAIN[def.id as StratId];
  return (
    <Card title={def.name} right={<TrustChip r={r} />}>
      <p class="strat-short">{def.short}{def.kind === "live" ? ` dal ${f.minute}'` : ""}</p>
      <details class="strat-more strat-howbox">
        <summary>Come funziona</summary>
      <dl class="strat-how">
        <div><dt>Cosa fai</dt><dd>{ex.what}</dd></div>
        <div><dt>Vincente se</dt><dd>{ex.win}</dd></div>
        <div><dt>Perdente se</dt><dd>{ex.lose}</dd></div>
        <div><dt>Come si esce</dt><dd>{ex.trade}</dd></div>
        <div><dt>Attenzione</dt><dd>{ex.watch}</dd></div>
      </dl>
      </details>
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


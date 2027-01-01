// Impostazioni, in quattro schede: le tue strategie, "Cosa vedere" (vista semplice, sezioni e colonne), le altre preferenze e l'account.
import { useEffect, useState } from "preact/hooks";
import { syncRules } from "../../data/alerts";
import { fulvioCmd, getPrefs, setFulvioOn } from "../../assistant/prefs";
import { NAME } from "../../assistant/name";
import { hiddenIn, isHidden, LAYOUT_PAGES, mineIn, SECTIONS, setFull, setHidden, showAll, useLayout, type SectionDef } from "../../data/layout";
import { Card, DecimalInput, SubTabs, Tabs, useComm } from "../components/common";
import { EyeOff } from "../components/layout";
import { useSession } from "../components/session";
import { MyStudyStrategies } from "../sections/MyStudyStrategies";
import { href, useRoute } from "../router";
import { GLOBE_STYLES, getGlobeStyle, setGlobeStyle } from "../sections/globePalettes";
import { MyStrategies } from "../sections/MyStrategies";
import { MyPreRules } from "../sections/MyPreRules";
import { Account } from "../sections/Account";

const TABS: [string, string][] = [["strategie", "Le tue strategie"], ["vedere", "Cosa vedere"], ["altro", "Altre"], ["account", "Account"]];

const KINDS: [string, string][] = [["passato", "Sul passato"], ["prima", "Prima del via"], ["diretta", "Avvisi in diretta"]];
/** Le tue strategie, un tipo per volta (1.41). ?nuova= (dalla pagina Strategie) porta agli avvisi in diretta. */
function Strategies({ q }: { q: URLSearchParams }) {
  const session = useSession();
  useEffect(() => { if (session) syncRules(); }, [session?.user.id]);
  const k = q.get("nuova") ? "diretta" : KINDS.find(([x]) => x === q.get("tipo"))?.[0] ?? "passato";
  return (
    <>
      <SubTabs label="Tipo di strategia" tabs={KINDS} active={k} link={(x) => href(["impostazioni"], { tab: "strategie", tipo: x })} />
      {k === "passato" ? <MyStudyStrategies /> : k === "prima" ? <MyPreRules /> : <MyStrategies />}
    </>
  );
}

export function SettingsPage() {
  const { full, hidden } = useLayout();
  const route = useRoute();
  const q = route.q.get("tab");
  const tab = TABS.some(([k]) => k === q) ? q! : "strategie";
  const total = hidden.length;
  // aperte all'arrivo le pagine con qualcosa di nascosto; poi le apre e chiude solo chi usa l'app
  // (così riaccendendo l'ultima sezione l'elenco non si chiude sotto il dito)
  const [openAtStart] = useState(() => new Set(LAYOUT_PAGES.filter((p) => mineIn(p.key).length).map((p) => p.key)));
  return (
    <>
      <div class="page-head"><h1>Impostazioni</h1></div>
      <Tabs tabs={TABS} active={tab} link={(k) => href(["impostazioni"], { tab: k })} fit />
      {tab === "strategie" && <Strategies q={route.q} />}
      {tab === "account" && <Account />}
      {tab === "vedere" && <Card title="Cosa vedere" tour="vis" right={full && total ? <button type="button" class="btn" onClick={() => showAll()}>Mostra tutto ({total})</button> : undefined}>
        <button type="button" role="switch" aria-checked={full} class={`vis-row vis-full${full ? "" : " off"}`} onClick={() => setFull(!full)}>
          <span>Tutti i numeri<small class="muted">Spento: vista semplice, solo i riquadri principali. Gli altri si aprono in fondo a ogni pagina.</small></span>
          <em class={`vis-sw${full ? " on" : ""}`} aria-hidden="true" />
        </button>
        <p class="muted vis-intro">Spegni le sezioni che non ti servono: i calcoli non cambiano. Puoi farlo anche sul posto
          con <span class="vis-eye" aria-label="occhio barrato"><EyeOff size={15} /></span>; in fondo a ogni pagina ritrovi quelle nascoste.</p>
        {LAYOUT_PAGES.map((pg) => {
          const all = SECTIONS.filter((s) => s.page === pg.key), off = hiddenIn(pg.key);
          const tabs = pg.tabs ?? [["", ""] as [string, string]];
          return (
            <details key={pg.key} class="vis-page" open={openAtStart.has(pg.key)}>
              <summary>
                <span>{pg.label}</span>
                <span class="muted vis-count">{off.length ? `${all.length - off.length} accese su ${all.length}` : `${all.length} sezioni, tutte accese`}</span>
              </summary>
              {tabs.map(([tab, tabLabel]) => {
                const list = all.filter((s) => !pg.tabs || s.tab === tab);
                if (!list.length) return null;
                return (
                  <div key={tab || pg.key}>
                    {tabLabel && <div class="vis-tab">{tabLabel}</div>}
                    {list.map((s) => <VisRow key={s.cid} s={s} />)}
                  </div>
                );
              })}
              {off.length > 0 && <div class="vis-actions"><button type="button" class="btn" onClick={() => showAll(pg.key)}>Accendi tutto in questa pagina</button></div>}
            </details>
          );
        })}
        <p class="note">Scelte salvate in questo browser; con l'accesso ti seguono su tutti i dispositivi.</p>
      </Card>}
      {tab === "altro" && <Card title="Altre impostazioni">
        <dl class="kv vis-other">
          <dt>Tema e colori</dt><dd>In fondo al menu laterale (sul telefono: tasto ☰ in alto).</dd>
          <dt>Commissione dell'exchange</dt>
          <dd><CommPick /><small class="muted">Quanto trattiene l'exchange sulle vincite. La trovi nel tuo conto. Vale in tutta l'app; sui bookmaker non c'è.</small></dd>
          <dt>Stile del globo</dt>
          <dd><GlobeStylePick /><small class="muted">Nella pagina Partite, sui temi scuri. Sui temi chiari il globo ha i colori di un atlante.</small></dd>
          <dt>Campionati preferiti</dt><dd>Con la stella nella pagina di ogni campionato: poi in Partite puoi vedere solo quelli.</dd>
          <dt>Il capitano</dt>
          <dd><button type="button" class="btn" onClick={() => { const on = getPrefs().on; setFulvioOn(true); setTimeout(() => fulvioCmd({ kind: "panel" }), on ? 0 : 1500); }}>Apri il pannello di {NAME}</button></dd>
        </dl>
      </Card>}
    </>
  );
}

function VisRow({ s }: { s: SectionDef }) {
  const on = !isHidden(s.cid);
  return (
    <button type="button" role="switch" aria-checked={on} class={`vis-row${on ? "" : " off"}`} data-cid={s.cid} onClick={() => setHidden(s.cid, on)}>
      <span>{s.label}</span>
      <small class="muted">{on ? "Accesa" : "Spenta"}</small>
      <em class={`vis-sw${on ? " on" : ""}`} aria-hidden="true" />
    </button>
  );
}

function CommPick() {
  const [c, setC] = useComm();
  return <label class="comm-pick"><DecimalInput class="input" aria-label="Commissione dell'exchange in percentuale" value={c} onValue={setC} /> %</label>;
}

function GlobeStylePick() {
  const [v, setV] = useState(getGlobeStyle);
  return (
    <div class="gstyle" role="radiogroup" aria-label="Stile del globo">
      {Object.entries(GLOBE_STYLES).map(([k, st]) => (
        <button key={k} type="button" role="radio" aria-checked={v === k} class={v === k ? "on" : ""} onClick={() => { setGlobeStyle(k); setV(k); }}>
          <i style={`background:${st.preview}`} aria-hidden="true" /><span>{st.label}</span>
        </button>
      ))}
    </div>
  );
}

import { useEffect, useMemo, useState } from "preact/hooks";
import { Card, Loading, useStore, usePref } from "./components/common";
import { DataStatus } from "./pages/DataStatus";
import { Home } from "./pages/Home";
import { League } from "./pages/League";
import { MatchPage } from "./pages/Match";
import { Personal } from "./pages/Personal";
import { Team } from "./pages/Team";
import { TradesPage } from "./pages/Trades";
import { Schedina } from "./pages/Schedina";
import { AlertsPage } from "./pages/Alerts";
import { useAlertModelSync } from "../data/alerts";
import { SettingsPage } from "./pages/Settings";
import { StrategiesPage } from "./pages/Strategies";
import { CreatorGate } from "./pages/CreatorGate";
import { useIsAdmin } from "../admin/access";
import { PageHidden } from "./components/layout";
import { useLegs } from "../data/schedina";
import { requestServerRefresh } from "../data/store";
import { Flag, TeamBadge } from "./components/badge";
import { Stadium } from "./components/Stadium";
import { IcoBall, IcoBell, IcoBook, IcoFolder, IcoGrowth, IcoMenu, IcoRefresh, IcoSlip, IcoSliders, IcoStrategy, IcoUser } from "./components/icons";
import { InstallButton } from "./components/Install";
import { ChartTips } from "./components/charts";
import { UpdateNotice } from "./components/UpdateNotice";
import { go, href, useRoute } from "./router";
import { fulvioCmd, getPrefs, onPrefs, resetTours, setFulvioOn } from "../assistant/prefs";
import type { FunctionComponent } from "preact";
import { NAME } from "../assistant/name";

type Theme = "auto" | "telecronaca" | "diurna" | "notturna" | "azzurri" | "classica";
const THEMES: { key: Theme; label: string; preview: string }[] = [
  { key: "auto", label: "Auto", preview: "linear-gradient(135deg, #e3ebe4 0 50%, #040915 50%)" },
  { key: "telecronaca", label: "Telecronaca", preview: "linear-gradient(115deg, #040915 0 58%, #ffd400 58% 70%, #0b1631 70%)" },
  { key: "diurna", label: "Diurna", preview: "linear-gradient(180deg, rgba(255,255,255,.1), rgba(255,255,255,.55)), repeating-linear-gradient(90deg, #4f9a57 0 6px, #468f4e 6px 12px)" },
  { key: "notturna", label: "Notturna", preview: "radial-gradient(circle at 18% 0, rgba(255,240,200,.75), transparent 55%), linear-gradient(rgba(0,0,0,.35), rgba(0,0,0,.35)), repeating-linear-gradient(90deg, #1d6b3a 0 6px, #175c31 6px 12px)" },
  { key: "azzurri", label: "Azzurri", preview: "linear-gradient(180deg, rgba(10,40,120,.45), rgba(8,30,90,.8)), repeating-linear-gradient(90deg, #1f6a43 0 6px, #195c39 6px 12px)" },
  { key: "classica", label: "Classica", preview: "linear-gradient(135deg, #f4f6f8 0 55%, #1d7a4d 55%)" },
];
/** Tema effettivo: "auto" segue il telefono o il computer (chiaro → Diurna, scuro → Telecronaca). */
export function resolveTheme(t: string): Exclude<Theme, "auto"> {
  const v = t === "light" ? "diurna" : t === "dark" ? "telecronaca" : t;
  if (v === "telecronaca" || v === "diurna" || v === "notturna" || v === "azzurri" || v === "classica") return v;
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: light)").matches ? "diurna" : "telecronaca";
}
const THEME_COLOR: Record<Exclude<Theme, "auto">, string> = { telecronaca: "#040915", diurna: "#1b6b43", notturna: "#06120c", azzurri: "#04102a", classica: "#1d7a4d" };

export function App() {
  const s = useStore();
  const route = useRoute();
  const [menu, setMenu] = useState(false);
  // Fulvio arriva dopo l'apertura (pezzo di codice a parte), così la prima schermata resta veloce
  const [Fulvio, setFulvio] = useState<FunctionComponent | null>(null);
  const [fulvioOn, setFulvioOnState] = useState(getPrefs().on);
  useEffect(() => onPrefs(() => setFulvioOnState(getPrefs().on)), []);
  useEffect(() => {
    if (!fulvioOn || Fulvio) return;
    const t = setTimeout(() => { import("../assistant/Assistant").then((m) => setFulvio(() => m.Assistant)).catch(() => {}); }, 500);
    return () => clearTimeout(t);
  }, [fulvioOn]);
  // la grafica "Telecronaca" è quella di partenza (index.html la applica anche una volta a chi aveva Auto o Notturna)
  const [themePref, setTheme] = usePref<string>("theme", "telecronaca");
  const theme: Theme = themePref === "light" ? "diurna" : themePref === "dark" ? "telecronaca" : (themePref as Theme);
  const [fav] = usePref<string[]>("favLeagues", []);
  const legs = useLegs();
  const admin = useIsAdmin();
  // avvisi con filtri in percentuale: i gol attesi delle prossime partite vanno al server
  useAlertModelSync(s.status === "ready" ? s.matches : null);
  useEffect(() => {
    const apply = () => {
      const t = resolveTheme(theme);
      document.documentElement.setAttribute("data-theme", t);
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute("content", THEME_COLOR[t]);
    };
    apply();
    if (theme !== "auto" || typeof matchMedia !== "function") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener?.("change", apply);
    return () => mq.removeEventListener?.("change", apply);
  }, [theme]);
  useEffect(() => setMenu(false), [route]);
  // telefono: il menu chiuso non riceve il fuoco da tastiera; aperto si chiude toccando fuori o con Esc
  const [narrow, setNarrow] = useState(() => typeof matchMedia === "function" && matchMedia("(max-width: 900px)").matches);
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const mq = matchMedia("(max-width: 900px)"), on = () => setNarrow(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  useEffect(() => {
    if (!menu) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setMenu(false); document.querySelector<HTMLElement>(".top-menu")?.focus(); } };
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, [menu]);

  const page = route.path[0] ?? "";
  const countries = useMemo(() => {
    const m = new Map<string, typeof s.leagues>();
    for (const l of s.leagues) (m.get(l.countryName) ?? m.set(l.countryName, []).get(l.countryName)!).push(l);
    return [...m.entries()];
  }, [s.leagues]);

  let body;
  if (page === "personale") body = <Personal />;
  else if (page === "impostazioni") body = <SettingsPage />;
  else if (page === "creatore") body = <CreatorGate />;
  else if (page === "registro") body = s.status === "loading" ? <Card><Loading /></Card> : <TradesPage />;
  else if (s.status === "loading") body = <Card><Loading /></Card>;
  else if (s.status === "error") body = <div class="banner err">{s.error}</div>;
  else if (page === "lega") body = <League route={route} />;
  else if (page === "squadra") body = <Team route={route} />;
  else if (page === "partita") body = <MatchPage route={route} />;
  else if (page === "dati") body = <DataStatus />;
  else if (page === "schedina") body = <Schedina />;
  else if (page === "strategie") body = <StrategiesPage />;
  else if (page === "avvisi") body = <AlertsPage />;
  else body = <Home route={route} />;

  const active = (p: string, code?: string) => (page === p && (!code || route.path[1] === code) ? "active" : "");
  return (
    <div class="layout">
      <Stadium />
      {menu && narrow && <div class="side-back" aria-hidden="true" onClick={() => setMenu(false)} />}
      <aside class={`side${menu ? " open" : ""}`} aria-label="Menu" inert={narrow && !menu}>
        <div class="brand"><span class="brand-mark" aria-hidden="true"><b>TA</b></span><span>Trading Analytics<small>Statistiche, probabilità e quote</small></span></div>
        <nav class="nav">
          <a class={page === "" ? "active" : ""} href="#/"><span class="ico"><IcoBall /></span>Partite</a>
          <a class={active("registro")} href="#/registro"><span class="ico"><IcoBook /></span>Registro trade</a>
          <a class={active("schedina")} href="#/schedina"><span class="ico"><IcoSlip /></span>Schedina{legs.length > 0 && <span class="nav-count" aria-label={`${legs.length} scelte`}>{legs.length}</span>}</a>
          <a class={active("strategie")} href="#/strategie"><span class="ico"><IcoStrategy /></span>Strategie</a>
          <a class={active("avvisi")} href="#/avvisi"><span class="ico"><IcoBell /></span>Avvisi</a>
          <a class={active("personale")} href="#/personale"><span class="ico"><IcoUser /></span>Area personale</a>
          <a class={active("dati")} href="#/dati"><span class="ico"><IcoFolder /></span>Stato dei dati</a>
          <a class={active("impostazioni")} href="#/impostazioni" data-tour="settings-link"><span class="ico"><IcoSliders /></span>Impostazioni</a>
          {admin && <a class={active("creatore")} href="#/creatore"><span class="ico"><IcoGrowth /></span>Area creatore</a>}
          {fav.length > 0 && <div class="nav-title">Preferiti</div>}
          {fav.map((c) => s.leagueByCode.get(c)).filter(Boolean).map((l) => <a key={l!.code} class={`lg ${active("lega", l!.code)}`} href={href(["lega", l!.code])}>★ {l!.name}</a>)}
          <div class="nav-title">Campionati</div>
          {countries.map(([c, ls]) => (
            <div key={c}>
              <div class="country"><Flag country={ls[0].country} size={12} />{c}</div>
              {ls.map((l) => <a key={l.code} class={`lg ${active("lega", l.code)}`} href={href(["lega", l.code])}>{l.name}</a>)}
            </div>
          ))}
        </nav>
        <div class="side-foot">
          <div class="fulvio-menu">
            <button type="button" class="btn" aria-pressed={fulvioOn} onClick={() => setFulvioOn(!fulvioOn)}>{fulvioOn ? `Nascondi ${NAME}` : `Mostra ${NAME}`}</button>
            <button type="button" class="btn" onClick={() => { resetTours(); setFulvioOn(true); setMenu(false); setTimeout(() => fulvioCmd({ kind: "tour", id: "auto" }), 900); }}>Rivedi i tutorial</button>
          </div>
          <InstallButton />
          <div class="theme-pick">
            <span>Tema: <b>{theme === "auto" ? `automatico (${THEMES.find((x) => x.key === resolveTheme("auto"))!.label})` : THEMES.find((x) => x.key === theme)?.label}</b></span>
            <div role="radiogroup" aria-label="Tema" class="themes">
              {THEMES.map((x) => (
                <button key={x.key} type="button" role="radio" aria-checked={theme === x.key} aria-label={x.label} class="theme-sw" title={x.key === "auto" ? "Automatico: segue il telefono o il computer (chiaro → Diurna, scuro → Telecronaca)" : x.label} onClick={() => setTheme(x.key)}>
                  <i style={`background:${x.preview}`} />
                </button>
              ))}
            </div>
          </div>
          <span class="muted">Strumento di studio: le statistiche passate non garantiscono risultati futuri. Il gioco può causare dipendenza.</span>
        </div>
      </aside>
      <div class="main">
        <header class="top">
          <button type="button" class={`top-menu${menu ? " on" : ""}`} aria-expanded={menu} aria-label="Menu" onClick={() => setMenu(!menu)}><IcoMenu size={22} /></button>
          <Search />
          <RefreshButton />
          <span class={`status-pill${s.error ? " err" : ""}`} role="status">
            {s.syncing ? <><span class="dot sync" />Aggiornamento…</> : s.error ? s.error : s.generatedAt ? <><span class="dot" /><span class="lbl">Dati del </span>{new Date(s.generatedAt).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</> : null}
          </span>
        </header>
        <main class="content">{body}{s.status === "ready" && <PageHidden route={route} />}</main>
      </div>
      <nav class="bnav" aria-label="Sezioni principali">
        <a class={page === "" || page === "partita" || page === "lega" || page === "squadra" ? "on" : ""} aria-current={page === "" ? "page" : undefined} href="#/"><IcoBall size={22} /><span>Partite</span></a>
        <a class={page === "registro" ? "on" : ""} aria-current={page === "registro" ? "page" : undefined} href="#/registro"><IcoBook size={22} /><span>Trade</span></a>
        <a class={page === "strategie" ? "on" : ""} aria-current={page === "strategie" ? "page" : undefined} href="#/strategie"><IcoStrategy size={22} /><span>Strategie</span></a>
        <a class={page === "schedina" ? "on" : ""} aria-current={page === "schedina" ? "page" : undefined} href="#/schedina"><IcoSlip size={22} /><span>Schedina</span>{legs.length > 0 && <i class="bn-n" aria-label={`${legs.length} scelte`}>{legs.length}</i>}</a>
        <a class={page === "personale" ? "on" : ""} aria-current={page === "personale" ? "page" : undefined} href="#/personale"><IcoUser size={22} /><span>Personale</span></a>
      </nav>
      <ChartTips />
      <UpdateNotice />
      {Fulvio && <Fulvio />}
    </div>
  );
}

function Search() {
  const s = useStore();
  const [q, setQ] = useState(""), [sel, setSel] = useState(0);
  const norm = (x: string) => x.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const hits = useMemo(() => {
    const n = norm(q.trim());
    if (n.length < 2) return [];
    const teams = [...s.teams.values()].filter((t) => s.byTeam.has(t.id) && norm(t.name).includes(n)).slice(0, 8)
      .map((t) => ({ label: t.name, sub: t.country, to: href(["squadra", t.id]), team: t.id }));
    const lgs = s.leagues.filter((l) => norm(l.name).includes(n)).slice(0, 4).map((l) => ({ label: l.name, sub: l.countryName, to: href(["lega", l.code]), team: 0 }));
    return [...lgs, ...teams];
  }, [q, s.teams, s.leagues]);
  const open = (to: string) => { setQ(""); location.hash = to; };
  // sul telefono la barra in alto è stretta: testo d'aiuto più corto (la ricerca trova comunque anche i campionati)
  const narrow = typeof matchMedia === "function" && matchMedia("(max-width: 520px)").matches;
  return (
    <div class="search">
      <input type="search" placeholder={narrow ? "Cerca squadra" : "Cerca squadra o campionato"} aria-label="Cerca squadra o campionato" value={q}
        onInput={(e) => { setQ((e.target as HTMLInputElement).value); setSel(0); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setSel(Math.min(sel + 1, hits.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setSel(Math.max(sel - 1, 0)); }
          else if (e.key === "Enter" && hits[sel]) open(hits[sel].to);
          else if (e.key === "Escape") setQ("");
        }} />
      {hits.length > 0 && <ul role="listbox">{hits.map((h, i) => <li key={h.to}><a class={i === sel ? "sel" : ""} href={h.to} onClick={() => setQ("")}><span class="team-link">{h.team ? <TeamBadge id={h.team} size={18} /> : null}<span>{h.label}</span></span><span class="muted">{h.sub}</span></a></li>)}</ul>}
      {q.trim().length > 1 && !hits.length && <ul><li class="muted" role="status" style="padding:10px 12px">Nessun risultato: cerca una squadra o un campionato.</li></ul>}
    </div>
  );
}

export { go };

function RefreshButton() {
  const [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  return (
    <>
      <button type="button" class="btn refresh" disabled={busy} title="Scarica subito i risultati più recenti da tutte le fonti" aria-label="Aggiorna"
        onClick={async () => { setBusy(true); await requestServerRefresh(setMsg); setBusy(false); setTimeout(() => setMsg(""), 8000); }}>
        <span class={`rico${busy ? " spin" : ""}`}><IcoRefresh size={18} /></span><span class="lbl">Aggiorna</span>
      </button>
      {msg && <span class="refresh-msg" role="status">{msg}</span>}
    </>
  );
}

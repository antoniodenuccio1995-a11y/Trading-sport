// L'assistente, il capitano che accompagna nell'app. Si trascina dove si vuole, cammina e corre
// sullo schermo, propone il giro di ogni scheda la prima volta, dice la sua con la striscia da telecronaca
// e cambia abito a seconda della pagina (maglia, felpa da analista, tuta da allenatore).
import "./assistant.css";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { dayToIso, todayDay } from "../data/dates";
import { useStore } from "../ui/components/common";
import { useRoute } from "../ui/router";
import { loadArt, ONCE_MS, STILL, type Action, type Outfit } from "./art";
import { timeOf, toCloseCount, viewOf } from "./context";
import { FulvioFigure } from "./Figure";
import { disciplineNotes, type Note } from "./notes";
import { discShown, getPrefs, getTrades, markDisc, markOffered, markSeen, onFulvioCmd, onPrefs, onTrades, readPos, resetTours, savePos, setAutoTalk, setFulvioOn } from "./prefs";
import { Strip, type Level, type StripAction } from "./Strip";
import { TOURS } from "./tours";
import { findVisible, TourRunner } from "./TourRunner";
import { NAME } from "./name";
import { useLegs } from "../data/schedina";
import { IcoChat, IcoCompass, IcoFlag, IcoMute, IcoPause, IcoRestart, IcoVoice } from "../ui/components/icons";

/** here: parla della pagina aperta, quindi sparisce quando si cambia pagina */
interface Msg { here?: boolean; level: Level; title: string; tag?: string; notes?: Note[]; text?: string; actions?: StripAction[]; ttl?: number; outfit?: Outfit; action?: Action; at?: "top" | "bottom" }
interface Pos { x: number; y: number }

const LEAVE_MS = 200, ARRIVE_MS = 900, ENTER_MS = 3000, AUTO_MS = 1900, SPOKEN = "ta.assistente.detto";
const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Margini di sicurezza dello schermo (notch, barra del telefono) letti dal CSS env(). */
function insets() {
  const p = document.createElement("div");
  p.style.cssText = "position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)";
  document.body.appendChild(p);
  const cs = getComputedStyle(p);
  const r = { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
  p.remove();
  // la barra in basso del telefono comprende già il margine di sicurezza
  r.b = Math.max(r.b, document.querySelector<HTMLElement>(".bnav")?.offsetHeight ?? 0);
  return r;
}

export function Assistant() {
  const s = useStore();
  const route = useRoute();
  const [prefs, setPrefs] = useState(getPrefs());
  useEffect(() => onPrefs(() => setPrefs(getPrefs())), []);
  const [, setArtReady] = useState(0);
  const [entering, setEntering] = useState(false);
  useEffect(() => {
    let first = false;
    try { first = !sessionStorage.getItem("ta.assistente.entrato"); sessionStorage.setItem("ta.assistente.entrato", "1"); } catch { /* niente memoria: nessuna entrata */ }
    const go = () => {
      if (!first || reduced()) { setMotion(""); return; }
      setEntering(true); setMotion("enter"); setAct("enter");
      later(() => { setMotion(""); setAct((x) => (x === "enter" ? "idle" : x)); setEntering(false); }, ENTER_MS);
    };
    if (first && !reduced()) setMotion("pre");
    const t = setTimeout(go, 1500); // se le animazioni tardano, entra lo stesso
    loadArt().then(() => { setArtReady((x) => x + 1); clearTimeout(t); go(); });
    return () => clearTimeout(t);
  }, []);

  const view = useMemo(() => viewOf(route), [route, s.matches, s.status]);
  const [tradesAt, setTradesAt] = useState(getTrades()?.at ?? 0);
  useEffect(() => onTrades(() => setTradesAt(getTrades()?.at ?? 0)), []);
  const legs = useLegs();
  const notes = useMemo<Note[]>(() => { try { return view.notes(); } catch { return []; } }, [view, tradesAt, view.page === "schedina" ? legs : null]);

  // --- posizione, movimento, azione ---
  const dock = useRef<HTMLDivElement>(null);
  const size = useRef({ w: 52, h: 124 });
  const safe = useRef({ t: 0, r: 0, b: 0, l: 0 });
  const toastTop = useRef<number | null>(null);
  const [pos, setPosState] = useState<Pos>({ x: -999, y: -999 });
  const posRef = useRef(pos);
  const setPos = (p: Pos) => { posRef.current = p; setPosState(p); };
  const [act, setAct] = useState<Action>("idle");
  const [facing, setFacing] = useState<1 | -1>(-1);
  const [dragging, setDragging] = useState(false);
  const anim = useRef(0);
  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };

  const bounds = () => {
    const { w, h } = size.current, i = safe.current;
    let maxY = innerHeight - i.b - h - 8;
    if (toastTop.current !== null) maxY = Math.min(maxY, toastTop.current - h - 8);
    return { minX: i.l + 6, maxX: Math.max(i.l + 6, innerWidth - i.r - w - 6), minY: i.t + 8, maxY: Math.max(i.t + 8, maxY) };
  };
  const clamp = (p: Pos): Pos => { const b = bounds(); return { x: Math.min(b.maxX, Math.max(b.minX, p.x)), y: Math.min(b.maxY, Math.max(b.minY, p.y)) }; };
  /** posizione "di casa": quella scelta trascinando (in frazioni), altrimenti in basso a destra */
  const home = (): Pos => { const b = bounds(), f = readPos() ?? { fx: 1, fy: 1 }; return { x: b.minX + f.fx * (b.maxX - b.minX), y: b.minY + f.fy * (b.maxY - b.minY) }; };

  // niente scivolate di lato (le clip camminano verso chi guarda): sparisce e ricompare al nuovo posto
  // camminando verso di te, come nell'entrata
  const [motion, setMotion] = useState<"" | "pre" | "enter" | "leave" | "arrive">("");
  const moveTo = (target: Pos, kind: "walk" | "run" | "stroll", then: Action = "idle"): Promise<void> => {
    cancelAnimationFrame(anim.current);
    const from = posRef.current, to = clamp(target);
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    if (dist < 4) { setAct(then); return Promise.resolve(); }
    if (reduced()) { setPos(to); setAct(then); return Promise.resolve(); }
    return new Promise((done) => {
      setMotion("leave");
      later(() => {
        setPos(to); setFacing(1); setMotion("arrive"); setAct(kind === "run" ? "run" : "walk");
        later(() => { setMotion(""); setAct("stop"); later(() => { setAct(then); done(); }, ONCE_MS.stop ?? 500); }, ARRIVE_MS);
      }, LEAVE_MS);
    });
  };
  const goHome = (then: Action = "idle") => moveTo(home(), Math.hypot(home().x - posRef.current.x, home().y - posRef.current.y) > 320 ? "run" : "walk", then);

  // misure iniziali, ridimensionamento, avviso "nuova versione"
  useLayoutEffect(() => {
    safe.current = insets();
    if (dock.current) size.current = { w: dock.current.offsetWidth || 52, h: dock.current.offsetHeight || 124 };
    setPos(home());
    const onResize = () => { safe.current = insets(); if (dock.current) size.current = { w: dock.current.offsetWidth, h: dock.current.offsetHeight }; if (!tourRef.current) setPos(clamp(home())); };
    addEventListener("resize", onResize);
    const watchToast = () => {
      const t = document.querySelector(".upd-toast");
      const top = t ? t.getBoundingClientRect().top : null;
      if (top !== toastTop.current) { toastTop.current = top; setPos(clamp(posRef.current)); }
    };
    const mo = new MutationObserver(watchToast);
    mo.observe(document.body, { childList: true, subtree: true });
    const vis = () => document.documentElement.classList.toggle("fulvio-paused", document.hidden);
    document.addEventListener("visibilitychange", vis);
    return () => { removeEventListener("resize", onResize); mo.disconnect(); document.removeEventListener("visibilitychange", vis); cancelAnimationFrame(anim.current); timers.current.forEach(clearTimeout); };
  }, []);

  // --- messaggi (striscia), pannello, giri ---
  const [msg, setMsg] = useState<Msg | null>(null);
  const [panel, setPanel] = useState(false);
  const [tourId, setTourId] = useState<string | null>(null);
  const tourRef = useRef<string | null>(null);
  tourRef.current = tourId;
  const busy = () => !!(tourRef.current || panelRef.current || msgRef.current || drag.current);
  const panelRef = useRef(false); panelRef.current = panel;
  const msgRef = useRef<Msg | null>(null); msgRef.current = msg;

  // schede in cui ha già parlato in questa sessione: al massimo un intervento automatico per scheda
  const spoken = useRef<Set<string>>(new Set((() => { try { return JSON.parse(sessionStorage.getItem(SPOKEN) ?? "[]") as string[]; } catch { return []; } })()));
  const markSpoken = (k: string) => { spoken.current.add(k); try { sessionStorage.setItem(SPOKEN, JSON.stringify([...spoken.current].slice(-200))); } catch { /* niente memoria */ } };
  const say = (m: Msg) => { setPanel(false); setMsg(m); setAct(m.action ?? "talk"); markSpoken(view.key); };
  const closeMsg = () => { setMsg(null); setAct("idle"); };
  useEffect(() => { if (msgRef.current?.here) closeMsg(); }, [view.key]);
  const showParere = () => say({ here: true, level: "parere", title: "Ascolta il capitano", notes, ttl: 15000, outfit: view.talkOutfit, action: "talk",
    text: notes.length ? undefined : "Qui niente di speciale da segnalare." });
  const stepsOf = (id: string) => (TOURS[id]?.steps ?? []).filter((x) => !x.target || findVisible(x.target)).length;

  const startTour = (id: string) => {
    if (!TOURS[id]) return;
    setMsg(null); setPanel(false);
    setFulvioOn(true);
    displaced.current = false;
    setTourId(id);
    setAct("wave");
  };
  const [ending, setEnding] = useState(false);
  const endTour = (done: boolean) => {
    const id = tourRef.current;
    setTourId(null);
    setEnding(true);
    if (id && done) markSeen(id);
    goHome(done ? "cheer" : "idle").then(() => {
      setEnding(false);
      if (done) {
        setMsg({ level: "tutorial", tag: "Fine giro", title: "Così si fa", text: "Giro finito. Per rifarlo toccami e scegli «Giro di questa scheda».", ttl: 6000, action: "cheer" });
        later(() => setAct("idle"), 2600);
      }
    });
  };
  const onTarget = (r: DOMRect | null, at: "top" | "bottom") => {
    const { w, h } = size.current;
    if (!r) { goHome("flag"); return; }
    const d = dock.current?.getBoundingClientRect();
    if (d && r.left < d.right && r.right > d.left && r.top < d.bottom && r.bottom > d.top) { setAct("flag"); return; } // il bersaglio è Fulvio
    const right = r.left + r.width / 2 < innerWidth / 2;
    const x = right ? Math.min(r.right + 10, innerWidth - w - 6) : Math.max(r.left - w - 10, 6);
    const reserve = at === "bottom" ? 190 : 0, top = at === "top" ? 190 : 0;
    const y = Math.min(Math.max(r.top + r.height / 2 - h / 2, top + 8), innerHeight - h - reserve - 8);
    const dist = Math.hypot(x - posRef.current.x, y - posRef.current.y);
    moveTo({ x, y }, dist > 320 ? "run" : "walk", "flag").then(() => setFacing(right ? -1 : 1));
  };

  // proposta del giro alla prima visita (il benvenuto alla prima apertura in assoluto)
  useEffect(() => {
    if (!prefs.on || prefs.quiet || tourId || msg || panel || ending || entering) return;
    if (!["registro", "personale"].includes(view.page) && s.status !== "ready") return;
    const t = setTimeout(() => {
      const p = getPrefs();
      if (!p.seen.includes("welcome") && !p.offered.includes("welcome")) {
        markOffered("welcome");
        say({ level: "tutorial", tag: "Benvenuto", title: "Benvenuto in squadra", text: `Sono ${NAME}, il capitano. Facciamo il giro dell'app? Pochi passaggi e conosci il campo.`, ttl: 15000, action: "wave", outfit: "kit",
          actions: [{ label: "Andiamo", primary: true, run: () => startTour("welcome") }, { label: "Dopo", run: closeMsg }] });
        return;
      }
      const id = view.tour;
      if (!id || p.seen.includes(id) || p.offered.includes(id)) return;
      const n = stepsOf(id);
      if (!n) return;
      markOffered(id);
      say({ here: true, level: "tutorial", tag: "Prima volta qui?", title: TOURS[id].title, text: `Ti faccio fare il giro: ${n === 1 ? "un passaggio" : `${n} passaggi`}.`, ttl: 15000, action: "wave", outfit: "kit",
        actions: [{ label: "Andiamo", primary: true, run: () => startTour(id) }, { label: "Dopo", run: closeMsg }] });
    }, 1400);
    return () => clearTimeout(t);
  }, [view.key, s.status, prefs.on, prefs.quiet, tourId, !!msg, panel, ending, entering]);

  // il parere da solo all'apertura di una scheda (se non è nascosto e se ha qualcosa da dire), una volta per scheda;
  // la proposta del giro, se c'è, ha la precedenza
  useEffect(() => {
    if (!prefs.on || !prefs.auto || prefs.quiet || tourId || msg || panel || ending || entering || !notes.length) return;
    if (spoken.current.has(view.key)) return;
    const t = setTimeout(() => {
      const p = getPrefs();
      if (!p.seen.includes("welcome") && !p.offered.includes("welcome")) return;
      if (view.tour && !p.seen.includes(view.tour) && !p.offered.includes(view.tour) && stepsOf(view.tour)) return;
      if (busy() || spoken.current.has(view.key)) return;
      const few = notes.slice(0, 2);
      say({ here: true, level: "parere", title: "Ascolta il capitano", notes: few, ttl: 12000, outfit: view.talkOutfit, action: "talk",
        actions: notes.length > few.length ? [{ label: `Tutto il parere (${notes.length})`, run: showParere }] : undefined });
    }, AUTO_MS);
    return () => clearTimeout(t);
  }, [view.key, notes, prefs.on, prefs.auto, prefs.quiet, tourId, !!msg, panel, ending, entering]);

  // dati nuovi arrivati con l'app aperta (non all'apertura)
  const gen = useRef(s.generatedAt), opened = useRef(Date.now());
  useEffect(() => {
    if (gen.current && s.generatedAt && s.generatedAt !== gen.current && Date.now() - opened.current > 60000 && getPrefs().on && !tourRef.current && !panelRef.current) {
      const t = new Date(s.generatedAt).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
      say({ level: "dati", title: "Palla nuova", text: `Dati aggiornati alle ${t}, statistiche già ricalcolate.`, ttl: 8000, action: "cheer", outfit: "kit" });
      later(() => setAct((a) => (a === "cheer" ? "idle" : a)), 2600);
    }
    gen.current = s.generatedAt;
  }, [s.generatedAt]);

  // disciplina: registro e control room, una volta per stato al giorno
  useEffect(() => {
    const check = () => {
      const p = getPrefs();
      if (!p.on || p.quiet || tourRef.current || (view.page !== "registro" && view.page !== "personale")) return;
      const tr = getTrades();
      if (!tr) return;
      const d = disciplineNotes(tr.list, tr.settings, dayToIso(todayDay()), toCloseCount(tr.list), timeOf);
      if ((d.light === "ok" && !d.lastLoss) || discShown(d.key)) return;
      markDisc(d.key);
      say({ level: "ultimora", title: d.light === "stop" ? "Cartellino rosso" : "Cartellino giallo", notes: d.notes.slice(0, 2), ttl: 15000, outfit: "coach", action: "card",
        actions: [{ label: d.light === "stop" ? "Ok, per oggi basta" : "Ok capitano, pausa", primary: true, run: closeMsg }] });
      later(() => setAct((a) => (a === "card" ? "talk" : a)), 950);
    };
    check();
    return onTrades(check);
  }, [view.page, prefs.on]);

  // comandi dal menu ("Rivedi i tutorial")
  useEffect(() => onFulvioCmd((c) => {
    if (c.kind === "tour") startTour(c.id === "auto" ? (view.tour && stepsOf(view.tour) ? view.tour : "welcome") : c.id);
    else setPanel(true);
  }), [view]);

  // passeggiata ogni tanto, quando non succede niente
  const lastActive = useRef(Date.now()), lastStroll = useRef(Date.now());
  useEffect(() => {
    const touch = () => { lastActive.current = Date.now(); };
    addEventListener("pointerdown", touch, { passive: true }); addEventListener("keydown", touch); addEventListener("scroll", touch, { passive: true });
    const iv = setInterval(() => {
      const now = Date.now();
      if (busy() || document.hidden || reduced() || now - lastActive.current < 150000 || now - lastStroll.current < 240000) return;
      lastStroll.current = now;
      setAct("think"); later(() => { if (!busy()) setAct((x) => (x === "think" ? "idle" : x)); }, 6000);
    }, 20000);
    return () => { clearInterval(iv); removeEventListener("pointerdown", touch); removeEventListener("keydown", touch); removeEventListener("scroll", touch); };
  }, []);

  // pannello: Esc chiude
  useEffect(() => {
    if (!panel) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setPanel(false); dock.current?.focus(); } };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [panel]);

  // --- trascinamento ---
  const drag = useRef<{ sx: number; sy: number; ox: number; oy: number; lx: number; moved: boolean } | null>(null);
  const onDown = (e: PointerEvent) => {
    if (tourId || e.button > 0) return;
    drag.current = { sx: e.clientX, sy: e.clientY, ox: posRef.current.x, oy: posRef.current.y, lx: e.clientX, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
    if (!d.moved && Math.hypot(dx, dy) < 6) return;
    if (!d.moved) { d.moved = true; cancelAnimationFrame(anim.current); setDragging(true); setMsg(null); setPanel(false); }
    if (Math.abs(e.clientX - d.lx) > 2) { setFacing(e.clientX < d.lx ? -1 : 1); d.lx = e.clientX; }
    setPos(clamp({ x: d.ox + dx, y: d.oy + dy }));
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.moved) {
      setDragging(false); setAct("land"); later(() => setAct("idle"), ONCE_MS.land ?? 480);
      const b = bounds(), p = posRef.current;
      savePos({ fx: b.maxX > b.minX ? (p.x - b.minX) / (b.maxX - b.minX) : 1, fy: b.maxY > b.minY ? (p.y - b.minY) / (b.maxY - b.minY) : 1 });
    } else { setMsg(null); setPanel(!panel); }
  };

  // --- striscia: se Fulvio ci finisce sotto, va a mettersi sul bordo della striscia, come un presentatore ---
  const [pad, setPad] = useState<{ l?: number; r?: number }>({});
  const displaced = useRef(false);
  const msgAt: "top" | "bottom" = msg?.at ?? "bottom";
  useLayoutEffect(() => {
    if (!msg) {
      setPad({});
      if (displaced.current && !tourRef.current && !drag.current) { displaced.current = false; goHome(); }
      return;
    }
    const d = dock.current?.getBoundingClientRect(), st = document.querySelector(".fstrip")?.getBoundingClientRect();
    if (!d || !st) return;
    const { w, h } = size.current;
    const right = d.left + d.width / 2 > innerWidth / 2;
    const overlaps = d.bottom > st.top + 4 && d.top < st.bottom - 4;
    if (overlaps || displaced.current) {
      setPad(right ? { r: w + 12 } : { l: w + 12 });
      if (overlaps) {
        displaced.current = true;
        const x = right ? st.right - w - 4 : st.left + 4, y = msgAt === "bottom" ? st.top - h * 0.62 : st.bottom - h * 0.38;
        moveTo({ x, y }, "walk", msg.action ?? "talk");
      }
    } else setPad({});
  }, [msg]);

  if (!prefs.on) return null;
  const thinking = (s.syncing || s.status === "loading") && act === "idle";
  const action: Action = dragging ? "fly" : motion === "arrive" ? "walk" : motion === "enter" ? "enter" : thinking ? "think" : act;
  const outfit: Outfit = tourId ? "kit" : msg?.outfit ?? (panel ? view.talkOutfit : view.outfit);
  const tour = tourId ? TOURS[tourId] : null;
  const desk = innerWidth >= 700;
  const panelStyle = desk ? (pos.x > innerWidth / 2 ? `right:${Math.max(8, innerWidth - pos.x + 8)}px;` : `left:${pos.x + size.current.w + 8}px;`) + `bottom:${Math.max(8, innerHeight - pos.y - size.current.h)}px` : "";

  return (
    <>
      {tour && <TourRunner key={tour.id} tour={tour} onEnd={endTour} onTarget={onTarget} />}
      <div ref={dock} class={`fulvio-dock${tourId ? " touring" : ""}${dragging ? " dragging" : ""}${msg && !tourId ? " onstage" : ""}${motion ? ` m-${motion}` : ""}`} data-tour="fulvio" style={`left:${pos.x}px;top:${pos.y}px`}
        role="button" tabIndex={0} aria-label={`${NAME}, il capitano: tocca per il suo parere e i giri dell'app, trascina per spostarlo`} aria-expanded={panel}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setMsg(null); setPanel(!panel); } }}>
        <FulvioFigure outfit={outfit} action={action} facing={facing} />
        {notes.length > 0 && !panel && !msg && !tourId && <i class="fulvio-dot" aria-hidden="true" />}
      </div>
      {msg && !tourId && (
        <Strip level={msg.level} tag={msg.tag} title={msg.title} notes={msg.notes} text={msg.text} actions={msg.actions} ttl={msg.ttl} at={msgAt}
          padLeft={pad.l} padRight={pad.r} onClose={closeMsg} onTap={msg.level === "parere" || msg.level === "ultimora" ? () => { setMsg(null); setPanel(true); } : undefined} />
      )}
      {panel && (
        <div class="fpanel-back" onClick={() => setPanel(false)}>
          <section class="fpanel" role="dialog" aria-modal="true" aria-label={`${NAME}, il capitano`} style={panelStyle} onClick={(e) => e.stopPropagation()}>
            <header>
              <span class="favatar"><img src={STILL[view.talkOutfit]} alt="" /></span>
              <div><b>Ciao! Sono {NAME}, il capitano.</b><span>{view.label}</span></div>
              <button type="button" class="fx" aria-label="Chiudi" onClick={() => setPanel(false)}>×</button>
            </header>
            <p class="fask">Come ti aiuto?</p>
            <div class="fquick">
              <button type="button" onClick={showParere}><i aria-hidden="true"><IcoChat /></i><span><b>Il parere su questa scheda</b><small>{notes.length ? `${notes.length === 1 ? "Una cosa" : `${notes.length} cose`} da dirti` : "Niente di speciale qui"}</small></span></button>
              <button type="button" disabled={!view.tour || !stepsOf(view.tour)} onClick={() => view.tour && startTour(view.tour)}><i aria-hidden="true"><IcoFlag /></i><span><b>Giro di questa scheda</b><small>{view.tour && TOURS[view.tour] ? TOURS[view.tour].title : "Non c'è un giro qui"}</small></span></button>
              <button type="button" onClick={() => startTour("welcome")}><i aria-hidden="true"><IcoCompass /></i><span><b>Giro dell'app</b><small>Menu, ricerca, aggiornamenti</small></span></button>
              <button type="button" onClick={() => { resetTours(); setPanel(false); say({ level: "tutorial", tag: "Giri azzerati", title: "Si ricomincia", text: "Ti riproporrò il giro di ogni scheda la prima volta che la apri.", ttl: 6000, action: "wave", outfit: "kit" }); }}><i aria-hidden="true"><IcoRestart /></i><span><b>Rivedi tutti i giri</b><small>Te li ripropongo scheda per scheda</small></span></button>
              <button type="button" role="switch" aria-checked={prefs.auto} class="fswitch" onClick={() => setAutoTalk(!prefs.auto)}><i aria-hidden="true">{prefs.auto ? <IcoVoice /> : <IcoMute />}</i><span><b>Parere all'apertura: {prefs.auto ? "sì" : "no"}</b><small>{prefs.auto ? "Ti dico la mia quando apri una scheda" : "Parlo solo se mi tocchi"}</small></span><em class={`fsw${prefs.auto ? " on" : ""}`} aria-hidden="true" /></button>
              <button type="button" onClick={() => { setPanel(false); setFulvioOn(false); }}><i aria-hidden="true"><IcoPause /></i><span><b>Nascondi {NAME}</b><small>Torna dal menu, in basso</small></span></button>
            </div>
            <p class="fnote">Leggo i numeri del passato: non sono certezze, e non ti dirò mai di puntare.</p>
          </section>
        </div>
      )}
    </>
  );
}

export default Assistant;

// Diretta (1.24): stato delle partite in corso, scritto ogni minuto dal server in v1/live.json (fonte ESPN).
import { useEffect, useState } from "preact/hooks";
import { DATA_BASE, SUPABASE_KEY, SUPABASE_URL } from "../config";
import type { LogRow } from "../stats/momentum";
import { played, type Match } from "./types";

export interface LiveEvent { k: "g" | "r"; min: string; side: "h" | "a" | null; by: string; og?: 1; pen?: 1 }
export interface LiveStats { sh: number | null; sot: number | null; co: number | null; poss: number | null; fo: number | null }
export interface LiveRow {
  eid: string; ko: string;
  st: "pre" | "in" | "post"; ht: boolean; status: string;
  period: number; clock: string;
  h: number; a: number; rh: number; ra: number;
  sh: LiveStats; sa: LiveStats; ev: LiveEvent[];
}
/** `f` (1.49): risultati finali (casa, ospiti) delle partite uscite dalla diretta e non ancora nell'archivio. */
export interface LiveFile { v: 1; at: string; m: Record<string, LiveRow>; f?: Record<string, [number, number]> }

/** "67'" → 67, "45'+2'" → 45 (+2), "90'+4'" → 90 (+4); null se illeggibile. */
export function clockParts(s: string): { base: number; plus: number } | null {
  const m = /^(\d{1,3})'?(?:\s*\+\s*(\d{1,2})'?)?$/.exec((s ?? "").trim());
  return m ? { base: Number(m[1]), plus: Number(m[2] ?? 0) } : null;
}

/**
 * Minuto per il conto minuto per minuto (0–90): il recupero del primo tempo conta come 45,
 * quello del secondo come 90 (il modello lo mette lì), l'intervallo come 45, i supplementari come 90.
 */
export function modelMinute(r: Pick<LiveRow, "st" | "ht" | "period" | "clock">): number {
  if (r.st === "pre") return 0;
  if (r.st === "post" || r.period >= 3) return 90;
  if (r.ht) return 45;
  const c = clockParts(r.clock);
  const base = c ? c.base : r.period === 2 ? 45 : 0;
  return r.period === 2 ? Math.min(90, Math.max(45, base)) : Math.min(45, Math.max(0, base));
}

/** Testo del minuto per chi guarda: "Intervallo", "Finita", "67'", "90'+4'". */
export function liveClock(r: LiveRow): string {
  if (r.st === "pre") return "Sta per iniziare";
  if (r.st === "post") return "Finita";
  if (r.ht) return "Intervallo";
  if (r.period >= 3) return `Supplementari ${r.clock}`;
  return r.clock || "In corso";
}

/** Minuto di un evento ESPN ("45'+2'" → 45, "88'" → 88) per confrontarlo con il minuto d'ingresso. */
export const eventMinute = (e: LiveEvent) => clockParts(e.min)?.base ?? null;

/** La partita è nella finestra in cui il server segue la diretta (da 15 minuti prima a 4 ore dopo il via). */
export const inLiveWindow = (ko: number | null, nowMin = Date.now() / 60000) => ko !== null && nowMin >= ko - 15 && nowMin <= ko + 240;

/** Partita iniziata (o quasi) senza risultato ufficiale: il file della diretta può averlo, anche a diretta chiusa (1.49). */
export const awaitsResult = (m: Match, nowMin = Date.now() / 60000) => !played(m) && m.ko !== null && nowMin >= m.ko - 15 && nowMin <= m.ko + 14 * 1440;

/** Risultato finale visto in diretta, in attesa di quello ufficiale. */
export const finalScore = (file: LiveFile | null, id: number) => file?.f?.[String(id)] ?? null;

/** I dati sono vecchi: il server non ha scritto nulla negli ultimi 5 minuti. */
export const isStale = (at: string, now = Date.now()) => !(now - Date.parse(at) < 5 * 60000);

let cache: { t: number; f: LiveFile | null } | null = null;
async function fetchLive(): Promise<LiveFile | null> {
  if (cache && Date.now() - cache.t < 20000) return cache.f;
  const res = await fetch(`${DATA_BASE}/v1/live.json`, { cache: "no-store" });
  const j = res.ok ? ((await res.json()) as LiveFile | null) : null, f = j?.m ? j : null; // un file rovinato non deve bloccare la pagina
  cache = { t: Date.now(), f };
  return f;
}

// un solo giro di lettura per tutta l'app (lista partite e pagina partita), ogni minuto, solo con la pagina in vista
let file: LiveFile | null = null, failed = false, timer: ReturnType<typeof setInterval> | null = null;
const subs = new Set<() => void>();
const tick = () => {
  if (typeof document !== "undefined" && document.hidden) return;
  fetchLive().then((f) => { file = f; failed = false; }, () => { failed = true; }).finally(() => subs.forEach((fn) => fn()));
};
const onVis = () => { if (!document.hidden) tick(); };

/** Il file della diretta mentre `active` è vero (null finché non arriva). */
export function useLiveFile(active: boolean): { file: LiveFile | null; err: boolean } {
  const [, force] = useState(0);
  useEffect(() => {
    if (!active) return;
    const fn = () => force((x) => x + 1);
    subs.add(fn);
    if (subs.size === 1) { tick(); timer = setInterval(tick, 60000); document.addEventListener("visibilitychange", onVis); }
    else if (file) fn();
    return () => {
      subs.delete(fn);
      if (!subs.size) { if (timer) clearInterval(timer); timer = null; document.removeEventListener("visibilitychange", onVis); }
    };
  }, [active]);
  return active ? { file, err: failed } : { file: null, err: false };
}

/** Lo storico della partita già salvato dal server, riletto a ogni minuto nuovo (1.47: una riga al minuto). A partita finita basta una lettura. */
export function useLiveLog(id: number, live: LiveRow): LogRow[] {
  const [s, set] = useState<{ id: number; log: LogRow[] }>({ id, log: [] });
  useEffect(() => {
    if (live.st === "pre") return;
    let on = true;
    fetch(`${SUPABASE_URL}/rest/v1/rpc/ta_live_series?p_match=${id}`, { headers: { apikey: SUPABASE_KEY }, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null)).then((x) => { if (on && Array.isArray(x) && x.length) set({ id, log: x }); }, () => { /* senza storico il grafico non c'è */ });
    return () => { on = false; };
  }, [id, live.st, live.period, live.ht, live.clock]);
  return s.id === id ? s.log : [];
}

// --- diretta scritta a mano (1.28): per i campionati senza ESPN o per correggere ESPN. Solo su questo dispositivo. ---

/** Stato scritto da chi guarda: il minuto riparte da `base` al momento `t` e corre da solo. */
export interface Manual { base: number; t: number; ht?: boolean; p2?: boolean; h: number; a: number; rh: number; ra: number; sh: LiveStats; sa: LiveStats; ev: LiveEvent[] }
const noStats = (): LiveStats => ({ sh: null, sot: null, co: null, poss: null, fo: null });

/** Minuto di adesso: corre un minuto ogni minuto e si ferma al 45' nel primo tempo, al 90' nel secondo; all'intervallo è 45. */
export function manualMinute(x: Pick<Manual, "base" | "t" | "ht" | "p2">, now = Date.now()): number {
  if (x.ht) return 45;
  const v = x.base + Math.max(0, Math.floor((now - x.t) / 60000));
  return x.p2 ? Math.min(90, Math.max(45, v)) : Math.min(45, Math.max(0, v));
}

/** La diretta scritta a mano con la stessa forma di quella di ESPN. */
export function manualRow(x: Manual, now = Date.now()): LiveRow {
  const min = manualMinute(x, now);
  return {
    eid: "manual", ko: "", st: "in", ht: !!x.ht, status: "MANUAL", period: x.p2 ? 2 : 1, clock: `${min}'`,
    h: x.h, a: x.a, rh: x.rh, ra: x.ra, sh: x.sh, sa: x.sa, ev: x.ev,
  };
}

/** Si parte da ESPN (per correggerlo) o da zero; senza ESPN il minuto si stima dal calcio d'inizio (intervallo di 15 minuti). */
export function startManual(from: LiveRow | null, ko: number | null, now = Date.now()): Manual {
  if (from && from.st !== "pre") {
    const p2 = from.period >= 2 && !from.ht;
    return { base: modelMinute(from), t: now, ht: from.ht, p2, h: from.h, a: from.a, rh: from.rh, ra: from.ra, sh: { ...from.sh }, sa: { ...from.sa }, ev: [...from.ev] };
  }
  const e = ko === null ? 0 : Math.floor(now / 60000 - ko);
  const z = { h: 0, a: 0, rh: 0, ra: 0, sh: noStats(), sa: noStats(), ev: [] as LiveEvent[] };
  if (e > 62) return { base: Math.min(90, e - 15), t: now, p2: true, ...z };
  if (e > 47) return { base: 45, t: now, ht: true, ...z };
  return { base: Math.max(0, Math.min(45, e)), t: now, ...z };
}

/** Minuto scritto a mano: da lì riparte a correre. Oltre il 45 è secondo tempo. */
export function manualSetMinute(x: Manual, v: number, now = Date.now()): Manual {
  const m = Math.max(0, Math.min(90, Math.round(v)));
  const p2 = m > 45 ? true : m < 45 ? false : !!x.p2;
  return { ...x, base: m, t: now, ht: false, p2 };
}

/** Intervallo, oppure via al secondo tempo (dal 45'). */
export const manualHalf = (x: Manual, ht: boolean, now = Date.now()): Manual =>
  ht ? { ...x, ht: true, p2: false, base: 45, t: now } : { ...x, ht: false, p2: true, base: 45, t: now };

/** Gol o espulsione in più (con il minuto di adesso) o in meno (si toglie l'ultimo di quella squadra). */
export function manualCount(x: Manual, k: "g" | "r", side: "h" | "a", d: 1 | -1, now = Date.now()): Manual {
  const key = k === "g" ? side : side === "h" ? "rh" : "ra";
  const cur = x[key as "h" | "a" | "rh" | "ra"];
  if (d < 0 && cur === 0) return x;
  if (d > 0 && (k === "r" ? cur >= 5 : cur >= 9)) return x;
  let ev = x.ev;
  if (d > 0) ev = [...ev, { k, min: `${manualMinute(x, now)}'`, side, by: "" }];
  else { const i = ev.map((e) => e.k === k && e.side === side).lastIndexOf(true); if (i >= 0) ev = ev.filter((_, j) => j !== i); }
  return { ...x, [key]: cur + d, ev };
}

const mKey = (id: number) => `ta.live.manual.${id}`;
const mSubs = new Set<() => void>();
function readManual(id: number): Manual | null {
  try {
    const v = localStorage.getItem(mKey(id));
    const x = v ? (JSON.parse(v) as Manual) : null;
    if (x && Date.now() - x.t > 6 * 3600000) { localStorage.removeItem(mKey(id)); return null; } // partita di ieri
    return x;
  } catch { return null; }
}
/** Salva (o cancella con null) la diretta scritta a mano di una partita. */
export function saveManual(id: number, x: Manual | null) {
  try { if (x) localStorage.setItem(mKey(id), JSON.stringify(x)); else localStorage.removeItem(mKey(id)); } catch { /* memoria piena: resta solo in pagina */ }
  mSubs.forEach((f) => f());
}
/** La diretta scritta a mano, ridisegnata ogni 20 secondi perché il minuto corra. */
export function useManual(id: number): Manual | null {
  const [, force] = useState(0);
  useEffect(() => {
    const fn = () => force((n) => n + 1);
    mSubs.add(fn);
    const t = setInterval(fn, 20000);
    return () => { mSubs.delete(fn); clearInterval(t); };
  }, [id]);
  return readManual(id);
}

/** Diretta della partita: quella scritta a mano se c'è, altrimenti ESPN (ogni minuto, con la partita nella finestra). */
export function useLive(m: Match): { row: LiveRow | null; at: string | null; err: boolean; espn: LiveRow | null; man: Manual | null; fin: [number, number] | null } {
  const { file: f, err } = useLiveFile(awaitsResult(m));
  const man = useManual(m.id);
  const espn = (inLiveWindow(m.ko) && f?.m[String(m.id)]) || null, fin = finalScore(f, m.id);
  return man ? { row: manualRow(man), at: null, err: false, espn, man, fin } : { row: espn, at: f?.at ?? null, err, espn, man: null, fin };
}

/** Campionati che ESPN non copre: niente diretta. */
export const NO_LIVE = new Set(["ROU", "CRO"]);

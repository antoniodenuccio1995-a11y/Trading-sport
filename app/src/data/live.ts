// Diretta (1.24): stato delle partite in corso, scritto ogni minuto dal server in v1/live.json (fonte ESPN).
import { useEffect, useState } from "preact/hooks";
import { DATA_BASE } from "../config";
import type { Match } from "./types";

export interface LiveEvent { k: "g" | "r"; min: string; side: "h" | "a" | null; by: string; og?: 1; pen?: 1 }
export interface LiveStats { sh: number | null; sot: number | null; co: number | null; poss: number | null; fo: number | null }
export interface LiveRow {
  eid: string; ko: string;
  st: "pre" | "in" | "post"; ht: boolean; status: string;
  period: number; clock: string;
  h: number; a: number; rh: number; ra: number;
  sh: LiveStats; sa: LiveStats; ev: LiveEvent[];
}
export interface LiveFile { v: 1; at: string; m: Record<string, LiveRow> }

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

/** I dati sono vecchi: il server non ha scritto nulla negli ultimi 5 minuti. */
export const isStale = (at: string, now = Date.now()) => !(now - Date.parse(at) < 5 * 60000);

let cache: { t: number; f: LiveFile | null } | null = null;
async function fetchLive(): Promise<LiveFile | null> {
  if (cache && Date.now() - cache.t < 20000) return cache.f;
  const res = await fetch(`${DATA_BASE}/v1/live.json`, { cache: "no-store" });
  const f = res.ok ? ((await res.json()) as LiveFile) : null;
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

/** Diretta della partita, aggiornata ogni minuto mentre la pagina è aperta e la partita è nella finestra. */
export function useLive(m: Match): { row: LiveRow | null; at: string | null; err: boolean } {
  const { file: f, err } = useLiveFile(inLiveWindow(m.ko));
  return { row: f?.m[String(m.id)] ?? null, at: f?.at ?? null, err };
}

/** Campionati che ESPN non copre: niente diretta. */
export const NO_LIVE = new Set(["ROU", "CRO"]);

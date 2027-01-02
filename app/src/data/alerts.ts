// Avvisi sulle partite (1.26): strategie salvate (telefono + account) e notifiche Web Push.
import { useEffect, useState } from "preact/hooks";
import { SUPABASE_URL, VAPID_PUBLIC } from "../config";
import { cleanRule, favSide, HIST_GROUP, MAX_RULES, needsHist, needsModel, needsPre, probValues, ruleMinute, type AlertRule, type HistFilter, type ProbKey } from "../../../supabase/functions/ta-alerts/rules";
import { matchStrategies, type MatchStrat, type MatchStrats } from "../stats/matchStrategies";
import { MIN_N, STRATS, type Rule } from "../stats/strategies";
import { leagueAll, matchForecast } from "../stats/derived";
import { cleanPreRule, MAX_PRE, preIndex, preSelect, type PreHit, type PreIndex, type PreRule } from "../stats/prematch";
import { currentOdds, syncSeen, withCurrentOdds } from "./currentOdds";
import { getComm } from "./commission";
import { todayDay } from "./dates";
import { getStore, type Store } from "./store";
import { preGoals, type PreGoals } from "../stats/implied";
import { liveProbabilities } from "../stats/live";
import type { LiveRow } from "./live";
import type { Match } from "./types";
import { getSession, hasStoredSession, localQuotes, supa } from "./personal";

export type { AlertRule } from "../../../supabase/functions/ta-alerts/rules";

const LS = "ta.alerts.rules";
const newId = () => `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const EMPTY_RULE: Omit<AlertRule, "id"> = {
  name: "", on: true, leagues: [], from: 0, to: 90, score: "any",
  gMin: null, gMax: null, sotMin: null, shMin: null, coMin: null, noRed: false, favMax: null, probs: [], hist: null, pre: null,
};

/** Modelli da cui partire: condizioni classiche del trading in diretta, da adattare. Non sono consigli. */
export const TEMPLATES: { key: string; title: string; text: string; rule: Omit<AlertRule, "id" | "on"> }[] = [
  { key: "over", title: "0-0 con tanti tiri", text: "Tra il 55' e il 70' è ancora 0-0, ma le squadre hanno già tirato in porta almeno 6 volte.",
    rule: { ...EMPTY_RULE, name: "0-0 con tanti tiri", from: 55, to: 70, score: "nil", sotMin: 6 } },
  { key: "fav", title: "Favorita sotto", text: "La favorita (quota fino a 1,80) è in svantaggio tra il 30' e il 75', senza espulsioni.",
    rule: { ...EMPTY_RULE, name: "Favorita sotto", from: 30, to: 75, score: "favBehind", favMax: 1.8, noRed: true } },
  { key: "draw", title: "Pareggio a metà gara", text: "Tra il 60' e il 70' è pari e c'è stato almeno un gol: utile per chi lavora sul pareggio.",
    rule: { ...EMPTY_RULE, name: "Pareggio a metà gara", from: 60, to: 70, score: "draw", gMin: 1 } },
  { key: "late", title: "Finale aperto", text: "Dal 75' all'85' c'è al massimo un gol di scarto e almeno 8 corner.",
    rule: { ...EMPTY_RULE, name: "Finale aperto", from: 75, to: 85, score: "close", coMin: 8 } },
];

function readLocal(): AlertRule[] {
  try {
    const v = JSON.parse(localStorage.getItem(LS) ?? "[]");
    return Array.isArray(v) ? v.map(cleanRule).filter((x): x is AlertRule => !!x) : [];
  } catch { return []; }
}
function writeLocal(list: AlertRule[]) {
  try { localStorage.setItem(LS, JSON.stringify(list)); } catch { /* memoria piena */ }
}

let rules: AlertRule[] = readLocal();

// Regole "Prima del via" (1.37): stesse regole di salvataggio, nella stessa riga dell'account (value.pre)
const LS_PRE = "ta.alerts.pre";
function readLocalPre(): PreRule[] {
  try {
    const v = JSON.parse(localStorage.getItem(LS_PRE) ?? "[]");
    return Array.isArray(v) ? v.map(cleanPreRule).filter((x): x is PreRule => !!x) : [];
  } catch { return []; }
}
const writeLocalPre = (list: PreRule[]) => { try { localStorage.setItem(LS_PRE, JSON.stringify(list)); } catch { /* memoria piena */ } };
let pre: PreRule[] = readLocalPre();
/** Chiamata quando serve mandare subito i gol attesi al server (impostata dall'app, che ha l'archivio). */
let onModelNeeded: (() => void) | null = null;
export const setOnModelNeeded = (f: (() => void) | null) => { onModelNeeded = f; };
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

/** Salva sul telefono e, con l'accesso, sull'account (il server legge da lì per le notifiche). */
async function saveRemote(list: AlertRule[]): Promise<boolean> {
  if (!hasStoredSession()) return false;
  try {
    const s = await getSession();
    if (!s) return false;
    const { error } = await (await supa()).from("ta_user_data").upsert(
      { user_id: s.user.id, kind: "alert", key: "rules", value: { rules: list, pre }, updated_at: new Date().toISOString() },
      { onConflict: "user_id,kind,key" });
    return !error;
  } catch { return false; }
}

/** Modifiche fatte sul telefono e non ancora arrivate all'account: alla prossima occasione vanno su loro. */
const DIRTY = "ta.alerts.dirty";
const setDirty = (v: boolean) => { try { if (v) localStorage.setItem(DIRTY, "1"); else localStorage.removeItem(DIRTY); } catch { /* memoria non disponibile */ } };
const isDirty = () => { try { return localStorage.getItem(DIRTY) === "1"; } catch { return false; } };

export async function setRules(list: AlertRule[]): Promise<boolean> {
  rules = list.slice(0, MAX_RULES);
  writeLocal(rules);
  setDirty(true);
  emit();
  const ok = await saveRemote(rules);
  if (ok) setDirty(false);
  if (ok && onModelNeeded && rules.some((r) => r.on && (needsModel(r) || needsHist(r) || needsPre(r)))) onModelNeeded();
  return ok;
}

export async function setPreRules(list: PreRule[]): Promise<boolean> {
  pre = list.slice(0, MAX_PRE);
  writeLocalPre(pre);
  // una strategia in diretta collegata a una regola eliminata guarda di nuovo tutte le partite
  const ids = new Set(pre.map((p) => p.id));
  if (rules.some((r) => r.pre && !ids.has(r.pre))) { rules = rules.map((r) => (r.pre && !ids.has(r.pre) ? { ...r, pre: null } : r)); writeLocal(rules); }
  return setRules(rules);
}
export const savePreRule = (r: Omit<PreRule, "id"> & { id?: string }) => {
  const rule = cleanPreRule({ ...r, id: r.id ?? newId() })!;
  const i = pre.findIndex((x) => x.id === rule.id);
  return setPreRules(i < 0 ? [...pre, rule] : pre.map((x) => (x.id === rule.id ? rule : x)));
};
export const deletePreRule = (id: string) => setPreRules(pre.filter((x) => x.id !== id));
export const togglePreRule = (id: string) => setPreRules(pre.map((x) => (x.id === id ? { ...x, on: !x.on } : x)));
export function usePreRules(): PreRule[] {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((x) => x + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return pre;
}
export const getPreRules = () => pre;
export const saveRule = (r: Omit<AlertRule, "id"> & { id?: string }) => {
  const rule = cleanRule({ ...r, id: r.id ?? newId() })!;
  const i = rules.findIndex((x) => x.id === rule.id);
  return setRules(i < 0 ? [...rules, rule] : rules.map((x) => (x.id === rule.id ? rule : x)));
};
export const deleteRule = (id: string) => setRules(rules.filter((x) => x.id !== id));
export const toggleRule = (id: string) => setRules(rules.map((x) => (x.id === id ? { ...x, on: !x.on } : x)));

/**
 * Con l'accesso: le strategie dell'account sostituiscono quelle del telefono, salvo modifiche del telefono
 * non ancora arrivate all'account (o account vuoto): allora vanno su quelle del telefono.
 */
export async function syncRules(): Promise<void> {
  if (!hasStoredSession()) return;
  try {
    if (!(await getSession())) return;
    if (isDirty()) { if (await saveRemote(rules)) setDirty(false); return; }
    const { data, error } = await (await supa()).from("ta_user_data").select("value").eq("kind", "alert").eq("key", "rules").maybeSingle();
    if (error) return;
    const v = data?.value as { rules?: unknown[]; pre?: unknown[] } | undefined, remote = v?.rules;
    if (Array.isArray(remote)) {
      rules = remote.map(cleanRule).filter((x): x is AlertRule => !!x); writeLocal(rules);
      // account salvato prima della 1.37 (senza value.pre): restano le regole del telefono, e vanno su
      if (Array.isArray(v?.pre)) { pre = v.pre.map(cleanPreRule).filter((x): x is PreRule => !!x); writeLocalPre(pre); }
      else if (pre.length && await saveRemote(rules)) setDirty(false);
      emit();
    }
    else if (rules.length && await saveRemote(rules)) setDirty(false);
  } catch { /* senza rete restano quelle del telefono */ }
}

export function useRules(): AlertRule[] {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((x) => x + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return rules;
}

// ---------------------------------------------------------------------------
// Notifiche
// ---------------------------------------------------------------------------
export type PushState = "unsupported" | "ios-browser" | "denied" | "off" | "on";

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

/** Su iPhone le notifiche arrivano solo all'app aggiunta alla schermata Home. */
export async function pushState(): Promise<PushState> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return isIos() && !standalone() ? "ios-browser" : "unsupported";
  if (Notification.permission === "denied") return "denied";
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === "granted" ? "on" : "off";
}

const keyBytes = (s: string) => {
  const t = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(t, (c) => c.charCodeAt(0));
};
const deviceName = () => {
  const ua = navigator.userAgent;
  return /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "PC Windows" : /Mac/.test(ua) ? "Mac" : "Dispositivo";
};

/** Chiede il permesso, crea l'abbonamento e lo salva sull'account. Restituisce un messaggio d'errore o null. */
export async function enablePush(): Promise<string | null> {
  const s = await getSession().catch(() => null);
  if (!s) return "Accedi per ricevere le notifiche: il server deve sapere a chi mandarle.";
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return "Notifiche non permesse. Puoi attivarle dalle impostazioni del telefono o del browser.";
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC) as unknown as BufferSource });
  const j = sub.toJSON() as { endpoint: string; keys?: { p256dh?: string; auth?: string } };
  if (!j.keys?.p256dh || !j.keys.auth) return "Il browser non ha dato le chiavi della notifica: riprova.";
  const { error } = await (await supa()).from("ta_push_subs").upsert(
    { endpoint: j.endpoint, user_id: s.user.id, p256dh: j.keys.p256dh, auth: j.keys.auth, device: deviceName() }, { onConflict: "endpoint" });
  if (error) return error.code === "23514" ? "Questo browser usa un servizio di notifiche che l'app non riconosce: prova con Chrome, Edge, Firefox o Safari." : `Salvataggio non riuscito: ${error.message}`;
  await saveRemote(rules);
  return null;
}

export async function disablePush(): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  try { await (await supa()).from("ta_push_subs").delete().eq("endpoint", sub.endpoint); } catch { /* il server lo toglie al primo invio fallito */ }
  await sub.unsubscribe();
}

/** Notifica di prova su tutti i dispositivi dell'account. */
export async function testPush(): Promise<string> {
  const s = await getSession();
  if (!s) return "Accedi per provare le notifiche.";
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/ta-alerts`, {
      method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${s.access_token}` }, body: JSON.stringify({ mode: "test" }),
    });
    const j = await res.json() as { devices?: number; sent?: number; error?: string };
    if (!res.ok) return j.error ?? `Errore ${res.status}`;
    return j.sent ? `Notifica di prova mandata a ${j.sent === 1 ? "1 dispositivo" : `${j.sent} dispositivi`}.` : "Nessun dispositivo raggiunto: riattiva le notifiche.";
  } catch { return "Collegamento non riuscito: controlla la rete."; }
}

// ---------------------------------------------------------------------------
// Filtri in percentuale (1.29): probabilità del modello in diretta
// ---------------------------------------------------------------------------
/** Gol attesi da cui parte la diretta: dalle quote prese prima del via, altrimenti dalle statistiche (1.38). */
const goalsOf = (m: Match): PreGoals | null => preGoals(m, matchForecast(m), localQuotes(m.id));
/** Probabilità del modello per una partita in diretta, in percentuale (null se il modello non ha la partita). */
export function liveProbsFor(m: Match, row: LiveRow): Record<ProbKey, number | null> | null {
  const g = goalsOf(m), min = ruleMinute(row);
  if (!g || min === null) return null;
  return probValues(liveProbabilities(g.lh, g.la, { min, h: row.h, a: row.a }), favSide({ lg: m.lg, oh: m.oh ?? m.ch, oa: m.oa ?? m.ca }));
}

// ---- filtro sui numeri del passato (1.33): stessi numeri della pagina Strategie e della scheda Partite simili ----
const pref = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(`ta.${k}`); return v === null ? d : ((JSON.parse(v) as T | null) ?? d); } catch { return d; } };
/** Le strategie che si possono scegliere: le 8 pronte e quelle scritte nella pagina Strategie (salvate sul dispositivo). */
export function histChoices(): { id: string; name: string }[] {
  return [...STRATS.map((d) => ({ id: d.id, name: d.name })), ...pref<Rule[]>("strat.mine", []).map((r) => ({ id: `mia-${r.id}`, name: r.name || "La mia strategia" }))];
}
/** Strategie della partita (calcolate una volta per partita, con la commissione della pagina Strategie). */
export function matchStratsFor(m: Match, all: Match[]): MatchStrats {
  return matchStrategies(m, all, { commission: getComm(), rules: pref<Rule[]>("strat.mine", []) });
}
export interface HistCheck { ok: boolean; x: MatchStrat | null; text: string }
/** La partita rispetta il filtro sul passato? Con il testo da mostrare (es. "Lay X: 54% vincenti, ROI +3% su 230 partite simili"). */
export function histCheck(h: HistFilter, ms: MatchStrats): HistCheck {
  const x = ms.list.find((y) => y.def.id === h.s) ?? null;
  if (!x) return { ok: false, x, text: "strategia non trovata su questo dispositivo" };
  const r = x[h.g];
  const pc = (v: number) => `${Math.round(v)}%`.replace("-", "−");
  const text = `${x.def.short}: ${r.n ? `${pc(r.p * 100)} vincenti${r.roi !== null ? `, rendimento ${r.roi > 0 ? "+" : ""}${pc(r.roi)}` : ""} su ${r.n} (${HIST_GROUP[h.g]})` : `nessuna partita (${HIST_GROUP[h.g]})`}`;
  const ok = x.fit !== "no" && r.n > 0 && r.n >= (h.n ?? 1)
    && (h.win === null || Math.round(r.p * 100) >= h.win)
    && (h.roi === null || (r.roi !== null && Math.round(r.roi) >= h.roi));
  return { ok, x, text };
}
export const HIST_MIN_N = MIN_N;

// nome cambiato nella 1.38: i gol attesi partono dalle quote e vanno rimandati subito
const XG_AT = "ta.alerts.xgAt2";
/**
 * Il server non ha il modello: l'app gli lascia sull'account i gol attesi (casa, ospite) delle partite
 * dei prossimi 7 giorni, così può calcolare le stesse probabilità in diretta, e (1.33) per ogni strategia con il filtro
 * sul passato l'elenco delle partite che lo rispettano. Al massimo ogni 6 ore, e solo se serve a una strategia attiva.
 */
export async function syncModelInputs(matches: Match[], force = false): Promise<number | null> {
  const histRules = rules.filter((r) => r.on && r.hist);
  const preUsed = pre.filter((p) => rules.some((r) => r.on && r.pre === p.id));
  if (!rules.some((r) => r.on && needsModel(r)) && !histRules.length && !preUsed.length) return null;
  if (!hasStoredSession()) return null;
  try { if (!force && Date.now() - Number(localStorage.getItem(XG_AT) ?? 0) < 6 * 3600000) return null; } catch { /* memoria non disponibile */ }
  const s = await getSession().catch(() => null);
  if (!s) return null;
  const now = Date.now() / 60000, m: Record<string, [number, number]> = {}, h: Record<string, number[]> = {}, p: Record<string, number[]> = {};
  for (const r of histRules) h[r.id] = [];
  const days = new Set<number>();
  for (const x of matches) {
    if (x.ko === null || x.ko < now - 180 || x.ko > now + 7 * 1440 || x.fh !== null) continue;
    days.add(x.d);
    const g = goalsOf(x);
    if (g) m[String(x.id)] = [Math.round(g.lh * 1000) / 1000, Math.round(g.la * 1000) / 1000];
    if (histRules.length) {
      const ms = matchStratsFor(x, matches);
      for (const r of histRules) if (histCheck(r.hist!, ms).ok) h[r.id].push(x.id);
    }
  }
  // liste "Prima del via" collegate a una strategia in diretta: giorno per giorno, con il tetto
  for (const r of preUsed) p[r.id] = [...days].flatMap((d) => preListFor(r, d).list.map((y) => y.m.id));
  const { error } = await (await supa()).from("ta_user_data").upsert(
    { user_id: s.user.id, kind: "alert", key: "xg", value: { at: new Date().toISOString(), m, h, p }, updated_at: new Date().toISOString() },
    { onConflict: "user_id,kind,key" });
  if (error) return null;
  try { localStorage.setItem(XG_AT, String(Date.now())); } catch { /* memoria non disponibile */ }
  return Object.keys(m).length;
}

export interface SentAlert { rule_name: string; match_id: number; text: string; sent_at: string }
/** Ultimi avvisi mandati dal server (solo con l'accesso). */
export async function recentAlerts(): Promise<SentAlert[]> {
  if (!hasStoredSession() || !(await getSession().catch(() => null))) return [];
  const { data } = await (await supa()).from("ta_alerts_sent").select("rule_name,match_id,text,sent_at").order("sent_at", { ascending: false }).limit(20);
  return (data as SentAlert[] | null) ?? [];
}

/** Nell'app: manda i gol attesi al server quando l'archivio è pronto, e subito dopo il salvataggio di una strategia con filtri. */
export function useAlertModelSync(matches: Match[] | null) {
  useEffect(() => {
    if (!matches) return;
    setOnModelNeeded(() => { syncModelInputs(matches, true); });
    const t = setTimeout(() => { syncModelInputs(matches); }, 4000);
    return () => { clearTimeout(t); setOnModelNeeded(null); };
  }, [matches]);
}

// ---------------------------------------------------------------------------
// Prima del via (1.37): la lista di un giorno
// ---------------------------------------------------------------------------
let ixOwner: Store | null = null, ixCache: PreIndex | null = null;
/** Indice del modello e delle squadre per l'archivio attuale (si rifà quando arrivano dati nuovi). */
export function appPreIndex(): PreIndex {
  const s = getStore();
  if (!ixCache || ixOwner?.matches !== s.matches) { ixOwner = s; ixCache = preIndex(leagueAll); }
  return ixCache;
}
/** La partita con le quote scritte nella scheda Mercati (se sono più recenti di quelle scaricate), come nelle altre schede. */
export function withTyped(m: Match): Match {
  if (m.fh !== null) return m;
  const q = localQuotes(m.id);
  if (!q.draft && !q.snaps.length) return m;
  const at = getStore().generatedAt;
  return withCurrentOdds(m, currentOdds(m, q, syncSeen(m, at ? Date.parse(at) : Date.now())));
}
/** Partite del giorno che rispettano la regola, le più forti prima, con il tetto (cut = rimaste fuori). */
export function preListFor(r: PreRule, day: number): { list: PreHit[]; cut: number } {
  const s = getStore();
  const ms = (s.byDay.get(day) ?? []).filter((m) => s.leagueByCode.has(m.lg)).map(withTyped);
  return preSelect(r, ms, appPreIndex(), (m) => (r.hist ? histCheck(r.hist, matchStratsFor(m, s.matches)).ok : null));
}
/** Partite entrate in una lista nei giorni intorno a oggi (per le strategie in diretta collegate). */
export function preIdsNow(r: PreRule, today = todayDay()): Set<number> {
  return new Set([today - 1, today, today + 1].flatMap((d) => preListFor(r, d).list.map((x) => x.m.id)));
}

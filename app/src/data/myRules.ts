// Le strategie scritte da chi gioca ("Sul passato"): stanno nel browser e, con l'accesso, anche nell'account,
// una riga per strategia (ta_user_data, kind "studyRule"). Ogni dispositivo ricorda quale versione di ognuna è già
// nell'account: così si distingue una strategia tolta altrove da una scritta qui e non ancora salvata.
import { SCORE_LABEL, type Rule } from "../stats/strategies";
import { getSession, hasStoredSession, loadPersonal, supa } from "./personal";

export const RULE_KIND = "studyRule";
const LS = "ta.strat.mine", LS_SYNC = "ta.strat.sync";
/** known: versione (upd) già nell'account; del: eliminate qui e non ancora tolte dall'account, con la versione eliminata. */
interface Sync { uid: string; known: Record<string, number>; del: Record<string, number> }

const MARKETS = ["1", "X", "2", "fav", "dog", "over", "under", "more", "none"];
const num = (v: unknown) => typeof v === "number" && Number.isFinite(v), numOrNull = (v: unknown) => v === null || num(v);
/** Una regola letta dall'account si usa solo se questa versione dell'app la capisce tutta. */
function isRule(v: unknown): v is Rule {
  const r = v as Rule | null;
  return !!r && typeof r === "object" && !!r.id && [r.id, r.name, r.league].every((x) => typeof x === "string") && ["pre", "live"].includes(r.when)
    && Object.hasOwn(SCORE_LABEL, r.score) && ["any", "h", "a"].includes(r.favSide) && ["back", "lay"].includes(r.side) && MARKETS.includes(r.market)
    && num(r.minute) && num(r.line) && numOrNull(r.favMin) && numOrNull(r.favMax);
}

const read = <T,>(k: string, ok: (v: unknown) => boolean, none: T): T => { try { const v = JSON.parse(localStorage.getItem(k) ?? "null") as unknown; return ok(v) ? (v as T) : none; } catch { return none; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* memoria piena */ } };
let seen: { raw: string | null; list: Rule[] } | null = null;
/** Lo stesso elenco finché non cambia davvero: chi lo usa rifà i conti sull'archivio solo quando serve. */
export function getMyRules(): Rule[] {
  let raw: string | null = null;
  try { raw = localStorage.getItem(LS); } catch { /* memoria non disponibile */ }
  if (seen?.raw !== raw || !seen) seen = { raw, list: read<Rule[]>(LS, Array.isArray, []) };
  return seen.list;
}
const getSync = () => read<Sync>(LS_SYNC, (v) => !!(v as Sync | null)?.known && !!(v as Sync).del, { uid: "", known: {}, del: {} });
const at = (r: Rule) => r.upd ?? 0;

const subs = new Set<() => void>();
export const onMyRules = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const emit = () => subs.forEach((f) => f());

/** Tutto quello che c'è su questo dispositivo è anche nell'account? */
export function rulesSaved(): boolean {
  const s = getSync();
  return hasStoredSession() && !Object.keys(s.del).length && getMyRules().every((r) => s.known[r.id] === at(r));
}

/** Unisce dispositivo e account. unread: righe dell'account che questa versione non sa leggere (non si toccano). */
function merge(mine: Rule[], remote: Rule[], unread: Set<string>, s: Sync) {
  const here = new Set(mine.map((r) => r.id)), there = new Map(remote.map((r) => [r.id, r]));
  const list: Rule[] = [], push: Rule[] = [], known: Sync["known"] = {};
  const keep = (r: Rule) => { list.push(r); known[r.id] = at(r); };
  for (const l of mine) {
    const r = there.get(l.id), clean = s.known[l.id] === at(l);
    if (unread.has(l.id)) { list.push(l); if (clean) known[l.id] = at(l); }
    else if (r && (clean || at(r) >= at(l))) keep(r);
    else if (r || !clean) { list.push(l); push.push(l); }
    // altrimenti era già nell'account e non c'è più: tolta da un altro dispositivo
  }
  const gone = (r: Rule) => s.del[r.id] !== undefined && at(r) <= s.del[r.id]!; // se altrove è stata cambiata dopo, resta
  for (const r of remote) if (!here.has(r.id) && !gone(r)) keep(r);
  return { list, push, known, del: remote.filter((r) => !here.has(r.id) && gone(r)).map((r) => r.id) };
}

async function once(): Promise<boolean> {
  if (!hasStoredSession()) return false;
  try {
    const session = await getSession();
    if (!session) return false;
    const uid = session.user.id, rows = await loadPersonal(RULE_KIND);
    // da qui alla scrittura nel browser niente attese: una modifica fatta intanto non si perde
    let s = getSync(), mine = getMyRules();
    if (s.uid !== uid) {
      // un altro account su questo dispositivo: le strategie già salvate nel primo restano solo lì
      if (s.uid) mine = mine.filter((r) => s.known[r.id] !== at(r));
      s = { uid, known: {}, del: {} };
    }
    const m = merge(mine, rows.map((r) => r.value).filter(isRule), new Set(rows.filter((r) => !isRule(r.value)).map((r) => r.key)), s);
    write(LS, m.list); write(LS_SYNC, { uid, known: m.known, del: s.del });
    emit();
    const sb = await supa(), now = new Date().toISOString();
    if (m.push.length) {
      const { error } = await sb.from("ta_user_data").upsert(m.push.map((r) => ({ user_id: uid, kind: RULE_KIND, key: r.id, value: r, updated_at: now })), { onConflict: "user_id,kind,key" });
      if (error) throw new Error(error.message);
    }
    if (m.del.length) {
      const { error } = await sb.from("ta_user_data").delete().eq("kind", RULE_KIND).in("key", m.del);
      if (error) throw new Error(error.message);
    }
    const done = getSync();
    for (const r of m.push) done.known[r.id] = at(r);
    for (const id of Object.keys(s.del)) if (done.del[id] === s.del[id]) delete done.del[id];
    write(LS_SYNC, done);
  } catch { /* senza rete restano sul dispositivo: si riprova alla prossima occasione */ }
  return rulesSaved();
}

let queue: Promise<boolean> = Promise.resolve(false), busy = 0;
/** Mette d'accordo dispositivo e account, un giro alla volta. true = tutto salvato nell'account. */
export function syncMyRules(): Promise<boolean> {
  busy++;
  return (queue = queue.then(once).finally(() => { busy--; emit(); }));
}
/** Dove sono adesso: solo qui, in viaggio, nell'account, o in attesa della rete. */
export const rulesState = () => (!hasStoredSession() ? "device" : rulesSaved() ? "saved" : busy ? "busy" : "wait");

export function saveMyRule(rule: Rule): Promise<boolean> {
  const mine = getMyRules(), old = mine.find((r) => r.id === rule.id);
  const r = { ...rule, upd: Math.max(Date.now(), (old ? at(old) : 0) + 1) };
  write(LS, old ? mine.map((x) => (x.id === r.id ? r : x)) : [...mine, r]);
  emit();
  return syncMyRules();
}
export function deleteMyRule(id: string): Promise<boolean> {
  const mine = getMyRules(), old = mine.find((r) => r.id === id), s = getSync();
  if (old) { s.del[id] = at(old); delete s.known[id]; write(LS_SYNC, s); }
  write(LS, mine.filter((r) => r.id !== id));
  emit();
  return syncMyRules();
}

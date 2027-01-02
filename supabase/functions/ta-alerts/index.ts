// Edge Function ta-alerts (1.26): controlla le strategie di chi ha attivato le notifiche sulla diretta
// (v1/live.json, scritto da ta-sync ogni minuto) e manda un avviso una sola volta per strategia e partita.
// Chiamate (POST JSON):
//   header x-ta-token, {mode:'tick', wait?:secondi}   dal cron ta-live, ogni minuto in cui si gioca
//   header x-ta-token, {mode:'guasti', text}           da ta_guasti_tick: dati da controllare, solo ai dispositivi del proprietario
//   header Authorization: Bearer <accesso>, {mode:'test'}   notifica di prova sui dispositivi di chi chiama
// Chiave privata delle notifiche: segreto VAPID_PRIVATE oppure, se manca, il Vault (ta_vapid_private, solo service_role).
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
import { alertText, cleanRule, favSide, needsHist, needsModel, needsPre, probValues, ruleMatches, ruleMinute, type AlertRule, type LiveLike, MAX_RULES, type ProbKey } from "./rules.ts";
import { liveProbabilities } from "./model.ts";
import { sendPush, type PushSub, type Vapid } from "./webpush.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
// chiave pubblica: la stessa di app/src/config.ts (VAPID_PUBLIC)
const vapid: Vapid = {
  publicKey: Deno.env.get("VAPID_PUBLIC") ?? "BAuw8pO9w0HFmqMUcdGOp68tkXjaUoBhz9DWtuuJ63vBzFrAK6pLM70dEqLDWBzv5Fb7C1EJV2sTh8QKbx_Tec8",
  privateKey: Deno.env.get("VAPID_PRIVATE") ?? "",
  subject: Deno.env.get("VAPID_SUBJECT") ?? "https://antoniodenuccio1995-a11y.github.io/Trading-sport/",
};

type SubRow = PushSub & { user_id: string };

async function push(subs: SubRow[], data: unknown, ttl?: number) {
  let sent = 0;
  for (const s of subs) {
    try {
      const code = await sendPush(s, data, vapid, ttl);
      if (code === 404 || code === 410) await db.from("ta_push_subs").delete().eq("endpoint", s.endpoint);
      else if (code < 300) sent++;
    } catch { /* un dispositivo irraggiungibile non ferma gli altri */ }
  }
  return sent;
}

async function tick(wait: number) {
  // ta-sync scrive la diretta nello stesso minuto: si aspetta che abbia finito
  if (wait > 0) await new Promise((r) => setTimeout(r, wait * 1000));
  const { data: subs } = await db.from("ta_push_subs").select("user_id,endpoint,p256dh,auth");
  if (!subs?.length) return { subs: 0 };
  const file = await db.storage.from("ta-data").download("v1/live.json");
  if (file.error) throw new Error(`live.json: ${file.error.message}`);
  const live = JSON.parse(await file.data.text()) as { at: string; m: Record<string, LiveLike> };
  if (Date.now() - Date.parse(live.at) > 5 * 60000) return { subs: subs.length, stale: true };
  const ids = Object.entries(live.m).filter(([, r]) => r.st === "in").map(([id]) => Number(id));
  if (!ids.length) return { subs: subs.length, live: 0 };

  const users = [...new Set(subs.map((s) => s.user_id))];
  const { data: ruleRows } = await db.from("ta_user_data").select("user_id,value").eq("kind", "alert").eq("key", "rules").in("user_id", users);
  const rules = new Map<string, AlertRule[]>();
  for (const r of ruleRows ?? []) {
    const list = (Array.isArray((r.value as { rules?: unknown })?.rules) ? (r.value as { rules: unknown[] }).rules : [])
      .map(cleanRule).filter((x): x is AlertRule => !!x && x.on).slice(0, MAX_RULES);
    if (list.length) rules.set(r.user_id, list);
  }
  if (!rules.size) return { subs: subs.length, live: ids.length, rules: 0 };

  // lasciati dall'app (chiave 'xg'): gol attesi della vigilia (m), partite che rispettano il filtro sul passato (h)
  // e partite delle liste "Prima del via" (p, 1.37)
  const xg = new Map<string, Record<string, [number, number]>>(), hist = new Map<string, Record<string, number[]>>(), preL = new Map<string, Record<string, number[]>>();
  const needXg = [...rules].filter(([, l]) => l.some((r) => needsModel(r) || needsHist(r) || needsPre(r))).map(([u]) => u);
  if (needXg.length) {
    const { data: xr } = await db.from("ta_user_data").select("user_id,value").eq("kind", "alert").eq("key", "xg").in("user_id", needXg);
    for (const r of xr ?? []) {
      const v = r.value as { at?: string; m?: unknown; h?: unknown; p?: unknown } | null;
      // dopo 8 giorni senza aprire l'app i dati sono vecchi: le strategie con filtri non scattano
      if (!v || !(Date.now() - Date.parse(v.at ?? "") < 8 * 86400000)) continue;
      if (v.m && typeof v.m === "object") xg.set(r.user_id, v.m as Record<string, [number, number]>);
      if (v.h && typeof v.h === "object") hist.set(r.user_id, v.h as Record<string, number[]>);
      if (v.p && typeof v.p === "object") preL.set(r.user_id, v.p as Record<string, number[]>);
    }
  }
  const probsOf = (uid: string, id: number, row: LiveLike, fav: "h" | "a" | null): Record<ProbKey, number | null> | null => {
    const l = xg.get(uid)?.[String(id)], min = ruleMinute(row);
    if (!Array.isArray(l) || !(l[0] > 0) || !(l[1] > 0) || min === null) return null;
    return probValues(liveProbabilities(Number(l[0]), Number(l[1]), { min, h: row.h, a: row.a }), fav);
  };

  const { data: ms } = await db.from("ta_matches").select("id,league,home_id,away_id,o_h,o_a,c_h,c_a").in("id", ids);
  const teamIds = [...new Set((ms ?? []).flatMap((m) => [m.home_id, m.away_id]))];
  const { data: teams } = await db.from("ta_teams").select("id,name").in("id", teamIds.length ? teamIds : [0]);
  const tname = new Map((teams ?? []).map((t) => [t.id, t.name as string]));

  let hits = 0, sent = 0;
  for (const [uid, list] of rules) {
    const mine = subs.filter((s) => s.user_id === uid);
    for (const m of ms ?? []) {
      const row = live.m[String(m.id)];
      const pre = { lg: m.league, oh: Number(m.o_h ?? m.c_h) || null, oa: Number(m.o_a ?? m.c_a) || null };
      let probs: Record<ProbKey, number | null> | null | undefined;
      for (const rule of list) {
        if (needsModel(rule) && probs === undefined) probs = probsOf(uid, m.id, row, favSide(pre));
        const h = hist.get(uid)?.[rule.id], p = rule.pre ? preL.get(uid)?.[rule.pre] : null;
        if (!ruleMatches(rule, row, pre, probs ?? null, Array.isArray(h) && h.includes(m.id), Array.isArray(p) && p.includes(m.id))) continue;
        const text = alertText(row, tname.get(m.home_id) ?? "Casa", tname.get(m.away_id) ?? "Ospite");
        // una volta sola per strategia e partita: se la riga c'è già, l'avviso è partito
        const { data: fresh } = await db.from("ta_alerts_sent")
          .upsert({ user_id: uid, rule_id: rule.id, match_id: m.id, rule_name: rule.name, text }, { onConflict: "user_id,rule_id,match_id", ignoreDuplicates: true })
          .select("match_id");
        if (!fresh?.length) continue;
        hits++;
        sent += await push(mine, { title: rule.name, body: text, tag: `ta-${rule.id}-${m.id}`, url: `#/partita/${m.id}` });
      }
    }
  }
  return { subs: subs.length, live: ids.length, users: rules.size, hits, sent };
}

/** Guasti nella raccolta dei dati: riguardano solo chi cura l'app, non chi la usa. */
async function guasti(text: string) {
  const { data: admins } = await db.from("ta_admins").select("user_id");
  const { data: subs, error } = await db.from("ta_push_subs").select("user_id,endpoint,p256dh,auth").in("user_id", (admins ?? []).map((a) => a.user_id));
  if (error) throw new Error(error.message);
  // un giorno di tempo per la consegna: il telefono può essere spento
  return { devices: subs?.length ?? 0, sent: await push(subs ?? [], { title: "Dati da controllare", body: text.slice(0, 500), tag: "ta-guasti", url: "#/dati" }, 86400) };
}

Deno.serve(async (req) => {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type, apikey, x-client-info" },
  });
  if (req.method === "OPTIONS") return json({});
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  if (!vapid.privateKey) {
    const { data } = await db.rpc("ta_vapid_private");
    vapid.privateKey = typeof data === "string" ? data : "";
  }
  if (!vapid.privateKey) return json({ error: "chiavi delle notifiche mancanti" }, 500);
  let body: { mode?: string; wait?: number; text?: string } = {};
  try { body = await req.json(); } catch { /* corpo vuoto */ }
  try {
    if (body.mode === "test") {
      const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
      const { data: u } = await db.auth.getUser(jwt);
      if (!u?.user) return json({ error: "accedi per provare le notifiche" }, 401);
      const { data: subs } = await db.from("ta_push_subs").select("user_id,endpoint,p256dh,auth").eq("user_id", u.user.id);
      const sent = await push(subs ?? [], { title: "Avvisi attivi", body: "Le notifiche delle tue strategie arriveranno così.", tag: "ta-test", url: "#/avvisi" });
      return json({ devices: subs?.length ?? 0, sent });
    }
    const { data: ok } = await db.rpc("ta_check_sync_token", { p_token: req.headers.get("x-ta-token") ?? "" });
    if (!ok) return json({ error: "non autorizzato" }, 401);
    if (body.mode === "guasti") return body.text ? json(await guasti(body.text)) : json({ error: "testo mancante" }, 400);
    const t0 = Date.now();
    return json({ ...(await tick(Math.min(60, Math.max(0, body.wait ?? 25)))), ms: Date.now() - t0 });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});

// Avvisi (1.26): strategie con condizioni sulla diretta e notifiche quando una partita le rispetta.
import { useEffect, useMemo, useState } from "preact/hooks";
import { deleteRule, disablePush, EMPTY_RULE, enablePush, pushState, recentAlerts, saveRule, syncRules, TEMPLATES, testPush, toggleRule, useRules, type AlertRule, type PushState, type SentAlert } from "../../data/alerts";
import { liveClock, NO_LIVE, useLiveFile } from "../../data/live";
import { leagueName, matchById, teamName } from "../../data/store";
import { cleanRule, ruleMatches, SCORE_LABEL, type ScoreRule } from "../../../../supabase/functions/ta-alerts/rules";
import { Card, DecimalInput, fmtOdd, useStore } from "../components/common";
import { useSession } from "../components/session";
import { href, type Route } from "../router";

/** Le condizioni della strategia in parole, nell'ordine in cui si leggono. */
export function ruleSummary(r: AlertRule): string {
  const out = [`dal ${r.from}' al ${r.to}'`];
  if (r.score !== "any") out.push(SCORE_LABEL[r.score].toLowerCase());
  if (r.gMin !== null && r.gMax !== null) out.push(r.gMin === r.gMax ? `${r.gMin} gol in tutto` : `da ${r.gMin} a ${r.gMax} gol`);
  else if (r.gMin !== null) out.push(`almeno ${r.gMin} gol`);
  else if (r.gMax !== null) out.push(`al massimo ${r.gMax} gol`);
  if (r.sotMin !== null) out.push(`almeno ${r.sotMin} tiri in porta`);
  if (r.shMin !== null) out.push(`almeno ${r.shMin} tiri`);
  if (r.coMin !== null) out.push(`almeno ${r.coMin} corner`);
  if (r.noRed) out.push("nessun espulso");
  if (r.favMax !== null) out.push(`favorita a quota fino a ${fmtOdd(r.favMax)}`);
  out.push(r.leagues.length ? r.leagues.map(leagueName).join(", ") : "tutti i campionati");
  return out.join(" · ");
}

const pre = (id: number) => {
  const m = matchById(id);
  return m ? { lg: m.lg, oh: m.oh ?? m.ch, oa: m.oa ?? m.ca } : null;
};

/** Strategia da precompilare dall'indirizzo (#/avvisi?nuova=<JSON>), es. dalla pagina Strategie. */
function fromLink(q: URLSearchParams): Omit<AlertRule, "id"> | null {
  const raw = q.get("nuova");
  if (!raw) return null;
  try {
    const r = cleanRule({ ...EMPTY_RULE, ...JSON.parse(raw), id: "x" });
    if (!r) return null;
    const { id: _id, ...rest } = r;
    return { ...rest, on: true };
  } catch { return null; }
}

export function AlertsPage({ route }: { route: Route }) {
  const s = useStore();
  const rules = useRules();
  const session = useSession();
  const [edit, setEdit] = useState<(Omit<AlertRule, "id"> & { id?: string }) | null>(() => fromLink(route.q));
  useEffect(() => { const r = fromLink(route.q); if (r) setEdit(r); }, [route.q.get("nuova")]);
  const [saved, setSaved] = useState("");
  useEffect(() => { if (session) syncRules(); }, [session?.user.id]);

  const { file, err } = useLiveFile(true);
  const live = useMemo(() => Object.entries(file?.m ?? {}).filter(([, r]) => r.st === "in"), [file]);
  const hits = useMemo(() => {
    const out: { rule: AlertRule; id: number }[] = [];
    for (const [id, row] of live) {
      const p = pre(Number(id));
      if (!p) continue;
      for (const r of rules) if (ruleMatches(r, row, p)) out.push({ rule: r, id: Number(id) });
    }
    return out;
  }, [live, rules, s.matches]);

  const store = async (r: Omit<AlertRule, "id"> & { id?: string }) => {
    const cloud = await saveRule({ ...r, name: r.name.trim() || "Strategia" });
    setEdit(null);
    setSaved(cloud ? "Strategia salvata, anche sull'account." : session ? "Strategia salvata su questo dispositivo: l'account non ha risposto, riprova più tardi." : "Strategia salvata su questo dispositivo. Accedi per ricevere le notifiche.");
  };

  return (
    <>
      <div class="page-head"><h1>Avvisi</h1><span class="sub">Le tue strategie, controllate ogni minuto in diretta</span></div>
      <PushCard session={!!session} count={rules.filter((r) => r.on).length} />

      <Card title="Adesso in diretta">
        {err && !file ? <p class="muted">Diretta non raggiungibile: riprovo tra un minuto.</p>
          : !file ? <p class="muted">Carico la diretta…</p>
          : !rules.some((r) => r.on) ? <p class="muted">Nessuna strategia attiva. Creane una qui sotto.</p>
          : hits.length === 0 ? <p class="muted">Nessuna partita rispetta le tue strategie adesso{live.length ? ` (${live.length === 1 ? "1 partita in corso" : `${live.length} partite in corso`}).` : ": non si gioca."}</p>
          : <ul class="al-hits">{hits.map(({ rule, id }) => {
              const row = file.m[String(id)], m = matchById(id)!;
              return (
                <li key={`${rule.id}-${id}`}>
                  <a href={href(["partita", id], { tab: "minuti" })}>
                    <b>{teamName(m.h)}–{teamName(m.a)} {row.h}-{row.a}</b>
                    <span class="muted">{liveClock(row)} · {rule.name}</span>
                  </a>
                </li>
              );
            })}</ul>}
        <p class="note">L'avviso dice solo che le condizioni sono vere adesso: non dice che conviene entrare. Le quote in diretta non le abbiamo, quindi le condizioni non le usano. {(() => { const no = s.leagues.filter((l) => NO_LIVE.has(l.code)).map((l) => l.name); return no.length ? `${no.join(" e ")} non hanno diretta.` : ""; })()}</p>
      </Card>

      {edit && <RuleEditor key={edit.id ?? "nuova"} value={edit} onSave={store} onCancel={() => setEdit(null)} leagues={s.leagues.filter((l) => !NO_LIVE.has(l.code)).map((l) => l.code)} />}

      <Card title="Le tue strategie" right={!edit && rules.length < 20 ? <button type="button" class="btn primary" onClick={() => { setSaved(""); setEdit({ ...EMPTY_RULE, name: `Strategia ${rules.length + 1}` }); }}>Nuova strategia</button> : undefined}>
        {saved && <p class="note" role="status">{saved}</p>}
        {rules.length === 0 && <p class="muted">Ancora nessuna strategia. Parti da un modello e cambia i numeri come vuoi:</p>}
        {rules.length > 0 && (
          <ul class="al-rules">
            {rules.map((r) => (
              <li key={r.id} class={r.on ? "" : "off"}>
                <div class="al-rule-txt"><b>{r.name}</b><span class="muted">{ruleSummary(r)}</span></div>
                <div class="al-rule-act">
                  <label class="al-switch"><input type="checkbox" checked={r.on} onChange={() => toggleRule(r.id)} /> {r.on ? "Attiva" : "Spenta"}</label>
                  <button type="button" class="btn" onClick={() => { setSaved(""); setEdit(r); }}>Modifica</button>
                  <button type="button" class="btn" aria-label={`Elimina ${r.name}`} onClick={() => { if (confirm(`Eliminare «${r.name}»?`)) deleteRule(r.id); }}>Elimina</button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {!edit && rules.length < 20 && (
          <div class="al-tpl">
            {rules.length > 0 && <p class="muted">Oppure parti da un modello:</p>}
            {TEMPLATES.map((t) => (
              <button type="button" key={t.key} class="al-tpl-b" onClick={() => { setSaved(""); setEdit({ ...t.rule, on: true }); }}>
                <b>{t.title}</b><span>{t.text}</span>
              </button>
            ))}
          </div>
        )}
      </Card>

      {session && <History />}
    </>
  );
}

function PushCard({ session, count }: { session: boolean; count: number }) {
  const [st, setSt] = useState<PushState | null>(null);
  const [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { pushState().then(setSt).catch(() => setSt("unsupported")); }, []);
  const run = async (fn: () => Promise<string | null | void>) => {
    setBusy(true); setMsg("");
    try { const m = await fn(); if (m) setMsg(m); } catch (e) { setMsg((e as Error).message); }
    finally { setBusy(false); setSt(await pushState().catch(() => "unsupported" as const)); }
  };
  return (
    <Card title="Notifiche su questo dispositivo">
      {st === null ? <p class="muted">Controllo…</p>
        : st === "ios-browser" ? <p>Su iPhone le notifiche arrivano solo all'app aggiunta alla schermata Home: apri il sito in Safari, tocca Condividi e poi «Aggiungi alla schermata Home», e attivale da lì.</p>
        : st === "unsupported" ? <p>Questo browser non riceve notifiche. Le partite che rispettano le strategie le vedi comunque qui sotto, con l'app aperta.</p>
        : st === "denied" ? <p>Le notifiche sono bloccate per questo sito. Riattivale dalle impostazioni del telefono o del browser, poi torna qui.</p>
        : !session ? <p>Per ricevere le notifiche serve l'accesso: il server deve sapere a chi mandarle. <a href="#/personale">Accedi dall'Area personale</a>.</p>
        : st === "on" ? (
          <>
            <p><b>Attive.</b> {count ? `Ti avviso quando una partita rispetta ${count === 1 ? "la tua strategia attiva" : `una delle ${count} strategie attive`}, anche con l'app chiusa. Un avviso per strategia e partita.` : "Accendi almeno una strategia per ricevere avvisi."}</p>
            <div class="row">
              <button type="button" class="btn" disabled={busy} onClick={() => run(testPush)}>Manda una prova</button>
              <button type="button" class="btn" disabled={busy} onClick={() => run(disablePush)}>Spegni su questo dispositivo</button>
            </div>
          </>
        ) : (
          <>
            <p>Ricevi un avviso quando una partita rispetta una tua strategia, anche con l'app chiusa.</p>
            <button type="button" class="btn primary" disabled={busy} onClick={() => run(enablePush)}>Attiva le notifiche</button>
          </>
        )}
      {msg && <p class="note" role="status">{msg}</p>}
    </Card>
  );
}

function History() {
  const [list, setList] = useState<SentAlert[] | null>(null);
  useEffect(() => { recentAlerts().then(setList).catch(() => setList([])); }, []);
  if (!list?.length) return null;
  const when = (t: string) => new Date(t).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <Card title="Ultimi avvisi">
      <ul class="al-hits">
        {list.map((a) => (
          <li key={`${a.rule_name}-${a.match_id}-${a.sent_at}`}>
            <a href={href(["partita", a.match_id], { tab: "minuti" })}><b>{a.text}</b><span class="muted">{when(a.sent_at)} · {a.rule_name}</span></a>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function IntIn({ label, value, onValue, min = 0, max = 90 }: { label: string; value: number | null; onValue: (v: number | null) => void; min?: number; max?: number }) {
  return (
    <label>{label}
      <input class="input" type="number" inputMode="numeric" min={min} max={max} placeholder="—" value={value ?? ""}
        onInput={(e) => { const t = (e.target as HTMLInputElement).value; const n = t === "" ? null : Math.round(Number(t)); onValue(n === null || !Number.isFinite(n) ? null : Math.min(max, Math.max(min, n))); }} />
    </label>
  );
}

function RuleEditor({ value, onSave, onCancel, leagues }: { value: Omit<AlertRule, "id"> & { id?: string }; onSave: (r: Omit<AlertRule, "id"> & { id?: string }) => void; onCancel: () => void; leagues: string[] }) {
  const [r, setR] = useState(value);
  const set = <K extends keyof AlertRule>(k: K, v: AlertRule[K]) => setR((x) => ({ ...x, [k]: v }));
  const toggleLg = (c: string) => set("leagues", r.leagues.includes(c) ? r.leagues.filter((x) => x !== c) : [...r.leagues, c]);
  const bad = r.from > r.to ? "Il minuto di inizio è dopo quello di fine." : r.gMin !== null && r.gMax !== null && r.gMin > r.gMax ? "I gol minimi sono più dei massimi." : "";
  return (
    <Card title={value.id ? "Modifica strategia" : "Nuova strategia"}>
      <form class="al-form" onSubmit={(e) => { e.preventDefault(); if (!bad) onSave(r); }}>
        <div class="form-grid">
          <label class="span2">Nome<input class="input" maxLength={60} value={r.name} onInput={(e) => set("name", (e.target as HTMLInputElement).value)} /></label>
          <IntIn label="Dal minuto" value={r.from} onValue={(v) => set("from", v ?? 0)} />
          <IntIn label="Al minuto" value={r.to} onValue={(v) => set("to", v ?? 90)} />
          <label class="span2">Risultato
            <select class="input" value={r.score} onChange={(e) => set("score", (e.target as HTMLSelectElement).value as ScoreRule)}>
              {(Object.keys(SCORE_LABEL) as ScoreRule[]).map((k) => <option key={k} value={k}>{SCORE_LABEL[k]}</option>)}
            </select>
          </label>
          <IntIn label="Gol in tutto, almeno" value={r.gMin} onValue={(v) => set("gMin", v)} max={15} />
          <IntIn label="Gol in tutto, al massimo" value={r.gMax} onValue={(v) => set("gMax", v)} max={15} />
          <IntIn label="Tiri in porta, almeno" value={r.sotMin} onValue={(v) => set("sotMin", v)} max={60} />
          <IntIn label="Tiri, almeno" value={r.shMin} onValue={(v) => set("shMin", v)} max={80} />
          <IntIn label="Corner, almeno" value={r.coMin} onValue={(v) => set("coMin", v)} max={40} />
          <label>Quota favorita fino a<DecimalInput class="input" placeholder="—" value={r.favMax} onValue={(v) => set("favMax", v)} /></label>
          <label class="check"><input type="checkbox" checked={r.noRed} onChange={() => set("noRed", !r.noRed)} /> Nessun espulso</label>
        </div>
        <p class="al-lab">Campionati <span class="muted">{r.leagues.length ? `${r.leagues.length} scelti` : "nessuno scelto = tutti"}</span></p>
        <div class="chips">
          {leagues.map((c) => <button type="button" key={c} class={`chip${r.leagues.includes(c) ? " on" : ""}`} aria-pressed={r.leagues.includes(c)} onClick={() => toggleLg(c)}>{leagueName(c)}</button>)}
        </div>
        <p class="note">Tiri, tiri in porta e corner sono delle due squadre insieme. La quota della favorita è quella pre-partita (media dei bookmaker): le partite senza quota non entrano nelle condizioni sulla favorita. L'intervallo conta come 45'.</p>
        {bad && <p class="note err" role="alert">{bad}</p>}
        <div class="row">
          <button class="btn primary" disabled={!!bad}>Salva</button>
          <button type="button" class="btn" onClick={onCancel}>Annulla</button>
        </div>
      </form>
    </Card>
  );
}

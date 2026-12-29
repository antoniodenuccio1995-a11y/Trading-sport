// Avvisi (1.26; dalla 1.33 solo le partite segnalate e gli ultimi avvisi, le strategie stanno in Impostazioni;
// dalla 1.37 anche "Prima del via": le partite di oggi e domani che rispettano le regole sui numeri della vigilia).
import { useEffect, useMemo, useState } from "preact/hooks";
import { histCheck, liveProbsFor, matchStratsFor, preIdsNow, preListFor, pushState, recentAlerts, syncRules, usePreRules, useRules, type AlertRule, type PushState, type SentAlert } from "../../data/alerts";
import { dayLong, kickoffTime, relativeDay, todayDay } from "../../data/dates";
import { preSig, type PreRule } from "../../stats/prematch";
import { CheckView } from "../sections/MyPreRules";
import { liveClock, NO_LIVE, useLiveFile } from "../../data/live";
import { matchById, teamName } from "../../data/store";
import { PROB_LABEL, ruleMatches } from "../../../../supabase/functions/ta-alerts/rules";
import { Card, Seg, useStore } from "../components/common";
import { useSession } from "../components/session";
import { href } from "../router";

const SETTINGS = "#/impostazioni";

export function AlertsPage() {
  const s = useStore();
  const rules = useRules();
  const pre = usePreRules();
  const session = useSession();
  useEffect(() => { if (session) syncRules(); }, [session?.user.id]);
  const [push, setPush] = useState<PushState | null>(null);
  useEffect(() => { pushState().then(setPush).catch(() => setPush("unsupported")); }, []);

  const { file, err } = useLiveFile(true);
  const live = useMemo(() => Object.entries(file?.m ?? {}).filter(([, r]) => r.st === "in"), [file]);
  // partite delle liste "Prima del via" collegate a una strategia in diretta
  const preSets = useMemo(() => {
    const out = new Map<string, Set<number>>();
    for (const r of rules) if (r.on && r.pre && !out.has(r.pre)) { const p = pre.find((x) => x.id === r.pre); out.set(r.pre, p ? preIdsNow(p) : new Set()); }
    return out;
  }, [rules, pre, s.matches]);
  const hits = useMemo(() => {
    const out: { rule: AlertRule; id: number; probs: string[] }[] = [];
    for (const [id, row] of live) {
      const m = matchById(Number(id));
      if (!m) continue;
      const pm = { lg: m.lg, oh: m.oh ?? m.ch, oa: m.oa ?? m.ca };
      let probs: ReturnType<typeof liveProbsFor> | undefined, ms: ReturnType<typeof matchStratsFor> | undefined;
      for (const r of rules) {
        if (!r.on) continue;
        if (r.probs.length && probs === undefined) probs = liveProbsFor(m, row);
        const hc = r.hist ? histCheck(r.hist, (ms ??= matchStratsFor(m, s.matches))) : null;
        const preOk = r.pre ? preSets.get(r.pre)?.has(m.id) ?? false : null;
        if (!ruleMatches(r, row, pm, probs ?? null, hc?.ok ?? null, preOk)) continue;
        out.push({ rule: r, id: m.id, probs: [...r.probs.map((f) => `${PROB_LABEL[f.k]} ${Math.round(probs![f.k]!)}%`), ...(hc ? [hc.text] : [])] });
      }
    }
    return out;
  }, [live, rules, s.matches, preSets]);
  const active = rules.filter((r) => r.on).length;

  return (
    <>
      <div class="page-head"><h1>Avvisi</h1><span class="sub">Le partite che rispettano le tue regole: prima del via e in diretta</span></div>
      <PreMatchCard rules={pre} live={rules} />
      <Card title="Adesso in diretta" right={<a class="btn" href={SETTINGS}>Imposta le strategie</a>}>
        {err && !file ? <p class="muted">Diretta non raggiungibile: riprovo tra un minuto.</p>
          : !file ? <p class="muted">Carico la diretta…</p>
          : !active ? <p class="muted">Nessuna strategia attiva. <a href={SETTINGS}>Creane una nelle Impostazioni</a>.</p>
          : hits.length === 0 ? <p class="muted">Nessuna partita rispetta le tue strategie adesso{live.length ? ` (${live.length === 1 ? "1 partita in corso" : `${live.length} partite in corso`}).` : ": non si gioca."}</p>
          : <ul class="al-hits">{hits.map(({ rule, id, probs }) => {
              const row = file.m[String(id)], m = matchById(id)!;
              return (
                <li key={`${rule.id}-${id}`}>
                  <a href={href(["partita", id], { tab: "minuti" })}>
                    <b>{teamName(m.h)}–{teamName(m.a)} {row.h}-{row.a}</b>
                    <span class="muted">{liveClock(row)} · {rule.name}{probs.length ? ` · ${probs.join(" · ")}` : ""}</span>
                  </a>
                </li>
              );
            })}</ul>}
        {active > 0 && push !== null && push !== "on" && (
          <p class="note">{session ? "Le notifiche su questo dispositivo sono spente: " : "Per ricevere le notifiche serve l'accesso: "}<a href={SETTINGS}>attivale dalle Impostazioni</a>.</p>
        )}
        <p class="note">L'avviso dice solo che le condizioni sono vere adesso: non dice che conviene entrare. Le quote in diretta non le abbiamo, quindi le condizioni non le usano. {(() => { const no = s.leagues.filter((l) => NO_LIVE.has(l.code)).map((l) => l.name); return no.length ? `${no.join(" e ")} non hanno diretta.` : ""; })()}</p>
      </Card>
      {session && <History />}
    </>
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

/** Prima del via: per ogni regola attiva, le partite del giorno scelto che la rispettano (le più forti prima). */
function PreMatchCard({ rules, live }: { rules: PreRule[]; live: AlertRule[] }) {
  const s = useStore();
  const today = todayDay();
  const [day, setDay] = useState<"0" | "1">("0");
  const d = today + Number(day);
  const on = rules.filter((r) => r.on);
  const lists = useMemo(() => on.map((r) => ({ r, ...preListFor(r, d) })), [on.map((r) => r.id + preSig(r)).join("|"), d, s.matches]);
  const total = lists.reduce((t, x) => t + x.list.length, 0);
  return (
    <Card title="Prima del via" right={on.length ? <Seg<"0" | "1"> label="Giorno" value={day} onChange={setDay} options={[["0", "Oggi"], ["1", "Domani"]]} /> : <a class="btn" href={href(["impostazioni"], { tab: "strategie" })}>Crea una regola</a>}>
      {!on.length ? (
        <p class="muted">{rules.length ? "Tutte le regole sono spente. " : "Nessuna regola ancora. "}Scegli le tue soglie sui numeri della vigilia (es. gol nel 1° tempo almeno 75%) e qui trovi ogni giorno le partite che le rispettano. <a href={href(["impostazioni"], { tab: "strategie" })}>Vai alle Impostazioni</a>.</p>
      ) : (
        <>
          <p class="muted pre-day">{relativeDay(d, today)} · {dayLong(d)} · {total === 1 ? "1 partita" : `${total} partite`}</p>
          {lists.map(({ r, list, cut }) => {
            const linked = live.filter((x) => x.on && x.pre === r.id);
            const c = r.check && r.check.sig === preSig(r) ? r.check : null;
            return (
              <div class="pre-rule" key={r.id}>
                <h3>{r.name} <span class="muted">{list.length === 1 ? "1 partita" : `${list.length} partite`}</span></h3>
                {c && <CheckView c={c} short />}
                {list.length ? (
                  <ul class="al-hits">
                    {list.map(({ m, ev }) => (
                      <li key={m.id}>
                        <a href={href(["partita", m.id])}>
                          <b>{kickoffTime(m.ko)} · {teamName(m.h)}–{teamName(m.a)}{m.fh !== null ? ` ${m.fh}-${m.fa}` : ""}</b>
                          <span class="muted">{s.leagueByCode.get(m.lg)?.name ?? m.lg}{ev.parts.length ? ` · ${ev.parts.join(" · ")}` : ""}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : <p class="muted">Nessuna partita {day === "0" ? "oggi" : "domani"} rispetta questa regola.</p>}
                {cut > 0 && <p class="note">{cut === 1 ? "Un'altra partita rispetta la regola ma resta fuori" : `Altre ${cut} partite rispettano la regola ma restano fuori`}: hai scelto al massimo {r.cap} al giorno.</p>}
                {linked.length > 0 && <p class="note">In diretta ti avviso solo su queste partite con {linked.map((x) => `«${x.name}»`).join(", ")}.</p>}
              </div>
            );
          })}
        </>
      )}
      <p class="note">La lista dice che i numeri della vigilia rispettano le tue soglie: non dice che conviene entrare. Controlla sempre la quota e il piano di uscita prima di giocare.</p>
    </Card>
  );
}

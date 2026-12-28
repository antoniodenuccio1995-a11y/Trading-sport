// Avvisi (1.26; dalla 1.32 solo le partite segnalate e gli ultimi avvisi, le strategie stanno in Impostazioni).
import { useEffect, useMemo, useState } from "preact/hooks";
import { histCheck, liveProbsFor, matchStratsFor, pushState, recentAlerts, syncRules, useRules, type AlertRule, type PushState, type SentAlert } from "../../data/alerts";
import { liveClock, NO_LIVE, useLiveFile } from "../../data/live";
import { matchById, teamName } from "../../data/store";
import { PROB_LABEL, ruleMatches } from "../../../../supabase/functions/ta-alerts/rules";
import { Card, useStore } from "../components/common";
import { useSession } from "../components/session";
import { href } from "../router";

const SETTINGS = "#/impostazioni";

export function AlertsPage() {
  const s = useStore();
  const rules = useRules();
  const session = useSession();
  useEffect(() => { if (session) syncRules(); }, [session?.user.id]);
  const [push, setPush] = useState<PushState | null>(null);
  useEffect(() => { pushState().then(setPush).catch(() => setPush("unsupported")); }, []);

  const { file, err } = useLiveFile(true);
  const live = useMemo(() => Object.entries(file?.m ?? {}).filter(([, r]) => r.st === "in"), [file]);
  const hits = useMemo(() => {
    const out: { rule: AlertRule; id: number; probs: string[] }[] = [];
    for (const [id, row] of live) {
      const m = matchById(Number(id));
      if (!m) continue;
      const pre = { lg: m.lg, oh: m.oh ?? m.ch, oa: m.oa ?? m.ca };
      let probs: ReturnType<typeof liveProbsFor> | undefined, ms: ReturnType<typeof matchStratsFor> | undefined;
      for (const r of rules) {
        if (!r.on) continue;
        if (r.probs.length && probs === undefined) probs = liveProbsFor(m, row);
        const hc = r.hist ? histCheck(r.hist, (ms ??= matchStratsFor(m, s.matches))) : null;
        if (!ruleMatches(r, row, pre, probs ?? null, hc?.ok ?? null)) continue;
        out.push({ rule: r, id: m.id, probs: [...r.probs.map((f) => `${PROB_LABEL[f.k]} ${Math.round(probs![f.k]!)}%`), ...(hc ? [hc.text] : [])] });
      }
    }
    return out;
  }, [live, rules, s.matches]);
  const active = rules.filter((r) => r.on).length;

  return (
    <>
      <div class="page-head"><h1>Avvisi</h1><span class="sub">Le partite che rispettano le tue strategie, controllate ogni minuto</span></div>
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

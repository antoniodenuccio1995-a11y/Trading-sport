import { useEffect, useMemo, useState } from "preact/hooks";
import { APP_VERSION, SUPABASE_KEY, SUPABASE_URL } from "../../config";
import { lateText, leagueName, refreshStore } from "../../data/store";
import { played } from "../../data/types";
import { Card, useStore } from "../components/common";
import { href } from "../router";

const SOURCE: Record<string, string> = { fd: "football-data", om: "Open Matchday" };
const when = (iso: string) => new Date(iso).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" });

interface Run { at: string; league: string | null; season: string | null; source: string; kind: string; ok: boolean; rows_in: number | null; inserted: number | null; updated: number | null; removed: number | null; message: string | null }

export function DataStatus() {
  const s = useStore();
  const [runs, setRuns] = useState<Run[] | null>(null);
  useEffect(() => {
    fetch(`${SUPABASE_URL}/rest/v1/ta_sync_runs?select=*&order=at.desc&limit=40`, { headers: { apikey: SUPABASE_KEY } })
      .then((r) => (r.ok ? r.json() : [])).then(setRuns).catch(() => setRuns([]));
  }, []);
  const review = [...s.teams.values()].filter((t) => t.status !== "ok");
  const perLeague = useMemo(() => {
    const by = new Map(s.leagues.map((l) => [l.code, { l, set: new Set<string>(), played: 0, upcoming: 0, ht: 0 }]));
    for (const m of s.matches) {
      const x = by.get(m.lg);
      if (!x) continue;
      x.set.add(m.s);
      if (played(m)) { x.played++; if (m.hh !== null) x.ht++; } else x.upcoming++;
    }
    return [...by.values()].map(({ set, ...x }) => ({ ...x, seasons: set.size }));
  }, [s.matches, s.leagues]);
  return (
    <>
      <div class="page-head"><h1>Stato dei dati</h1><span class="spacer" /><button class="btn" type="button" disabled={s.syncing} onClick={() => refreshStore()}>{s.syncing ? "Controllo…" : "Controlla aggiornamenti"}</button></div>
      <div class="tiles">
        <div class="tile"><b>{s.matches.length.toLocaleString("it-IT")}</b><span>partite in archivio</span></div>
        <div class="tile"><b>{s.dataAt ? when(s.dataAt) : "—"}</b><span>ultima risposta delle fonti</span></div>
        <div class="tile"><b>{s.leagues.length}</b><span>campionati e coppe</span></div>
        <div class="tile"><b>{s.source === "cache" ? "dispositivo" : s.source === "network" ? "rete" : "—"}</b><span>da dove arrivano i dati che vedi</span></div>
      </div>
      {s.late.length > 0 && <Card title={lateText(s.late).replace(/^./, (c) => c.toUpperCase())}>
        <ul>{s.late.map((x) => <li key={x.lg + x.src}><a href={href(["lega", x.lg])}>{leagueName(x.lg)}</a> <span class="muted">· {SOURCE[x.src] ?? x.src} · {x.at ? `ultima risposta ${when(x.at)}` : "nessuna risposta nell’ultimo mese"}</span></li>)}</ul>
        <p class="note">Qui la fonte non ha risposto all'ultimo controllo: possono mancare risultati o quote recenti. Di solito si sistema da solo al controllo dopo. I campionati fuori da questo elenco sono aggiornati.</p>
      </Card>}
      <Card title="Copertura per campionato" flush tour="coverage">
        <div class="tw"><table class="t">
          <thead><tr><th class="l">Campionato</th><th>Stagioni</th><th>Giocate</th><th>Con 1° tempo</th><th>In programma</th></tr></thead>
          <tbody>{perLeague.map(({ l, seasons, played: p, upcoming, ht }) => <tr key={l.code}><td class="l"><a href={href(["lega", l.code])}>{l.name}</a></td><td>{seasons}</td><td>{p}</td><td>{p ? `${Math.round((ht / p) * 100)}%` : "—"}</td><td>{upcoming}</td></tr>)}</tbody>
        </table></div>
      </Card>
      <Card title={`Squadre da verificare (${review.length})`}>
        {review.length ? <ul>{review.map((t) => <li key={t.id}><a href={href(["squadra", t.id])}>{t.name}</a> <span class="muted">· {t.country} · {t.status === "nuova" ? "nome nuovo, non presente nello storico" : "possibile doppione o nome ambiguo"}</span></li>)}</ul>
          : <p class="muted">Nessuna: tutti i nomi delle fonti sono collegati a una squadra verificata.</p>}
        <p class="note">Una squadra "nuova" è normale per le neopromosse. Se è un doppione di una squadra già presente, segnalalo: va unita a mano.</p>
      </Card>
      <Card title="Ultime sincronizzazioni" flush tour="runs">
        {runs === null ? <p class="empty">Caricamento…</p> : !runs.length ? <p class="empty">Nessuna sincronizzazione da mostrare.</p> : <div class="tw"><table class="t">
          <thead><tr><th class="l">Quando</th><th class="l">Campionato</th><th class="l">Stagione</th><th class="l">Fonte</th><th>Righe</th><th>Nuove</th><th>Aggiornate</th><th>Rimosse</th><th class="l">Esito</th></tr></thead>
          <tbody>{runs.map((r, i) => <tr key={i}><td class="l">{when(r.at)}</td><td class="l">{r.league ? leagueName(r.league) : "—"}</td><td class="l">{r.season ?? "—"}</td>
            <td class="l">{SOURCE[r.source] ?? r.source} · {r.kind === "results" ? "risultati" : r.kind === "fixtures" ? "calendario" : r.kind}</td>
            <td>{r.rows_in ?? "—"}</td><td>{r.inserted ?? "—"}</td><td>{r.updated ?? "—"}</td><td>{r.removed ?? "—"}</td><td class={`l ${r.ok ? "pos" : "neg"}`}>{r.ok ? "ok" : r.message}</td></tr>)}</tbody>
        </table></div>}
      </Card>
      <p class="note">Fonti: football-data.co.uk (storico, risultati e quote) e Open Matchday (stagione in corso, calendario, statistiche), ESPN (minuti dei gol), TheSportsDB (stemmi). Aggiornamento automatico tre volte al giorno: 1:30–1:55, 7:30–7:55 e 18:30–18:55 (ora italiana d’inverno; d’estate un’ora dopo). Con l’app aperta i dati nuovi arrivano da soli entro mezz’ora, o subito con “Aggiorna”. Versione app {APP_VERSION}.</p>
    </>
  );
}

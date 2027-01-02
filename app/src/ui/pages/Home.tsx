import { useEffect, useMemo, useRef } from "preact/hooks";
import { dayLong, dayToIso, isoToDay, relativeDay, todayDay } from "../../data/dates";
import { LiveGroup, MatchGroups } from "../components/MatchList";
import { awaitsResult, inLiveWindow, useLiveFile } from "../../data/live";
import { played } from "../../data/types";
import { Card, useStore, usePref } from "../components/common";
import { InstallBanner } from "../components/Install";
import { go, href, type Route } from "../router";
import { LeagueMap } from "../sections/LeagueMap";
import { WatchList, useFollow } from "../sections/Highlights";
import { OpenNow } from "../sections/LiveTrades";
import { useHiddenFlag, useLayout } from "../../data/layout";

export function Home({ route }: { route: Route }) {
  const s = useStore();
  const today = todayDay();
  const day = isoToDay(route.q.get("d") ?? "") ?? today;
  const [onlyFav, setOnlyFav] = usePref<boolean>("onlyFav", false);
  const [fav] = usePref<string[]>("favLeagues", []);
  const order = s.leagues.map((l) => l.code);
  const all = (s.byDay.get(day) ?? []).filter((m) => s.leagueByCode.has(m.lg));
  const list = onlyFav && fav.length ? all.filter((m) => fav.includes(m.lg)) : all;
  // partite in corso: in cima e anche nel loro campionato (1.49: con tutte le partite in corso il campionato spariva dalla lista)
  const lf = useLiveFile(day === today && list.some((m) => awaitsResult(m))).file;
  const liveNow = lf ? list.filter((m) => !played(m) && inLiveWindow(m.ko) && lf.m[String(m.id)]?.st === "in") : [];
  const liveKey = liveNow.map((m) => m.id).join(), listKey = `${day}|${onlyFav ? fav.join() : ""}`;
  const rest = useMemo(() => (liveNow.length ? list.filter((m) => !liveNow.includes(m)) : list), [s.matches, listKey, liveKey]);
  const follow = useFollow(rest, day);
  // i giorni senza partite non servono, tranne oggi e quello scelto
  const days = [-1, 0, 1, 2, 3, 4, 5, 6].map((x) => today + x).filter((d) => d === today || d === day || (s.byDay.get(d)?.length ?? 0) > 0);
  const nextDay = (dir: 1 | -1) => {
    // salta ai giorni con partite
    for (let d = day + dir, i = 0; i < 60; i++, d += dir) if (s.byDay.get(d)?.length) return d;
    return day + dir;
  };

  // sul telefono i giorni scorrono su una riga: quello scelto resta in vista
  const daysBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = daysBox.current, on = box?.querySelector<HTMLElement>("a.on");
    if (box && on && box.scrollWidth > box.clientWidth) box.scrollLeft = on.offsetLeft - box.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
  }, [day]);

  return (
    <>
      <div class="page-head">
        <h1>Partite</h1>
        <span class="sub">{dayLong(day)}</span>
      </div>
      <InstallBanner />
      <div class="datebar" role="navigation" aria-label="Scegli il giorno">
        <a class="prev" href={href([], { d: dayToIso(nextDay(-1)) })} aria-label="Giorno precedente con partite">‹</a>
        <div class="days" ref={daysBox}>{days.map((d) => <a key={d} class={d === day ? "on" : ""} href={href([], { d: d === today ? undefined : dayToIso(d) })}>{relativeDay(d, today)} <span class="muted" style={d === day ? "color:inherit;opacity:.8" : ""}>{s.byDay.get(d)?.length ?? 0}</span></a>)}</div>
        <a class="next" href={href([], { d: dayToIso(nextDay(1)) })} aria-label="Giorno successivo con partite">›</a>
        <input class="input" type="date" value={dayToIso(day)} aria-label="Data"
          onChange={(e) => { const v = (e.target as HTMLInputElement).value; if (v) go([], { d: v }); }} />
        <span class="spacer" />
        {fav.length > 0 && <label class="row" style="gap:6px"><input type="checkbox" checked={onlyFav} onChange={(e) => setOnlyFav((e.target as HTMLInputElement).checked)} /> Solo campionati preferiti</label>}
      </div>
      <OpenNow file={lf} />
      <LiveGroup matches={liveNow} order={order} />
      <WatchList list={follow.list} rules={follow.rules} />
      {list.length
        ? <MatchGroups matches={list} order={order} green={follow.green} />
        : <Card><p class="empty">Nessuna partita per questo giorno{onlyFav && all.length ? " nei campionati preferiti" : ""}.</p></Card>}
      <p class="note">1T = almeno un gol nel primo tempo. Percentuali dalle quote di prima del via; senza colore se mancano.<span class="d-only-i"> 1 X 2: stima dalle statistiche e, sotto, quota media.</span> <a href="#/impostazioni?tab=vedere">Scegli le colonne</a></p>
      <GlobeRow day={day} />
    </>
  );
}

/** Il globo dei campionati: nella vista semplice è una riga che lo apre sul posto; una volta aperto resta aperto. */
function GlobeRow({ day }: { day: number }) {
  const { full } = useLayout(), off = useHiddenFlag("home.mappa");
  const [open, setOpen] = usePref<boolean>("home.globe", false);
  if (off) return null;
  if (full || open) return <LeagueMap day={day} />;
  return (
    <button type="button" class="globe-row" onClick={() => setOpen(true)}>
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="9" /><ellipse cx="12" cy="12" rx="4" ry="9" /><path d="M3 12h18M4.5 7.5h15M4.5 16.5h15" /></svg>
      <span>Campionati nel mondo</span><span class="sy-go" aria-hidden="true">›</span>
    </button>
  );
}

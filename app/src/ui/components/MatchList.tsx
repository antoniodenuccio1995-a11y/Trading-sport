import { kickoffTime } from "../../data/dates";
import { leagueName, teamName } from "../../data/store";
import { played, type Match } from "../../data/types";
import { localQuotes } from "../../data/personal";
import { matchForecast } from "../../stats/derived";
import { HI, estimates, level, levelClass } from "../../stats/highlights";
import { preGoals } from "../../stats/implied";
import { href } from "../router";
import { fmtPct, usePref } from "./common";
import { Flag, TeamBadge } from "./badge";
import { getStore } from "../../data/store";
import { listColumns, useLayout, useListColumns, type ListCols } from "../../data/layout";
import { awaitsResult, finalScore, inLiveWindow, liveClock, useLiveFile } from "../../data/live";

const COL = { ht05: "ht", o25: "o25", gg: "gg" } as const;
const ALL: ListCols = listColumns([]);

export function MatchRow({ m, cols = ALL }: { m: Match; cols?: ListCols }) {
  const done = played(m);
  const fc = done ? null : matchForecast(m);
  // stessi numeri della pagina partita: stima dalle quote prese prima del via, dalle statistiche se mancano
  const g = preGoals(m, fc ?? matchForecast(m), localQuotes(m.id)), e = g && estimates(g);
  const link = href(["partita", m.id]);
  const lf = useLiveFile(awaitsResult(m)).file, lr = inLiveWindow(m.ko) ? lf?.m[String(m.id)] : undefined;
  const on = !done && lr && lr.st !== "pre" ? lr : null;
  // fuori dalla diretta resta il risultato finale, finché non arriva quello ufficiale (1.49)
  const fin = done || on ? null : finalScore(lf, m.id);
  return (
    <a class="mrow" href={link} aria-label={`${teamName(m.h)} contro ${teamName(m.a)}`}>
      {on ? <span class={`num ko lv-ko ${on.st}`}>{on.st === "in" ? (on.ht ? "Int." : on.clock) : "Fine"}</span> : fin ? <span class="num ko lv-ko post">Fine</span> : <span class="num muted ko">{kickoffTime(m.ko)}</span>}
      <span class="home"><span>{teamName(m.h)}</span><TeamBadge id={m.h} size={20} /></span>
      {done
        ? <span class="mid"><div class="score ft">{m.fh}–{m.fa}</div>{m.hh !== null && <div class="ht">1T {m.hh}–{m.ha}</div>}</span>
        : on ? <span class={`mid score lv-sc-row ${on.st}`} title={`In diretta: ${liveClock(on)}`}>{on.h}–{on.a}</span>
        : fin ? <span class="mid score lv-sc-row post" title="Finita: il risultato ufficiale arriva più tardi">{fin[0]}–{fin[1]}</span>
        : <span class="mid score vs-chip">vs</span>}
      <span class="away"><TeamBadge id={m.a} size={20} /><span>{teamName(m.a)}</span></span>
      {cols.x12 && (["home", "draw", "away"] as const).map((k) => {
        const best = fc && fc[k] === Math.max(fc.home, fc.draw, fc.away);
        const odd = k === "home" ? m.oh : k === "draw" ? m.od : m.oa;
        const what = k === "home" ? "vittoria casa" : k === "draw" ? "pareggio" : "vittoria ospite";
        return (
          <span key={k} class={`q opt x12${best ? " best" : ""}`} title={`${what}: probabilità stimata${odd ? `, quota media bookmaker ${odd.toFixed(2).replace(".", ",")}` : ""}`}>
            <b>{fc ? fmtPct(fc[k] * 100) : "—"}</b>{odd ? <small>{odd.toFixed(2).replace(".", ",")}</small> : null}
          </span>
        );
      })}
      {(["ht05", "o25", "gg"] as const).map((k) => {
        const c = COL[k];
        if (!cols[c]) return null;
        const l = g && e ? level(k, e[k], g.src) : null;
        return <span key={k} class={`q ${c === "ht" ? "g1t" : c} ${levelClass(l)}`} title={`${HI[k].label}: stima ${g?.src === "quote" ? "dalle quote prima del via" : "dalle statistiche, più imprecisa"}. Di solito ${HI[k].avg}%`}>{fmtPct(e ? e[k] * 100 : null)}</span>;
      })}
    </a>
  );
}

export function MatchHead({ cols = ALL }: { cols?: ListCols }) {
  return (
    <div class="mrow mhead" aria-hidden="true">
      <span>Ora</span><span class="home">Casa</span><span /><span>Ospite</span>
      {cols.x12 && <><span class="q opt" title="Probabilità stimata; sotto, quota media dei bookmaker">1</span><span class="q opt" title="Probabilità stimata; sotto, quota media dei bookmaker">X</span><span class="q opt" title="Probabilità stimata; sotto, quota media dei bookmaker">2</span></>}
      {cols.ht && <span class="q" title="Almeno un gol nel 1° tempo: stima">Gol 1T</span>}{cols.o25 && <span class="q" title="Over 2,5: stima">O2,5</span>}{cols.gg && <span class="q" title="Entrambe segnano: stima">GG</span>}
    </div>
  );
}

/** Le partite divise per campionato, nell'ordine dei campionati. */
function byLeague(matches: Match[], order: string[]): [string, Match[]][] {
  const groups = new Map<string, Match[]>();
  for (const m of matches) (groups.get(m.lg) ?? groups.set(m.lg, []).get(m.lg)!).push(m);
  return [...groups].sort(([a], [b]) => order.indexOf(a) - order.indexOf(b));
}

/** Partite in corso, tutte insieme in cima alla pagina Partite, con il nome di ogni campionato (1.50). */
export function LiveGroup({ matches, order }: { matches: Match[]; order: string[] }) {
  const cols = useListColumns();
  if (!matches.length) return null;
  return (
    <section class={`card flush mgroup lv-group${cols.desk ? " mcols" : ""}`} style={cols.desk ? `--mt:${cols.desk};--mtp:${cols.phone}` : undefined} aria-label="Partite in corso">
      <div class="card-h"><span class="lv-dot" aria-hidden="true" />In diretta ora<span class="spacer" /><span class="muted" style="font-weight:400;font-size:12px">{matches.length} {matches.length === 1 ? "partita" : "partite"}</span></div>
      <MatchHead cols={cols} />
      {byLeague(matches, order).map(([lg, list]) => (
        <div key={lg} role="group" aria-label={leagueName(lg)}>
          <div class="lv-lg"><Flag country={getStore().leagueByCode.get(lg)?.country ?? ""} size={14} />{leagueName(lg)}</div>
          {list.map((m) => <MatchRow key={m.id} m={m} cols={cols} />)}
        </div>
      ))}
    </section>
  );
}

/** Partite per campionato, da aprire e chiudere (1.40). green: le partite con una percentuale tra le più alte. */
export function MatchGroups({ matches, order, green }: { matches: Match[]; order: string[]; green: Set<number> }) {
  const groups = new Map(byLeague(matches, order)), keys = [...groups.keys()];
  const cols = useListColumns(), { full } = useLayout();
  const [fav] = usePref<string[]>("favLeagues", []);
  // aperti in partenza: i preferiti; senza preferiti il primo. Pochi campionati o "tutti i numeri": tutti. Poi vale la scelta di chi usa l'app
  const [saved, setSaved] = usePref<Record<string, boolean>>("home.open", {});
  const hasFav = keys.some((k) => fav.includes(k));
  const isOpen = (lg: string) => saved[lg] ?? (full || keys.length <= 2 || (hasFav ? fav.includes(lg) : lg === keys[0]));
  const every = keys.every(isOpen);
  return (
    <>
      {keys.length > 2 && <div class="mg-all"><button type="button" class="link-btn" onClick={() => setSaved({ ...saved, ...Object.fromEntries(keys.map((k) => [k, !every])) })}>{every ? "Chiudi tutti" : "Apri tutti"}</button></div>}
      {keys.map((lg) => {
        const list = groups.get(lg)!, on = isOpen(lg), n = list.filter((m) => green.has(m.id)).length;
        return (
          <section key={lg} class={`card flush mgroup${on ? "" : " shut"}${cols.desk ? " mcols" : ""}`} style={cols.desk ? `--mt:${cols.desk};--mtp:${cols.phone}` : undefined}>
            <button type="button" class="card-h mg-h" aria-expanded={on} data-lg={lg} onClick={() => setSaved({ ...saved, [lg]: !on })}>
              <Flag country={getStore().leagueByCode.get(lg)?.country ?? ""} size={14} /><span class="mg-l">{leagueName(lg)}</span><span class="spacer" />
              {n > 0 && !on && <span class="mg-w h5">{n} da seguire</span>}
              <span class="mg-n">{list.length} {list.length === 1 ? "partita" : "partite"}</span><span class="mg-c" aria-hidden="true">{on ? "▾" : "▸"}</span>
            </button>
            {on && <>
              <MatchHead cols={cols} />
              {list.map((m) => <MatchRow key={m.id} m={m} cols={cols} />)}
              <a class="mg-more" href={href(["lega", lg])}>Classifica e gol di {leagueName(lg)} ›</a>
            </>}
          </section>
        );
      })}
    </>
  );
}

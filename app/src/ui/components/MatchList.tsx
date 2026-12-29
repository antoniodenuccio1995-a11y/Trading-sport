import { kickoffTime } from "../../data/dates";
import { leagueName, teamName } from "../../data/store";
import { played, type Match } from "../../data/types";
import { localQuotes } from "../../data/personal";
import { matchForecast } from "../../stats/derived";
import { HI, estimates, level, levelClass } from "../../stats/highlights";
import { preGoals } from "../../stats/implied";
import { href } from "../router";
import { fmtPct } from "./common";
import { Flag, TeamBadge } from "./badge";
import { getStore } from "../../data/store";
import { listColumns, useListColumns, type ListCols } from "../../data/layout";
import { inLiveWindow, liveClock, useLiveFile } from "../../data/live";

const COL = { ht05: "ht", o25: "o25", gg: "gg" } as const;
const ALL: ListCols = listColumns([]);

export function MatchRow({ m, cols = ALL }: { m: Match; cols?: ListCols }) {
  const done = played(m);
  const fc = done ? null : matchForecast(m);
  // stessi numeri della pagina partita: stima dalle quote prese prima del via, dalle statistiche se mancano
  const g = preGoals(m, fc ?? matchForecast(m), localQuotes(m.id)), e = g && estimates(g);
  const link = href(["partita", m.id]);
  const lr = useLiveFile(!done && inLiveWindow(m.ko)).file?.m[String(m.id)];
  const on = lr && lr.st !== "pre" ? lr : null;
  return (
    <a class="mrow" href={link} aria-label={`${teamName(m.h)} contro ${teamName(m.a)}`}>
      {on ? <span class={`num ko lv-ko ${on.st}`}>{on.st === "in" ? (on.ht ? "Int." : on.clock) : "Fine"}</span> : <span class="num muted ko">{kickoffTime(m.ko)}</span>}
      <span class="home"><span>{teamName(m.h)}</span><TeamBadge id={m.h} size={20} /></span>
      {done
        ? <span class="mid"><div class="score ft">{m.fh}–{m.fa}</div>{m.hh !== null && <div class="ht">1T {m.hh}–{m.ha}</div>}</span>
        : on ? <span class={`mid score lv-sc-row ${on.st}`} title={`In diretta: ${liveClock(on)}`}>{on.h}–{on.a}</span>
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

/** Partite raggruppate per campionato. */
/** Partite in corso, tutte insieme in cima alla pagina Partite. */
export function LiveGroup({ matches }: { matches: Match[] }) {
  const cols = useListColumns();
  if (!matches.length) return null;
  return (
    <section class={`card flush mgroup lv-group${cols.desk ? " mcols" : ""}`} style={cols.desk ? `--mt:${cols.desk};--mtp:${cols.phone}` : undefined} aria-label="Partite in corso">
      <div class="card-h"><span class="lv-dot" aria-hidden="true" />In diretta ora<span class="spacer" /><span class="muted" style="font-weight:400;font-size:12px">{matches.length} {matches.length === 1 ? "partita" : "partite"}</span></div>
      <MatchHead cols={cols} />
      {matches.map((m) => <MatchRow key={m.id} m={m} cols={cols} />)}
    </section>
  );
}

export function MatchGroups({ matches, order }: { matches: Match[]; order: string[] }) {
  const groups = new Map<string, Match[]>();
  for (const m of matches) (groups.get(m.lg) ?? groups.set(m.lg, []).get(m.lg)!).push(m);
  const keys = [...groups.keys()].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const cols = useListColumns();
  return (
    <>
      {keys.map((lg) => (
        <section key={lg} class={`card flush mgroup${cols.desk ? " mcols" : ""}`} style={cols.desk ? `--mt:${cols.desk};--mtp:${cols.phone}` : undefined}>
          <div class="card-h"><Flag country={getStore().leagueByCode.get(lg)?.country ?? ""} size={14} /><a href={href(["lega", lg])}>{leagueName(lg)}</a><span class="spacer" /><span class="muted" style="font-weight:400;font-size:12px">{groups.get(lg)!.length} {groups.get(lg)!.length === 1 ? "partita" : "partite"}</span></div>
          <MatchHead cols={cols} />
          {groups.get(lg)!.map((m) => <MatchRow key={m.id} m={m} cols={cols} />)}
        </section>
      ))}
    </>
  );
}

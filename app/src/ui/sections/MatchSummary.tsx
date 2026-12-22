// Sintesi della partita: i numeri essenziali in uno schermo, con il rimando alla scheda che li spiega.
import type { ComponentChildren } from "preact";
import { useMemo } from "preact/hooks";
import { getStore, teamName } from "../../data/store";
import { played, type Match } from "../../data/types";
import { h2h } from "../../stats/team";
import { h2hSummary } from "../../stats/h2h";
import { implied, type Forecast } from "../../stats/poisson";
import { liveProbabilities } from "../../stats/live";
import { teamMatches } from "../../stats/team";
import { Card, Form, fmtNum, fmtOdd, fmtPct } from "../components/common";
import { href } from "../router";

const P = (x: number) => fmtPct(x * 100);

export function MatchSummary({ m, fc }: { m: Match; fc: Forecast | null }) {
  const s = getStore(), H = teamName(m.h), A = teamName(m.a);
  const meet = useMemo(() => h2h(s.matches, m.h, m.a, m.d), [s.matches, m]);
  const x = meet.length ? h2hSummary(meet, m.h) : null;
  const imp = implied(m.oh, m.od, m.oa);
  const ht = useMemo(() => (fc ? liveProbabilities(fc.lh, fc.la, { min: 45, h: 0, a: 0 }) : null), [fc]);
  const last = (id: number) => teamMatches(s.byTeam.get(id) ?? [], id, "all", { before: m.d, last: 5 }).map((g): "V" | "N" | "P" => {
    const f = g.h === id ? g.fh! : g.fa!, a = g.h === id ? g.fa! : g.fh!;
    return f > a ? "V" : f === a ? "N" : "P";
  });
  const row = (tab: string, label: string, body: ComponentChildren) => (
    <a class="sy-row" href={href(["partita", m.id], { tab })}><span class="sy-l">{label}</span><span class="sy-b">{body}</span><span class="sy-go" aria-hidden="true">›</span></a>
  );
  const tile = (k: string, v: ComponentChildren, sub: ComponentChildren) => <div class="kpi" key={k}><b>{v}</b><span>{k}</span><span>{sub}</span></div>;
  return (
    <Card title={played(m) ? "In breve · numeri della vigilia" : "In breve"} tour="summary" cid="partita.sintesi">
      {fc ? (
        <div class="kpis sy-k">
          {tile("Over 2,5", P(fc.o25), `quota equa ${fmtOdd(1 / fc.o25)}`)}
          {tile("Goal (GG)", P(fc.btts), `quota equa ${fmtOdd(1 / fc.btts)}`)}
          {tile("Gol nel 1° tempo", P(fc.ht05), `quota equa ${fmtOdd(1 / fc.ht05)}`)}
          {tile("Risultato più probabile", fc.top[0].score.replace("-", "–"), `esce ${Math.round(fc.top[0].p * 100)} volte su 100`)}
        </div>
      ) : <p class="muted">Pochi dati per una stima.</p>}
      <div class="sy">
        {fc && row("mercati", "1 X 2", <>Stima {P(fc.home)} · {P(fc.draw)} · {P(fc.away)}{imp && <><br /><span class="muted">Mercato {P(imp.home)} · {P(imp.draw)} · {P(imp.away)}</span></>}</>)}
        {ht && fc && row("minuti", "Se è 0-0 all'intervallo", <>Almeno un gol {P(ht.more)} · pareggio {P(ht.draw)}<br /><span class="muted">Gol attesi in tutta la partita {fmtNum(fc.lh, 1)}–{fmtNum(fc.la, 1)}</span></>)}
        {fc && row("minuti", "Stadio 3D", "Esito, prossimo gol e risultati sul campo, minuto per minuto")}
        {row("forma", "Ultime 5", <span class="sy-form"><span>{H}</span><Form list={last(m.h)} /><span>{A}</span><Form list={last(m.a)} /></span>)}
        {x && row("forma", "Scontri diretti", <>{x.w} {x.w === 1 ? "vittoria" : "vittorie"} {H}, {x.d} {x.d === 1 ? "pareggio" : "pareggi"}, {x.l} {A}</>)}
      </div>
    </Card>
  );
}

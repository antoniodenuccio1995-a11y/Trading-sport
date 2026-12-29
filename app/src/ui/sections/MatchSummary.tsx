// Sintesi della partita: i numeri essenziali in uno schermo, con il rimando alla scheda che li spiega.
import type { ComponentChildren } from "preact";
import { useMemo } from "preact/hooks";
import { getStore, teamName } from "../../data/store";
import { played, type Match } from "../../data/types";
import { h2h } from "../../stats/team";
import { h2hSummary } from "../../stats/h2h";
import { implied, type Forecast } from "../../stats/poisson";
import { liveProbabilities } from "../../stats/live";
import { HI, estimates, level, levelClass, type HiKey } from "../../stats/highlights";
import { goalsNote, type PreGoals } from "../../stats/implied";
import { teamMatches } from "../../stats/team";
import { Card, Form, fmtNum, fmtOdd, fmtPct } from "../components/common";
import { href } from "../router";
import { isHidden } from "../../data/layout";
import { chance00 } from "../../stats/factors";
import { Count, useProCon } from "./ProCons";

const P = (x: number) => fmtPct(x * 100);

export function MatchSummary({ m, fc, g }: { m: Match; fc: Forecast | null; g: PreGoals | null }) {
  const s = getStore(), H = teamName(m.h), A = teamName(m.a);
  const meet = useMemo(() => h2h(s.matches, m.h, m.a, m.d), [s.matches, m]);
  const x = meet.length ? h2hSummary(meet, m.h) : null;
  const imp = implied(m.oh, m.od, m.oa);
  const ht = useMemo(() => (g ? liveProbabilities(g.lh, g.la, { min: 45, h: 0, a: 0 }) : null), [g]);
  const last = (id: number) => teamMatches(s.byTeam.get(id) ?? [], id, "all", { before: m.d, last: 5 }).map((g): "V" | "N" | "P" => {
    const f = g.h === id ? g.fh! : g.fa!, a = g.h === id ? g.fa! : g.fh!;
    return f > a ? "V" : f === a ? "N" : "P";
  });
  const row = (tab: string, label: string, body: ComponentChildren) => (
    <a class="sy-row" href={href(["partita", m.id], { tab })}><span class="sy-l">{label}</span><span class="sy-b">{body}</span><span class="sy-go" aria-hidden="true">›</span></a>
  );
  const pc = useProCon(m), at = pc.play.minute ?? 0;
  // stessi numeri e colori della lista Partite
  const e = useMemo(() => (g ? estimates(g) : null), [g]);
  const tile = (k: HiKey) => {
    const l = level(k, e![k], g!.src);
    return <div class={`kpi ${levelClass(l)}`} key={k}><b>{P(e![k])}</b><span>{HI[k].label}</span><span>{l === "hi" ? "tra le più alte" : l === "lo" ? "tra le più basse" : `di solito ${HI[k].avg}%`} · equa {fmtOdd(1 / e![k])}</span></div>;
  };
  return (
    <Card title={played(m) ? "In breve · numeri della vigilia" : "In breve"} tour="summary" cid="partita.sintesi">
      {g && e ? <>
        <div class="kpis sy-k">
          {tile("ht05")}{tile("o25")}{tile("gg")}
          <div class="kpi"><b>{e.top[0].score.replace("-", "–")}</b><span>Risultato più probabile</span><span>esce {Math.round(e.top[0].p * 100)} volte su 100</span></div>
        </div>
        <p class="note sy-n">{goalsNote(g)}{g.src === "quote" ? " Verde e rosso: solo una partita su sette ci arriva. Alta non vuol dire conveniente: conta la quota." : ""}</p>
      </> : <p class="muted">Pochi dati per una stima.</p>}
      <div class="sy">
        {!isHidden("partita.procontro") && row("simili", pc.play.name, pc.out ? "Questa partita non rientra" : <><Count r={pc.r} />{g && <><br /><span class="muted">Riesce {P(chance00(pc.play.id, g, at))}{at ? ` se è 0-0 al ${at}'` : ""}, di solito {Math.round(pc.play.avg00 ?? pc.r.avg)}%</span></>}</>)}
        {fc && row("mercati", "1 X 2", <>Statistiche {P(fc.home)} · {P(fc.draw)} · {P(fc.away)}{imp && <><br /><span class="muted">Quote {P(imp.home)} · {P(imp.draw)} · {P(imp.away)}</span></>}</>)}
        {ht && g && row("minuti", "Se è 0-0 all'intervallo", <>Almeno un gol {P(ht.more)} · pareggio {P(ht.draw)}<br /><span class="muted">Gol attesi in tutta la partita {fmtNum(g.lh, 1)}–{fmtNum(g.la, 1)}</span></>)}
        {g && row("minuti", "Stadio 3D", "Esito, prossimo gol e risultati sul campo, minuto per minuto")}
        {row("forma", "Ultime 5", <span class="sy-form"><span>{H}</span><Form list={last(m.h)} /><span>{A}</span><Form list={last(m.a)} /></span>)}
        {x && row("forma", "Scontri diretti", <>{x.w} {x.w === 1 ? "vittoria" : "vittorie"} {H}, {x.d} {x.d === 1 ? "pareggio" : "pareggi"}, {x.l} {A}</>)}
      </div>
    </Card>
  );
}

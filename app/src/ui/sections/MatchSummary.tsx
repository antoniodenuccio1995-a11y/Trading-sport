// Sintesi della partita. Vista semplice (1.40): tre percentuali, la quota in pari di quella scelta, la quota che vedi e una
// risposta a parole. Con "tutti i numeri" tornano anche le altre righe.
import type { ComponentChildren } from "preact";
import { useMemo } from "preact/hooks";
import { getStore, teamName } from "../../data/store";
import { played, type Match } from "../../data/types";
import { h2h } from "../../stats/team";
import { h2hSummary } from "../../stats/h2h";
import type { Forecast } from "../../stats/poisson";
import { liveProbabilities } from "../../stats/live";
import { HI, estimates, level, levelClass, type HiKey } from "../../stats/highlights";
import { canJudge, goalsNote, type PreGoals } from "../../stats/implied";
import { teamMatches } from "../../stats/team";
import { breakEven } from "../../stats/strategies";
import { similar } from "../../stats/similar";
import { quoteSays } from "../../stats/verdict";
import { storeLocalQuotes, type MatchQuotes } from "../../data/personal";
import { Card, DecimalInput, Form, fmtNum, fmtOdd, fmtPct, useComm, usePref } from "../components/common";
import { readQuotes } from "../components/useCurrentOdds";
import { href } from "../router";
import { isHidden, useLayout } from "../../data/layout";
import { chance00 } from "../../stats/factors";
import { Count, useProCon } from "./ProCons";

const P = (x: number) => fmtPct(x * 100);
/** I tre mercati della lista Partite; key: il nome del mercato nella scheda Mercati. */
type Pick = "ht05" | "o25" | "gg";
const PICKS: { k: Pick; key: "o05h1" | "o25" | "gg"; label: string }[] = [
  { k: "ht05", key: "o05h1", label: "Gol 1° tempo" }, { k: "o25", key: "o25", label: "Over 2,5" }, { k: "gg", key: "gg", label: "Goal" },
];

export function MatchSummary({ m, fc, g, q, live }: { m: Match; fc: Forecast | null; g: PreGoals | null; q: MatchQuotes; live: boolean }) {
  const { full } = useLayout();
  const s = getStore(), H = teamName(m.h), A = teamName(m.a), done = played(m);
  const meet = useMemo(() => (full ? h2h(s.matches, m.h, m.a, m.d) : []), [s.matches, m, full]);
  const x = meet.length ? h2hSummary(meet, m.h) : null;
  const ht = useMemo(() => (full && g ? liveProbabilities(g.lh, g.la, { min: 45, h: 0, a: 0 }) : null), [g, full]);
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
  const [pickK, setPick] = usePref<Pick>("match.mk", "o25");
  const pick = PICKS.find((p) => p.k === pickK) ?? PICKS[1];
  const ask = !done && !live; // la quota si confronta solo prima del via
  const tile = (p: (typeof PICKS)[number]) => {
    const l = level(p.k as HiKey, e![p.k], g!.src), cls = `kpi ${levelClass(l)}`;
    const body = <><b>{P(e![p.k])}</b><span>{p.label}</span></>, title = `Di solito ${HI[p.k].avg}%`;
    return ask
      ? <button type="button" key={p.k} class={`${cls} kpi-btn${p.k === pick.k ? " on" : ""}`} aria-pressed={p.k === pick.k} title={title} onClick={() => setPick(p.k)}>{body}</button>
      : <div key={p.k} class={cls} title={title}>{body}</div>;
  };
  return (
    <Card title={done ? "In breve · numeri della vigilia" : live ? "In breve · numeri di prima del via" : "In breve"} tour="summary" cid="partita.sintesi">
      {g && e ? <>
        <div class="kpis sy-k3" role={ask ? "group" : undefined} aria-label={ask ? "Scegli il mercato" : undefined}>{PICKS.map(tile)}</div>
        {ask && <PriceCheck key={`${m.id}${pick.k}`} m={m} g={g} p={e[pick.k]} pick={pick} q={q} />}
        {(full || g.src !== "quote" || g.mine) && <p class="note sy-n">{goalsNote(g)}</p>}
      </> : <p class="muted">Pochi dati per una stima.</p>}
      <div class="sy">
        {!isHidden("partita.procontro") && row("simili", pc.play.name, pc.out ? "Questa partita non rientra" : <><Count r={pc.r} />{g && <><br /><span class="muted">Riesce {P(chance00(pc.play.id, g, at))}{at ? ` se è 0-0 al ${at}'` : ""}, di solito {Math.round(pc.play.avg00 ?? pc.r.avg)}%</span></>}</>)}
        {g && e && row("mercati", "1 X 2", <span class="sy-1x2"><Bar1X2 h={e.home} d={e.draw} a={e.away} />{full && fc && <span class="muted">Dalle statistiche {P(fc.home)} · {P(fc.draw)} · {P(fc.away)}</span>}</span>)}
        {full && <>
          {e && row("mercati", "Risultato più probabile", <>{e.top[0].score.replace("-", "–")} <span class="muted">esce {Math.round(e.top[0].p * 100)} volte su 100</span></>)}
          {ht && g && row("minuti", "Se è 0-0 all'intervallo", <>Almeno un gol {P(ht.more)} · pareggio {P(ht.draw)}<br /><span class="muted">Gol attesi in tutta la partita {fmtNum(g.lh, 1)}–{fmtNum(g.la, 1)}</span></>)}
          {row("forma", "Ultime 5", <span class="sy-form"><span>{H}</span><Form list={last(m.h)} /><span>{A}</span><Form list={last(m.a)} /></span>)}
          {x && row("forma", "Scontri diretti", <>{x.w} {x.w === 1 ? "vittoria" : "vittorie"} {H}, {x.d} {x.d === 1 ? "pareggio" : "pareggi"}, {x.l} {A}</>)}
        </>}
      </div>
    </Card>
  );
}

function Bar1X2({ h, d, a }: { h: number; d: number; a: number }) {
  const t = (k: string, p: number) => (p < 0.05 ? "" : p < 0.18 ? P(p) : `${k} · ${P(p)}`); // pezzo stretto: solo il numero, mai tagliato
  return (
    <span class="bar3" role="img" aria-label={`1 ${P(h)}, X ${P(d)}, 2 ${P(a)}`}>
      <span class="b1" style={`width:${h * 100}%`}>{t("1", h)}</span><span class="bx" style={`width:${d * 100}%`}>{t("X", d)}</span><span class="b2" style={`width:${a * 100}%`}>{t("2", a)}</span>
    </span>
  );
}

/** La quota in pari, la quota che vedi sul tuo exchange e una risposta. Rosso se è bassa; mai verde se è alta. */
function PriceCheck({ m, g, p, pick, q }: { m: Match; g: PreGoals; p: number; pick: (typeof PICKS)[number]; q: MatchQuotes }) {
  const s = getStore();
  const [exComm] = useComm(), [ex] = usePref<string>("mkt.ex", "exchange"), comm = ex === "book" ? 0 : exComm;
  const be = breakEven("back", p, comm), judge = canJudge(g.src, pick.k);
  const seen = q.draft?.[pick.key]?.b ?? null;
  // la stessa bozza della scheda Mercati: la quota scritta qui si ritrova là, e viceversa
  const write = (v: number | null) => {
    const old = readQuotes(m.id), b = v && v > 1 ? v : null;
    storeLocalQuotes(m.id, { ...old, draft: { ...old.draft, [pick.key]: { ...old.draft?.[pick.key], b } }, draftT: Date.now(), draftEx: ex, draftComm: comm });
  };
  const sim = useMemo(() => {
    let r = similar(m, s.matches, m.lg, 0);
    if (r && r.n < 30) r = similar(m, s.matches, null, 0);
    const o = r?.rows.find((x) => x.k === pick.key);
    return o && o.n >= 30 ? o : null;
  }, [m, s.matches, pick.key]);
  const say = quoteSays(be, seen, judge);
  return (
    <div class="pq">
      <div class="pq-in">
        <div class="pq-be"><span>In pari a quota</span><b>{fmtOdd(be)}</b></div>
        <label class="pq-see"><span>Quota che vedi</span><DecimalInput class="input" value={seen} placeholder={pick.key === "o25" && m.oo ? fmtOdd(m.oo) : "—"} onValue={write} /></label>
      </div>
      <p class={`pq-say ${say.tone}`} role="status">{say.text}</p>
      <p class="pq-sim muted">{sim ? <>Nelle partite simili è uscito {Math.round(sim.p * 100)} volte su 100. </> : null}Di solito {HI[pick.k].avg}. <a href={href(["partita", m.id], { tab: "mercati" })}>Lay e altri mercati</a></p>
    </div>
  );
}

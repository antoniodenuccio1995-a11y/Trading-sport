// Capire la partita: lo stadio e le probabilità minuto per minuto, la reazione delle squadre.
import { useEffect, useMemo, useState } from "preact/hooks";
import { modelMinute, type LiveRow } from "../../data/live";
import { getStore, leagueName, teamName } from "../../data/store";
import type { Match } from "../../data/types";
import { leagueAll } from "../../stats/derived";
import { liveCurve, liveProbabilities, nextGoal, type LiveProb, type NextGoal } from "../../stats/live";
import { median, theMin } from "../../stats/minutes";
import { goalsNote, type PreGoals } from "../../stats/implied";
import { leagueHalfReaction, leagueReaction, sidedLeagues, teamHalfReaction, teamReaction, type Wdl } from "../../stats/reaction";
import { useChartWidth } from "../components/charts";
import { Card, Seg, fmtNum, fmtOdd, fmtPct, usePref } from "../components/common";
import { Stadio } from "../stadio/Stadio";
import { SituationView, useSituation, type SitScope } from "./LiveArchive";
import type { Side, StageView } from "../stadio/towers";

const P = (x: number) => fmtPct(x * 100);
const half = (n: number) => `${n},5`;
const minText = (t: number) => (t === 0 ? "Fischio d'inizio" : t === 45 ? "Intervallo" : t === 90 ? "90', resta il recupero" : `${t}'`);
const QUICK: [number, string][] = [[0, "Inizio"], [15, "15'"], [30, "30'"], [45, "Intervallo"], [60, "60'"], [75, "75'"], [85, "85'"]];

function Stepper({ name, value, onChange }: { name: string; value: number; onChange: (v: number) => void }) {
  return (
    <div class="lv-step">
      <span class="lv-team">{name}</span>
      <div>
        <button type="button" class="btn" aria-label={`Un gol in meno per ${name}`} disabled={value === 0} onClick={() => onChange(value - 1)}>−</button>
        <output aria-label={`Gol di ${name}`}>{value}</output>
        <button type="button" class="btn" aria-label={`Un gol in più per ${name}`} disabled={value === 5} onClick={() => onChange(value + 1)}>+</button>
      </div>
    </div>
  );
}

interface Line { name: string; color: string; get: (p: LiveProb) => number }

/** Come si muovono le probabilità se il punteggio resta quello. */
function Curve({ pts, lines, min, label }: { pts: { min: number; p: LiveProb }[]; lines: Line[]; min: number; label: string }) {
  const [box, W] = useChartWidth();
  const H = 210, m = { l: 36, r: 66, t: 10, b: 24 }, iw = W - m.l - m.r, ih = H - m.t - m.b;
  const X = (t: number) => m.l + (iw * t) / 90, Y = (p: number) => m.t + ih * (1 - p);
  const ends = lines.map((l, k) => ({ k, y: Y(l.get(pts[pts.length - 1].p)) + 4 })).sort((a, b) => a.y - b.y);
  ends.forEach((e, i) => { if (i && e.y - ends[i - 1].y < 14) e.y = ends[i - 1].y + 14; });
  const over = ends.length ? ends[ends.length - 1].y - (m.t + ih + 6) : 0;
  if (over > 0) for (let i = ends.length - 1; i >= 0; i--) { const lim = i === ends.length - 1 ? m.t + ih + 6 : ends[i + 1].y - 14; if (ends[i].y > lim) ends[i].y = lim; }
  const now = pts.reduce((a, b) => (Math.abs(b.min - min) < Math.abs(a.min - min) ? b : a));
  return (
    <div ref={box} class="chart-box">
      <svg class="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        {[0, 0.25, 0.5, 0.75, 1].map((v) => <g key={v}><line class="grid" x1={m.l} x2={W - m.r} y1={Y(v)} y2={Y(v)} /><text class="tick" x={m.l - 6} y={Y(v) + 4} text-anchor="end">{v * 100}%</text></g>)}
        {[0, 15, 30, 45, 60, 75, 90].map((t) => <text key={t} class="tick" x={X(t)} y={H - 6} text-anchor="middle">{t}'</text>)}
        <line class="lv-now" x1={X(min)} x2={X(min)} y1={m.t} y2={m.t + ih} />
        {lines.map((l) => <path key={l.name} class="line" style={`color:${l.color}`} d={pts.map((q, i) => `${i ? "L" : "M"}${X(q.min).toFixed(1)} ${Y(l.get(q.p)).toFixed(1)}`).join("")} />)}
        {ends.map((e) => <text key={e.k} class="end-label" style={`color:${lines[e.k].color}`} x={W - m.r + 7} y={e.y}>{lines[e.k].name}</text>)}
        {pts.map((q) => (
          <rect key={q.min} class="hit" x={X(q.min) - iw / 36} y={m.t} width={iw / 18} height={ih}>
            <title>{`${q.min}': ${lines.map((l) => `${l.name} ${P(l.get(q.p))}`).join(" · ")}`}</title>
          </rect>
        ))}
        {lines.map((l) => <circle key={l.name} class="dot" style={`color:${l.color}`} cx={X(now.min)} cy={Y(l.get(now.p))} r={4} />)}
      </svg>
    </div>
  );
}

const share = (v: number) => (v > 0 && v < 0.005 ? "<1%" : v < 1 && v > 0.995 ? ">99%" : P(v));
const fair = (v: number) => (v < 0.005 ? "oltre 200" : fmtOdd(1 / v));

/** Entro quando arriva il prossimo gol, un quarto d'ora alla volta. */
function NextTable({ next, H, A, first, keys }: { next: NextGoal; H: string; A: string; first: boolean; keys: boolean }) {
  return (
    <div>
      <p class="lv-say">{next.half !== null ? <>Una volta su due il {first ? "primo" : "prossimo"} gol arriva <b>entro {theMin(next.half)}</b>.</> : <>È più probabile che non se ne segnino altri: <b>{share(next.none)}</b>.</>}</p>
      <div class="tw"><table class="t lv-t lv-n">
        <thead><tr><th class="l">Entro il</th><th>Stima</th><th>Quota equa</th><th class="tm" title={H}>{keys && <i class="lv-k h" />}{H}</th><th class="tm" title={A}>{keys && <i class="lv-k a" />}{A}</th></tr></thead>
        <tbody>
          {next.marks.filter((x) => x.p > 0).map((x) => <tr key={x.t}><td class="l">{x.t}'</td><td><b>{share(x.p)}</b></td><td>{fair(x.p)}</td><td>{share(x.h)}</td><td>{share(x.a)}</td></tr>)}
          <tr><td class="l">Nessun gol</td><td><b>{share(next.none)}</b></td><td>{fair(next.none)}</td><td></td><td></td></tr>
        </tbody>
      </table></div>
    </div>
  );
}

/** I cinque finali più probabili da qui. */
function ScoreTable({ p }: { p: LiveProb }) {
  return (
    <div class="tw"><table class="t lv-t">
      <thead><tr><th class="l">Finale</th><th>Stima</th><th>Quota equa</th></tr></thead>
      <tbody>{p.top.map((x) => {
        const [h, a] = x.score.split("-").map(Number), side: Side = h > a ? "h" : h === a ? "x" : "a";
        return <tr key={x.score}><td class="l"><i class={`lv-k ${side}`} />{h}–{a}</td><td><b>{share(x.p)}</b></td><td>{fair(x.p)}</td></tr>;
      })}</tbody>
    </table></div>
  );
}

const VIEW_NOTE: Record<StageView, string> = {
  esito: "Sulle torri ogni tacca vale 10%.",
  gol: "Le torri dicono quante volte su 100 il gol è già arrivato a quel minuto, divise tra le due squadre. Ogni tacca vale 10%. Il 90' comprende il recupero.",
  risultati: "Ogni torre è un finale possibile da qui. Ogni tacca vale 5%.",
};

/** Minuto e punteggio a scelta: stadio, tabella e curva si aggiornano insieme. */
export function LiveMinute({ m, g, live }: { m: Match; g: PreGoals; live?: LiveRow | null }) {
  const [min, setMinRaw] = useState(0);
  const [h, setHRaw] = useState(0);
  const [a, setARaw] = useState(0);
  // con la diretta, minuto e punteggio seguono la partita finché non li cambi a mano
  const [follow, setFollow] = useState(true);
  const lm = live ? modelMinute(live) : null;
  useEffect(() => {
    if (!live || !follow) return;
    setMinRaw(lm!); setHRaw(Math.min(5, live.h)); setARaw(Math.min(5, live.a));
  }, [live?.h, live?.a, lm, follow]);
  const manual = <T,>(f: (v: T) => void) => (v: T) => { if (live) setFollow(false); f(v); };
  const setMin = manual(setMinRaw), setH = manual(setHRaw), setA = manual(setARaw);
  const [what, setWhat] = useState<StageView | "archivio">("esito");
  const stage: StageView = what === "archivio" ? "esito" : what;
  const [scope, setScope] = useState<SitScope>("auto");
  const [view, setView] = useState<"esito" | "gol">("esito");
  const [show, setShow] = usePref("stadio.on", true);
  const [goal, setGoal] = useState<{ n: number; side: "h" | "a" }>({ n: 0, side: "h" });
  const H = teamName(m.h), A = teamName(m.a), tot = h + a, start = min === 0 && tot === 0;
  const p = useMemo(() => liveProbabilities(g.lh, g.la, { min, h, a }), [g, min, h, a]);
  const next = useMemo(() => nextGoal(g.lh, g.la, { min, h, a }, p), [g, min, h, a, p]);
  const pre = useMemo(() => liveProbabilities(g.lh, g.la, { min: 0, h: 0, a: 0 }), [g]);
  const pts = useMemo(() => liveCurve(g.lh, g.la, h, a), [g, h, a]);
  const state = useMemo(() => ({ view: stage, min, h, a, p, next }), [stage, min, h, a, p, next]);
  const sit = useSituation(m, { min, h, a }, scope, what === "archivio");
  const score = (side: "h" | "a", old: number, set: (v: number) => void) => (v: number) => { set(v); if (v > old) setGoal({ n: goal.n + 1, side }); };
  const overs = [1, 2, 3, 4, 5].filter((k) => k >= tot).slice(0, 3);
  const rows: [string, number, number | null, Side?][] = [
    [`1 · ${H}`, p.home, pre.home, "h"], ["X · Pareggio", p.draw, pre.draw, "x"], [`2 · ${A}`, p.away, pre.away, "a"],
    ...overs.map((k): [string, number, number | null] => [`Over ${half(k)}`, p.over[k], pre.over[k]]),
    ...(h && a ? [] : [["Goal (GG)", p.btts, pre.btts] as [string, number, number | null]]),
    ["Almeno un altro gol", p.more, null], [`Prossimo gol: ${H}`, p.nextH, null], [`Prossimo gol: ${A}`, p.nextA, null],
  ];
  const lines: Line[] = view === "esito"
    ? [{ name: "1", color: "var(--c1)", get: (x) => x.home }, { name: "X", color: "var(--c3)", get: (x) => x.draw }, { name: "2", color: "var(--c2)", get: (x) => x.away }]
    : overs.map((k, i) => ({ name: `Ov ${half(k)}`, color: `var(--c${[1, 3, 4][i]})`, get: (x) => x.over[k] }));
  return (
    <Card title="Minuto per minuto" tour="live" cid="partita.live" right={<button type="button" class="btn" aria-label={show ? "Spegni lo stadio" : "Accendi lo stadio"} onClick={() => setShow(!show)}>{show ? "Spegni" : "Stadio 3D"}</button>}>
      {show && <Stadio home={H} away={A} state={state} goal={goal} />}
      <div class="lv-what" data-tour="stage-view"><Seg<StageView | "archivio"> label="Cosa mostrare" value={what} onChange={setWhat} options={[["esito", "Esito"], ["gol", tot ? "Prossimo gol" : "Primo gol"], ["risultati", "Risultati"], ["archivio", "Archivio"]]} /></div>
      {live && <p class="lv-follow">{follow ? <>Minuto e punteggio seguono la diretta. Cambiali per provare un altro caso.</> : <>Stai provando un caso tuo. <button type="button" class="btn" onClick={() => setFollow(true)}>Torna alla diretta</button></>}</p>}
      <div class="lv-in" data-tour="stage-in">
        <div class="lv-min">
          <label><span>Minuto</span> <b>{minText(min)}</b>
            <input type="range" min={0} max={90} step={1} value={min} aria-valuetext={minText(min)} onInput={(e) => setMin(Number((e.target as HTMLInputElement).value))} />
          </label>
          <div class="lv-quick" role="group" aria-label="Minuti rapidi">{QUICK.map(([t, l]) => <button key={t} type="button" class={`chip${t === min ? " on" : ""}`} aria-pressed={t === min} onClick={() => setMin(t)}>{l}</button>)}</div>
        </div>
        <div class="lv-score"><Stepper name={H} value={h} onChange={score("h", h, setH)} /><Stepper name={A} value={a} onChange={score("a", a, setA)} /></div>
      </div>
      {show && what !== "archivio" && <p class="note lv-key">{VIEW_NOTE[stage]}</p>}
      {what === "gol" && <NextTable next={next} H={H} A={A} first={!tot} keys={show} />}
      {what === "risultati" && <ScoreTable p={p} />}
      {what === "archivio" && sit && <SituationView x={sit} p={p} q={{ min, h, a }} H={H} A={A} lh={g.lh} la={g.la} scope={scope} setScope={setScope} lgCode={m.lg} />}
      {what === "esito" && <div class="grid2 lv-out">
        <div class="tw"><table class="t lv-t">
          <thead><tr><th class="l">Al {min === 0 ? "via" : min === 45 ? "45'" : `${min}'`} sul {h}-{a}</th><th>Stima</th><th>Quota equa</th>{!start && <th>Vigilia</th>}</tr></thead>
          <tbody>{rows.map(([k, v, v0, side]) => (
            <tr key={k}><td class="l">{side && show && <i class={`lv-k ${side}`} />}{k}</td><td><b>{share(v)}</b></td><td>{fair(v)}</td>{!start && <td class="muted">{v0 === null ? "" : P(v0)}</td>}</tr>
          ))}</tbody>
        </table></div>
        <div>
          <div class="row lv-ct"><b>Se resta {h}-{a}</b><Seg<"esito" | "gol"> label="Curva" value={view} onChange={setView} options={[["esito", "1 X 2"], ["gol", "Over"]]} /></div>
          {lines.length ? <Curve pts={pts} lines={lines} min={min} label={`Probabilità dal 1' al 90' se il punteggio resta ${h}-${a}`} /> : <p class="muted">Con questo punteggio gli Over fino a 5,5 sono già presi.</p>}
        </div>
      </div>}
      {what === "archivio" ? null : what === "gol"
        ? <p class="note">{goalsNote(g)} Controllata su 11.000 partite del 2024/25 e 2025/26, mai usate per regolarla: «almeno un altro gol» sbaglia di solito di meno di un punto percentuale (al 60' dice 66,8%, è uscito il 67,0%). Nella stagione in corso i gol sono un po' di più: lì la stima è bassa di 1-3 punti.</p>
        : <p class="note">Gol attesi da qui alla fine: {fmtNum(p.left, 1)}. {goalsNote(g)} Guarda minuto, punteggio e forza delle squadre. Non vede espulsioni, cambi e come sta andando la partita: per quello guarda il campo. Sui gol, provata su 11.000 partite, sbaglia di solito di meno di un punto (nella stagione in corso è bassa di 1-3 punti).</p>}
    </Card>
  );
}

const FEW = 5;
function WdlRow({ name, x, side }: { name: string; x: Wdl; side: "h" | "a" | "l" }) {
  const w = (v: number) => `width:${(100 * v) / x.n}%`;
  const share = (v: number) => (v / x.n >= 0.12 ? (side === "l" || x.n >= FEW ? P(v / x.n) : v) : "");
  return (
    <div class={`rx-row ${side}`}>
      <span class="rx-n">{name}</span>
      {x.n ? <div class="rx-bar" role="img" aria-label={`${name}: ${x.n} volte, ${x.w} vinte, ${x.d} pareggiate, ${x.l} perse`}>
        {x.w > 0 && <i class="v" style={w(x.w)}>{share(x.w)}</i>}{x.d > 0 && <i class="n" style={w(x.d)}>{share(x.d)}</i>}{x.l > 0 && <i class="p" style={w(x.l)}>{share(x.l)}</i>}
      </div> : <div class="muted">mai successo</div>}
      <span class="rx-c muted">{side === "l" ? "" : x.n ? `${x.n} ${x.n === 1 ? "volta" : "volte"}` : ""}</span>
    </div>
  );
}

/** Come reagiscono le squadre: quando segnano per prime, quando vanno sotto, dall'intervallo al finale. */
export function MatchReaction({ m }: { m: Match }) {
  const s = getStore();
  const H = teamName(m.h), A = teamName(m.a);
  const d = useMemo(() => {
    const ok = sidedLeagues(s.matches);
    const now = (id: number) => (s.byTeam.get(id) ?? []).filter((x) => x.s === m.s && x.d < m.d);
    const lg = (s.byLeagueSeason.get(`${m.lg}|${m.s}`) ?? []).filter((x) => x.d < m.d);
    // dall'intervallo: stesso campionato, stagione in corso e precedente
    const all = leagueAll(m.lg).filter((x) => x.d < m.d);
    const last2 = new Set([...new Set(all.map((x) => x.s))].sort().slice(-2));
    const two = all.filter((x) => last2.has(x.s));
    return {
      h: teamReaction(now(m.h), m.h, ok), a: teamReaction(now(m.a), m.a, ok), l: leagueReaction(lg, ok),
      hh: teamHalfReaction(two, m.h), ha: teamHalfReaction(two, m.a), hl: leagueHalfReaction(two), seasons: [...last2],
    };
  }, [s.matches, m]);
  const mins = d.h.n + d.a.n > 0, ht = d.hl.lead.n > 0;
  if (!mins && !ht) return null;
  const block = (title: string, h: Wdl, a: Wdl, l: Wdl) => (
    <div class="rx" key={title}><h3>{title}</h3><WdlRow name={H} x={h} side="h" /><WdlRow name={A} x={a} side="a" />{l.n > 0 && <WdlRow name="Campionato" x={l} side="l" />}</div>
  );
  const back = (name: string, r: typeof d.h) => {
    if (!r.conceded.n) return null;
    const md = median(r.levelMin);
    return <li key={name}><b>{name}</b> ha subito il primo gol {r.conceded.n} {r.conceded.n === 1 ? "volta" : "volte"}: {r.level ? `ha pareggiato i conti in ${r.level}` : "non ha mai pareggiato i conti"}{r.level >= 3 && md !== null ? `, di solito dopo ${Math.round(md)} minuti` : ""}{r.conceded.w ? `, ha vinto in ${r.conceded.w}` : ", nessuna vittoria"}.</li>;
  };
  return (
    <Card title="Come reagiscono" tour="reaction" cid="partita.reazione">
      <div class="rx-leg"><span><i class="v" />Vinta</span><span><i class="n" />Pareggiata</span><span><i class="p" />Persa</span></div>
      {mins && <>
        <div class="grid2">{block("Quando segna per prima", d.h.first, d.a.first, d.l.first)}{block("Quando subisce il primo gol", d.h.conceded, d.a.conceded, d.l.conceded)}</div>
        <ul class="rx-facts">{back(H, d.h)}{back(A, d.a)}</ul>
      </>}
      {ht && <div class="grid2">{block("Avanti all'intervallo", d.hh.lead, d.ha.lead, d.hl.lead)}{block("Sotto all'intervallo", d.hh.behind, d.ha.behind, d.hl.behind)}</div>}
      <p class="note">{mins ? `Primo gol: stagione ${m.s}, tutte le competizioni, dove la fonte dice chi ha segnato (${d.h.n} e ${d.a.n} partite). ` : "Chi ha segnato per primo non è disponibile per queste squadre. "}{ht ? `Intervallo: ${leagueName(m.lg)}, ${d.seasons.join(" e ")}. ` : ""}Con meno di {FEW} casi vedi quante volte è successo, non la percentuale. Le squadre forti rimontano di più anche solo perché sono più forti.</p>
    </Card>
  );
}

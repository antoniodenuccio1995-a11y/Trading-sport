// Capire la partita: probabilità minuto per minuto, onda dei gol attesi, reazione delle squadre.
import { useMemo, useState } from "preact/hooks";
import { getStore, leagueName, teamName } from "../../data/store";
import type { Match } from "../../data/types";
import { leagueAll } from "../../stats/derived";
import { liveCurve, liveProbabilities, waveOf, type LiveProb } from "../../stats/live";
import { BANDS, goalTimes, median } from "../../stats/minutes";
import type { Forecast } from "../../stats/poisson";
import { leagueHalfReaction, leagueReaction, sidedLeagues, teamHalfReaction, teamReaction, type Wdl } from "../../stats/reaction";
import { useChartWidth } from "../components/charts";
import { Card, Seg, fmtNum, fmtOdd, fmtPct } from "../components/common";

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

/** Minuto e punteggio a scelta: le probabilità aggiornate con la quota equa e lo scarto dalla vigilia. */
export function LiveMinute({ m, fc }: { m: Match; fc: Forecast }) {
  const [min, setMin] = useState(60);
  const [h, setH] = useState(0);
  const [a, setA] = useState(0);
  const [view, setView] = useState<"esito" | "gol">("esito");
  const H = teamName(m.h), A = teamName(m.a), tot = h + a;
  const p = useMemo(() => liveProbabilities(fc.lh, fc.la, { min, h, a }), [fc, min, h, a]);
  const pre = useMemo(() => liveProbabilities(fc.lh, fc.la, { min: 0, h: 0, a: 0 }), [fc]);
  const pts = useMemo(() => liveCurve(fc.lh, fc.la, h, a), [fc, h, a]);
  const overs = [1, 2, 3, 4, 5].filter((k) => k >= tot).slice(0, 3);
  const rows: [string, number, number | null][] = [
    [`1 · ${H}`, p.home, pre.home], ["X · Pareggio", p.draw, pre.draw], [`2 · ${A}`, p.away, pre.away],
    ...overs.map((k): [string, number, number | null] => [`Over ${half(k)}`, p.over[k], pre.over[k]]),
    ...(h && a ? [] : [["Goal (GG)", p.btts, pre.btts] as [string, number, number | null]]),
    ["Almeno un altro gol", p.more, null], [`Prossimo gol: ${H}`, p.nextH, null], [`Prossimo gol: ${A}`, p.nextA, null],
  ];
  const lines: Line[] = view === "esito"
    ? [{ name: "1", color: "var(--c1)", get: (x) => x.home }, { name: "X", color: "var(--c3)", get: (x) => x.draw }, { name: "2", color: "var(--c2)", get: (x) => x.away }]
    : overs.map((k, i) => ({ name: `Ov ${half(k)}`, color: `var(--c${[1, 3, 4][i]})`, get: (x) => x.over[k] }));
  return (
    <Card title="Minuto per minuto" tour="live" cid="partita.live">
      <p class="lv-lead">Scegli minuto e punteggio: vedi come cambiano le probabilità.</p>
      <div class="lv-in">
        <div class="lv-min">
          <label><span>Minuto</span> <b>{minText(min)}</b>
            <input type="range" min={0} max={90} step={1} value={min} aria-valuetext={minText(min)} onInput={(e) => setMin(Number((e.target as HTMLInputElement).value))} />
          </label>
          <div class="lv-quick" role="group" aria-label="Minuti rapidi">{QUICK.map(([t, l]) => <button key={t} type="button" class={`chip${t === min ? " on" : ""}`} aria-pressed={t === min} onClick={() => setMin(t)}>{l}</button>)}</div>
        </div>
        <div class="lv-score"><Stepper name={H} value={h} onChange={setH} /><Stepper name={A} value={a} onChange={setA} /></div>
      </div>
      <div class="grid2 lv-out">
        <div class="tw"><table class="t lv-t">
          <thead><tr><th class="l">Al {min === 0 ? "via" : min === 45 ? "45'" : `${min}'`} sul {h}-{a}</th><th>Stima</th><th>Quota equa</th><th>Vigilia</th></tr></thead>
          <tbody>{rows.map(([k, v, v0]) => (
            <tr key={k}><td class="l">{k}</td><td><b>{v > 0 && v < 0.005 ? "<1%" : v < 1 && v > 0.995 ? ">99%" : P(v)}</b></td><td>{v < 0.005 ? "oltre 200" : fmtOdd(1 / v)}</td><td class="muted">{v0 === null ? "" : P(v0)}</td></tr>
          ))}</tbody>
        </table></div>
        <div>
          <div class="row lv-ct"><b>Se resta {h}-{a}</b><Seg<"esito" | "gol"> label="Cosa mostrare" value={view} onChange={setView} options={[["esito", "1 X 2"], ["gol", "Over"]]} /></div>
          {lines.length ? <Curve pts={pts} lines={lines} min={min} label={`Probabilità dal 1' al 90' se il punteggio resta ${h}-${a}`} /> : <p class="muted">Con questo punteggio gli Over fino a 5,5 sono già presi.</p>}
        </div>
      </div>
      <p class="note">Gol attesi da qui alla fine: {fmtNum(p.left, 1)}. Conta minuto, punteggio e forza delle squadre. Non sa di espulsioni, cambi e di come sta andando la partita: per quello guarda il campo. Provato su circa 11.800 partite: sui gol può stare più basso del vero di 3-6 punti.</p>
    </Card>
  );
}

/** Linea morbida che passa vicino ai punti (curve a metà tra un punto e il successivo). */
function smooth(pts: [number, number][]): string {
  let d = `L${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x, y] = pts[i], [nx, ny] = pts[i + 1];
    d += `Q${x.toFixed(1)} ${y.toFixed(1)} ${((x + nx) / 2).toFixed(1)} ${((y + ny) / 2).toFixed(1)}`;
  }
  const e = pts[pts.length - 1];
  return `${d}L${e[0].toFixed(1)} ${e[1].toFixed(1)}`;
}

/** L'onda della partita: gol attesi nel tempo, casa sopra e ospite sotto, con i gol segnati in stagione. */
export function MatchWave({ m, fc }: { m: Match; fc: Forecast }) {
  const s = getStore();
  const [box, W] = useChartWidth();
  const H = teamName(m.h), A = teamName(m.a);
  const wh = useMemo(() => waveOf(fc.lh), [fc]), wa = useMemo(() => waveOf(fc.la), [fc]);
  const mins = useMemo(() => {
    const of = (id: number) => (s.byTeam.get(id) ?? []).filter((x) => x.s === m.s && x.d < m.d)
      .flatMap((x) => (goalTimes(x) ?? []).filter((g) => g.side === (x.h === id ? "h" : "a")).map((g) => (g.half === 1 ? Math.min(g.min, 45) : Math.min(Math.max(g.min, 46), 90))));
    return { h: of(m.h), a: of(m.a) };
  }, [s.byTeam, m]);
  const hgt = 236, l = 8, r = 8, mid = hgt / 2, room = 74, iw = W - l - r;
  const X = (t: number) => l + (iw * t) / 90, top = Math.max(...wh, ...wa);
  const path = (w: number[], dir: 1 | -1) => {
    const y = (v: number) => mid - dir * (8 + (v / top) * room);
    return `M${X(0)} ${mid - dir * 8}${smooth([[X(0), y(w[0])], ...w.map((v, i): [number, number] => [X(i * 5 + 2.5), y(v)]), [X(90), y(w[17])]])}L${X(90)} ${mid - dir * 8}Z`;
  };
  const band = (w: number[], k: number) => 1 - Math.exp(-(w[k * 3] + w[k * 3 + 1] + w[k * 3 + 2]));
  const ticks = (list: number[], y: number, cls: string) => list.map((t, i) => <line key={i} class={`wv-tick ${cls}`} x1={X(t - 0.5)} x2={X(t - 0.5)} y1={y} y2={y + 10} />);
  return (
    <Card title="L'onda della partita" tour="wave" cid="partita.onda">
      <div class="wv-side"><b class="wv-h">{H}</b><span class="muted">gol attesi {fmtNum(fc.lh, 1)}</span></div>
      <div ref={box} class="chart-box">
        <svg class="chart wv" viewBox={`0 0 ${W} ${hgt}`} role="img" aria-label={`Quando sono attesi i gol: ${H} sopra, ${A} sotto. ${BANDS.map((b, k) => `${b.label}: ${P(band(wh, k))} e ${P(band(wa, k))}`).join("; ")}`}>
          <path class="wv-area h" d={path(wh, 1)} /><path class="wv-area a" d={path(wa, -1)} />
          <line class="wv-ht" x1={X(45)} x2={X(45)} y1={16} y2={hgt - 16} />
          {[0, 15, 30, 45, 60, 75, 90].map((t) => <text key={t} class="tick" x={t === 0 ? l : t === 90 ? W - r : X(t)} y={mid + 4} text-anchor={t === 0 ? "start" : t === 90 ? "end" : "middle"}>{t}'</text>)}
          {ticks(mins.h, 4, "h")}{ticks(mins.a, hgt - 14, "a")}
          {BANDS.map((b, k) => (
            <g key={b.label}>
              <rect class="hit" x={X(k * 15)} y={0} width={iw / 6} height={mid}><title>{`${b.label} · ${H} segna: ${P(band(wh, k))}`}</title></rect>
              <rect class="hit" x={X(k * 15)} y={mid} width={iw / 6} height={mid}><title>{`${b.label} · ${A} segna: ${P(band(wa, k))}`}</title></rect>
            </g>
          ))}
        </svg>
      </div>
      <div class="wv-side"><b class="wv-a">{A}</b><span class="muted">gol attesi {fmtNum(fc.la, 1)}</span></div>
      <div class="tw"><table class="t wv-t" aria-label="Probabilità di segnare in ogni quarto d'ora">
        <thead><tr><th class="l">Segna tra</th>{BANDS.map((b) => <th key={b.label}>{b.label}</th>)}</tr></thead>
        <tbody>
          <tr><td class="l">{H}</td>{BANDS.map((b, k) => <td key={b.label}>{P(band(wh, k))}</td>)}</tr>
          <tr><td class="l">{A}</td>{BANDS.map((b, k) => <td key={b.label}>{P(band(wa, k))}</td>)}</tr>
        </tbody>
      </table></div>
      <p class="note">L'altezza dell'onda è la forza stimata, la forma è quella vera di tutti i campionati: si segna di più nella ripresa e nei recuperi. {mins.h.length + mins.a.length > 0 && "Le tacche sono i gol segnati in stagione. "}Su 12.500 gol controllati, i minuti preferiti di una squadra non si ripetono: le tacche raccontano il passato, non spostano la stima.</p>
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
      <span class="rx-c muted">{side === "l" ? "" : x.n ? `${x.n} ${x.n === 1 ? "volta" : "volte"}$` : ""}</span>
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
      <p class="note">{mins ? `Primo gol: stagione ${m.s}, tutte le competizioni, dove la fonte dice chi ha segnato (${d.h.n} e ${d.a.n} partite). ` : "Chi ha segnato per primo non è disponibile per queste squadre. "}{ht ? `Intervallo: ${leagueName(m.lg)}, ${d.seasons.join(" e ")}. ` : ""}Con meno di {FEW} casi si vede il numero, non la percentuale. Le squadre forti rimontano di più anche perché sono forti.</p>
    </Card>
  );
}

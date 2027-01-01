// Momentum (1.42): chi sta spingendo, fascia per fascia. Casa sopra la linea, ospiti sotto. Solo un grafico: la stima non lo usa.
import { clockParts, type LiveEvent, type LiveRow, useLiveLog } from "../../data/live";
import { type Bin, hasCurrent, lately, momentum, pushRate, pushText } from "../../stats/momentum";
import { useChartWidth } from "../components/charts";

const HALF = 50, LANE = 18, MID = LANE + HALF, TALL = MID * 2; // lati di 50 px, più una corsia per gol e rossi
const top = (x: number, y: number, w: number, h: number, up: boolean) => { // barra dritta sulla linea e arrotondata in punta
  const r = Math.min(3, h, w / 2), s = up ? -1 : 1, e = y + s * h;
  return `M${x},${y}V${e - s * r}Q${x},${e} ${x + r},${e}H${x + w - r}Q${x + w},${e} ${x + w},${e - s * r}V${y}Z`;
};

export function Momentum({ id, live, H, A }: { id: number; live: LiveRow; H: string; A: string }) {
  const [ref, W] = useChartWidth(720);
  const log = useLiveLog(id, live, hasCurrent);
  const bins = momentum(log, live), now = lately(bins);
  if (!now || bins.length < 2) return null;
  const x = (m: number) => (m / 90) * W, max = Math.max(4, ...bins.flatMap((b) => [pushRate(b, b.h), pushRate(b, b.a)])), y = (v: number) => (v / max) * HALF;
  const what = (b: Bin) => `Dal ${b.from}' al ${b.to}'. ${H}: ${pushText(b.h)}. ${A}: ${pushText(b.a)}.`;
  const evs = (s: "h" | "a") => { // due segni vicini si affiancano
    let last = -99;
    return live.ev.filter((e) => e.side === s).map((e) => ({ e, m: clockParts(e.min)?.base ?? 0 })).sort((p, q) => p.m - q.m)
      .map(({ e, m }) => ({ e, x: (last = Math.min(W - 6, Math.max(6, x(Math.min(90, m)), last + 13))) }));
  };
  const goals = live.ev.some((e) => e.side && e.k === "g"), reds = live.ev.some((e) => e.side && e.k === "r");
  const mark = (s: "h" | "a") => evs(s).map(({ e, x: cx }, i) => <Mark key={s + i} e={e} x={cx} y={s === "h" ? 8 : TALL - 8} team={s === "h" ? H : A} />);
  return (
    <section class="mom" aria-label="Momentum">
      <h4>Momentum{(goals || reds) && <small>{goals && <span><i class="mom-k ev-g" />gol</span>}{reds && <span><i class="mom-k ev-r" />rosso</span>}</small>}</h4>
      <div ref={ref}>
        <svg class="chart" viewBox={`0 0 ${W} ${TALL}`} role="img" aria-label={`Chi sta spingendo. ${what(now)}`}>
          <line class="mom-ht" x1={x(45)} x2={x(45)} y1={LANE} y2={TALL - LANE} />
          {bins.map((b) => {
            const l = x(b.from) + 1, w = Math.max(2, x(b.to) - x(b.from) - 2), h = y(pushRate(b, b.h)), a = y(pushRate(b, b.a));
            return (
              <g key={b.from}>
                {h > 0 && <path class="mom-h" d={top(l, MID - 1, w, h, true)} />}
                {a > 0 && <path class="mom-a" d={top(l, MID + 1, w, a, false)} />}
                <rect class="mom-hit" x={x(b.from)} y={LANE} width={x(b.to) - x(b.from)} height={HALF * 2}><title>{what(b)}</title></rect>
              </g>
            );
          })}
          <line class="mom-0" x1="0" x2={W} y1={MID} y2={MID} />
          {mark("h")}{mark("a")}
        </svg>
        <div class="mom-x" aria-hidden="true"><span>0'</span><span>45'</span><span>90'</span></div>
      </div>
      <p class="mom-now"><span class="muted">Dal {now.from}' a {live.st === "post" ? "fine partita" : "ora"}</span>
        <span><i class="mom-k h" /><b>{H}</b> {pushText(now.h)}</span><span><i class="mom-k a" /><b>{A}</b> {pushText(now.a)}</span></p>
      <p class="note">Ogni barra sono 5 minuti: tiro 1, tiro in porta 2, angolo 1. Tocca una barra per i numeri.</p>
    </section>
  );
}

function Mark({ e, x, y, team }: { e: LiveEvent; x: number; y: number; team: string }) {
  const t = <title>{`${e.k === "g" ? "Gol" : "Rosso"} ${e.min} ${team}`}</title>;
  return e.k === "g" ? <circle class="mom-goal" cx={x} cy={y} r={5}>{t}</circle> : <rect class="mom-red" x={x - 3.5} y={y - 5} width={7} height={10} rx={1}>{t}</rect>;
}

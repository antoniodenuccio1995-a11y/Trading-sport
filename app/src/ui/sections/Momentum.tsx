// Momentum (1.42, al minuto dalla 1.47): chi sta spingendo. Dalla 1.51 una barra sola al minuto, la differenza tra le due squadre: sopra la linea prevale la casa, sotto gli ospiti. Solo un grafico: la stima non lo usa.
import { clockParts, type LiveEvent, type LiveRow, useLiveLog } from "../../data/live";
import { type Bin, curve, lately, minText, momentum, pushText } from "../../stats/momentum";
import { useChartWidth } from "../components/charts";

const HALF = 50, LANE = 18, MID = LANE + HALF, TALL = MID * 2; // lati di 50 px, più una corsia per gol e rossi
const top = (x: number, y: number, w: number, h: number, up: boolean) => { // barra dritta sulla linea e arrotondata in punta
  const r = Math.min(3, h, w / 2), s = up ? -1 : 1, e = y + s * h;
  return `M${x},${y}V${e - s * r}Q${x},${e} ${x + r},${e}H${x + w - r}Q${x + w},${e} ${x + w},${e - s * r}V${y}Z`;
};

export function Momentum({ id, live, H, A }: { id: number; live: LiveRow; H: string; A: string }) {
  const [ref, W] = useChartWidth(720);
  const log = useLiveLog(id, live);
  const bins = momentum(log, live), mins = curve(bins), now = lately(bins);
  if (!now || bins.length < 2) return null;
  // l'asse si allunga con il recupero: il 46' parte dopo l'ultimo minuto giocato nel 1° tempo
  const len = (p: 1 | 2) => Math.max(45, ...mins.filter((x) => x.p === p).map((x) => x.m - (p - 1) * 45)), L1 = len(1), all = L1 + len(2);
  const x = (p: 1 | 2, m: number) => ((p === 1 ? Math.min(m, L1) : Math.min(L1 + m - 45, all)) / all) * W, w = W / all;
  const max = Math.max(3, ...mins.map((b) => Math.abs(b.h - b.a)));
  const text = (b: Bin, s: "h" | "a") => pushText(b[s], b.poss === null ? null : s === "h" ? b.poss : 100 - b.poss);
  const attacks = log.some((r) => r.da);
  const what = (b: Bin) => `${b.to - b.from > 1 ? `Dal ${b.from}' al ${minText(b.p, b.to)}` : `Minuto ${minText(b.p, b.to)}`}. ${H}: ${text(b, "h")}. ${A}: ${text(b, "a")}.`;
  const evs = (s: "h" | "a") => { // due segni vicini si affiancano
    let last = -99;
    return live.ev.filter((e) => e.side === s).map((e) => { const c = clockParts(e.min) ?? { base: 0, plus: 0 }; return { e, m: x(c.base > 45 ? 2 : 1, c.base + c.plus) }; }).sort((p, q) => p.m - q.m)
      .map(({ e, m }) => ({ e, x: (last = Math.min(W - 6, Math.max(6, m, last + 13))) }));
  };
  const goals = live.ev.some((e) => e.side && e.k === "g"), reds = live.ev.some((e) => e.side && e.k === "r");
  const mark = (s: "h" | "a") => evs(s).map(({ e, x: cx }, i) => <Mark key={s + i} e={e} x={cx} y={s === "h" ? 8 : TALL - 8} team={s === "h" ? H : A} />);
  return (
    <section class="mom" aria-label="Momentum">
      <h4>Momentum{(goals || reds) && <small>{goals && <span><i class="mom-k ev-g" />gol</span>}{reds && <span><i class="mom-k ev-r" />rosso</span>}</small>}</h4>
      <div ref={ref}>
        <svg class="chart" viewBox={`0 0 ${W} ${TALL}`} role="img" aria-label={`Chi sta spingendo. ${what(now)}`}>
          <line class="mom-ht" x1={x(1, L1)} x2={x(1, L1)} y1={LANE} y2={TALL - LANE} />
          {mins.map((b) => {
            const r = x(b.p, b.m), d = b.h - b.a, tall = (Math.abs(d) / max) * HALF;
            return (
              <g key={`${b.p}-${b.m}`}>
                {tall > 0.3 && <path class={d > 0 ? "mom-h" : "mom-a"} d={top(r - w + 0.4, MID - Math.sign(d), w - 0.8, tall, d > 0)} />}
                <rect class="mom-hit" x={r - w} y={LANE} width={w} height={HALF * 2}><title>{what(b.bin)}</title></rect>
              </g>
            );
          })}
          <line class="mom-0" x1="0" x2={W} y1={MID} y2={MID} />
          {mark("h")}{mark("a")}
        </svg>
        <div class="mom-x" aria-hidden="true"><span>0'</span><span>45'</span><span>90'</span></div>
      </div>
      <p class="mom-now"><span class="muted">Dal {minText(now.p, now.from)} a {live.st === "post" ? "fine partita" : "ora"}</span>
        <span><i class="mom-k h" /><b>{H}</b> {text(now, "h")}</span><span><i class="mom-k a" /><b>{A}</b> {text(now, "a")}</span></p>
      <p class="note">Una barra al minuto, dalla parte di chi spinge di più: più è alta, più è netta la differenza. Tiro 1, in porta 2, angolo 1, {attacks ? "attacco pericoloso 1 (palla negli ultimi 30 metri), " : ""}possesso fino a 1, con una parte dei 3 minuti prima.{" "}
        {!attacks && "Per questo campionato gli attacchi pericolosi non ci sono. "}Dice chi spinge, non chi segnerà. Tocca una barra per i numeri.</p>
    </section>
  );
}

function Mark({ e, x, y, team }: { e: LiveEvent; x: number; y: number; team: string }) {
  const t = <title>{`${e.k === "g" ? "Gol" : "Rosso"} ${e.min} ${team}`}</title>;
  return e.k === "g" ? <circle class="mom-goal" cx={x} cy={y} r={5}>{t}</circle> : <rect class="mom-red" x={x - 3.5} y={y - 5} width={7} height={10} rx={1}>{t}</rect>;
}

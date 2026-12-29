// Andamento, sotto i totali: calendario, disciplina, obiettivi, saldo e giorno per giorno. Solo trade reali (i simulati sono esclusi).
import { useMemo, useState } from "preact/hooks";
import { byWeekday, capital, dailyRows, discipline, periods, type DayRow, type Tally, type TimeOf } from "../../data/control";
import { dayToIso, todayDay } from "../../data/dates";
import { getStore } from "../../data/store";
import type { Goals, Trade, TradeSettings } from "../../data/trades";
import { MonthCalendar } from "./MonthCalendar";
import { GoalsCard } from "./Goals";
import { BalanceForm } from "../components/BalanceForm";
import { useChartWidth } from "../components/charts";
import { Card, Pager, Seg, usePaged, usePref } from "../components/common";
import { href } from "../router";

const eur = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2).replace(".", ",")} €`;
const money = (v: number) => `${v.toFixed(2).replace(".", ",")} €`;
const pct = (a: number, b: number) => (b ? `${a < 0 ? "−" : ""}${Math.abs(Math.round((100 * a) / b))}%` : "—");
const pc1 = (v: number) => `${v < 0 ? "−" : ""}${Math.abs(v).toFixed(1).replace(".", ",")}%`;
const dmy = (d: string) => d.split("-").reverse().join("/");
const WD = ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"];
const wdShort = (d: string) => ["dom", "lun", "mar", "mer", "gio", "ven", "sab"][new Date(`${d}T12:00:00Z`).getUTCDay()];

type Range = "30" | "90" | "all";

export function ControlRoom({ list, set, onSettings, goals, onGoals }: {
  list: Trade[]; set: TradeSettings; onSettings: (v: TradeSettings) => Promise<void>; goals: Goals; onGoals: (g: Goals) => Promise<void>;
}) {
  const [editBal, setEditBal] = useState(false);
  const since = set.from ? ` dal ${set.from.split("-").reverse().join("/")}` : "";
  const store = getStore();
  // ordine nella giornata: calcio d'inizio della partita collegata, altrimenti il momento in cui il trade è stato inserito
  const timeOf: TimeOf = (t) => (t.mid ? store.byId.get(t.mid)?.ko : null) ?? Math.floor(t.id / 60000);
  const today = dayToIso(todayDay());
  const days = useMemo(() => dailyRows(list, set, timeOf), [list, set]);
  const dis = useMemo(() => discipline(list, set, timeOf), [list, set]);
  const per = periods(list, today), wd = byWeekday(list), cap = capital(list, set);
  const [range, setRange] = usePref<Range>("control.range", "30");
  const from = range === "all" ? "" : dayToIso(todayDay() - Number(range) + 1);
  const shown = days.filter((d) => d.d >= from);
  const closedDays = shown.filter((d) => d.closed > 0);
  const green = closedDays.filter((d) => d.pl > 0).length;
  const best = closedDays.reduce<DayRow | null>((b, d) => (!b || d.pl > b.pl ? d : b), null);
  const worst = closedDays.reduce<DayRow | null>((b, d) => (!b || d.pl < b.pl ? d : b), null);
  const plRange = closedDays.reduce((s, d) => s + d.pl, 0);
  return (
    <>
      <MonthCalendar days={days} today={today} />

      <Card title="Disciplina" tour="discipline">
        <div class="tiles">
          <DisTile neutral t={dis.afterLoss} label="trade aperti subito dopo una perdita (stesso giorno)" />
          <DisTile neutral t={dis.afterLossUp} label="di questi con rischio più alto del trade precedente" />
          <DisTile t={dis.others} label="tutti gli altri trade" />
          <div class="tile"><b class={dis.overLimitDays ? "neg" : "pos"}>{dis.overLimitDays}</b><span>giorni oltre il limite di perdita{dis.overLimitDays ? ` (${eur(dis.overLimitPL)} in totale)` : ""}</span></div>
          <div class="tile"><b>{dis.busyDays}</b><span>giorni con {dis.busyFrom} o più trade{dis.busyDays ? ` (${eur(dis.busyPL)}; gli altri giorni ${eur(dis.calmPL)})` : ""}</span></div>
          <div class="tile"><b class={dis.streakNow.kind === "lost" ? "neg" : dis.streakNow.kind === "won" ? "pos" : ""}>{dis.streakNow.n ? `${dis.streakNow.n} ${dis.streakNow.kind === "lost" ? (dis.streakNow.n === 1 ? "perso" : "persi") : (dis.streakNow.n === 1 ? "vinto" : "vinti")}` : "—"}</b><span>serie in corso (record: {dis.maxLoseStreak} persi, {dis.maxWinStreak} vinti di fila)</span></div>
        </div>
        <p class="note">«Dopo una perdita»: trade aperti subito dopo un trade perso, nello stesso giorno. Se rendono meno degli altri, è il segnale del revenge trade.</p>
        {dis.planKept.closed + dis.planBroken.closed > 0 ? <>
          <h3 class="sub-h">Piano di uscita</h3>
          <div class="tiles">
            <DisTile t={dis.planKept} label="con il piano seguito" />
            <DisTile t={dis.planBroken} label="con il piano non seguito" />
            <DisTile neutral t={dis.noPlan} label="senza piano" />
          </div>
          <p class="note">Guarda il rendimento in percentuale, non gli euro: i gruppi hanno un numero diverso di trade. Con meno di 20 trade per gruppo, la differenza può essere solo fortuna.</p>
        </> : <p class="note">Scrivi obiettivo, stop e minuto massimo in «Nuovo trade»: qui vedrai come vanno i trade in cui segui il piano e quelli in cui non lo segui.</p>}
      </Card>

      <div data-tour="goals"><GoalsCard list={list} set={set} goals={goals} today={today} timeOf={timeOf} onSave={onGoals} /></div>

      <Card id="cr-balance" title="Saldo" right={!editBal ? <button type="button" class="btn" onClick={() => setEditBal(true)}>Modifica saldo di partenza</button> : undefined}>
        <div class="tiles" style="margin:0">
          <div class="tile accent"><b>{money(cap.now)}</b><span>saldo attuale (partenza {money(set.cap)}{since})</span></div>
          <div class="tile"><b>{money(cap.peak)}</b><span>massimo raggiunto</span></div>
          <div class="tile"><b class={cap.fromPeak < 0 ? "neg" : "pos"}>{cap.fromPeak < 0 ? eur(cap.fromPeak) : "al massimo"}</b><span>distanza dal massimo</span></div>
          <div class="tile"><b class={cap.now >= set.cap ? "pos" : "neg"}>{eur(cap.now - set.cap)}</b><span>dalla partenza ({pct(cap.now - set.cap, set.cap)})</span></div>
        </div>
        {editBal && <div style="margin-top:12px"><BalanceForm value={set} onCancel={() => setEditBal(false)} onSave={async (v) => { await onSettings(v); setEditBal(false); }} /></div>}
        <p class="note">Solo trade reali (i simulati sono esclusi){set.from ? `, dal ${set.from.split("-").reverse().join("/")} in poi: i trade precedenti restano nello storico e nelle statistiche ma non contano per il saldo` : ""}.</p>
      </Card>

      <details class="more-sec">
        <summary>Giorno per giorno, settimana e mese</summary>
      <Card title="Andamento giornaliero" tour="daily" right={<Seg<Range> label="Periodo" value={range} onChange={setRange} options={[["30", "30 giorni"], ["90", "90 giorni"], ["all", "Tutto"]]} />}>
        {closedDays.length ? <>
          <DailyChart days={closedDays} />
          <div class="tiles" style="margin-top:12px">
            <div class="tile"><b class={plRange >= 0 ? "pos" : "neg"}>{eur(plRange)}</b><span>risultato nel periodo</span></div>
            <div class="tile"><b>{pct(green, closedDays.length)}</b><span>giorni in attivo ({green} su {closedDays.length})</span></div>
            <div class="tile"><b class={plRange >= 0 ? "pos" : "neg"}>{eur(plRange / closedDays.length)}</b><span>media per giorno di trading</span></div>
            <div class="tile"><b>{(shown.reduce((s, d) => s + d.n, 0) / shown.length).toFixed(1).replace(".", ",")}</b><span>trade medi al giorno</span></div>
            {best && <div class="tile"><b class="pos">{eur(best.pl)}</b><span>giorno migliore ({dmy(best.d)})</span></div>}
            {worst && <div class="tile"><b class={worst.pl < 0 ? "neg" : ""}>{eur(worst.pl)}</b><span>giorno peggiore ({dmy(worst.d)})</span></div>}
          </div>
        </> : <p class="muted">Nessun trade chiuso in questo periodo.</p>}
      </Card>

      <DaysTable days={[...shown].reverse()} />

      <div class="grid2">
        <Card title="Settimana, mese, anno">
          <div class="tw"><table class="t">
            <thead><tr><th class="l">Periodo</th><th>Trade</th><th>Vinti</th><th>P/L</th><th>Rendimento</th></tr></thead>
            <tbody>{([["Questa settimana", per.week], ["Questo mese", per.month], ["Quest'anno", per.year]] as [string, Tally][]).map(([l, x]) => (
              <tr key={l}><td class="l">{l}</td><td>{x.n}</td><td>{pct(x.won, x.closed)}</td><td class={x.pl >= 0 ? "pos" : "neg"}>{eur(x.pl)}</td><td>{x.risk ? pc1((100 * x.pl) / x.risk) : "—"}</td></tr>
            ))}</tbody>
          </table></div>
        </Card>
        <Card title="Per giorno della settimana">
          <div class="tw"><table class="t">
            <thead><tr><th class="l">Giorno</th><th>Trade</th><th>Vinti</th><th>P/L</th></tr></thead>
            <tbody>{wd.map((x, i) => (
              <tr key={i}><td class="l">{WD[i]}</td><td>{x.n || "—"}</td><td>{pct(x.won, x.closed)}</td><td class={x.n ? (x.pl >= 0 ? "pos" : "neg") : "muted"}>{x.n ? eur(x.pl) : "—"}</td></tr>
            ))}</tbody>
          </table></div>
        </Card>
      </div>
      </details>
    </>
  );
}

/** neutral: trade che la disciplina sconsiglia. Un risultato positivo non va premiato con il verde: si legge il rendimento. */
function DisTile({ t, label, neutral }: { t: Tally; label: string; neutral?: boolean }) {
  return (
    <div class="tile"><b class={t.closed && !neutral ? (t.pl >= 0 ? "pos" : "neg") : ""}>{t.closed ? eur(t.pl) : "—"}</b>
      <span>{t.closed} {label}{t.closed ? ` · vinti ${pct(t.won, t.closed)}${t.risk ? ` · rendimento ${pc1((100 * t.pl) / t.risk)}` : ""}` : ""}</span></div>
  );
}

/** Barre del risultato di ogni giorno di trading (verde in attivo, rosso in perdita). */
function DailyChart({ days }: { days: DayRow[] }) {
  const [box, W] = useChartWidth(1200);
  const H = 190, m = { l: 54, r: 8, t: 20, b: 36 }, iw = W - m.l - m.r, ih = H - m.t - m.b;
  const hi = Math.max(0, ...days.map((d) => d.pl)), lo = Math.min(0, ...days.map((d) => d.pl)), span = hi - lo || 1;
  const Y = (v: number) => m.t + ((hi - v) / span) * ih, bw = iw / days.length;
  const w = Math.min(56, Math.max(1.5, bw * 0.7)), cx = (i: number) => m.l + i * bw + bw / 2; // pochi giorni: barre non larghissime
  const dayMonth = (d: string) => dmy(d).slice(0, 5);
  return (
    <div ref={box} class="chart-box">
      <svg class="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Risultato per giorno, ${days.length} giorni`}>
        {[hi, lo].map((v, i) => <g key={i}><line x1={m.l} x2={W - m.r} y1={Y(v)} y2={Y(v)} class="grid" /><text x={m.l - 6} y={Y(v) + 4} text-anchor="end" class="tick">{v.toFixed(span < 20 ? 2 : 0).replace(".", ",")} €</text></g>)}
        <line x1={m.l} x2={W - m.r} y1={Y(0)} y2={Y(0)} class="axis" />
        {days.map((d, i) => (
          <a key={d.d} href={href(["registro"], { giorno: d.d })}>
            <rect x={cx(i) - w / 2} width={w} y={Math.min(Y(d.pl), Y(0))} height={Math.max(1, Math.abs(Y(d.pl) - Y(0)))} rx={1} class={`day-bar ${d.pl >= 0 ? "up" : "down"}${d.overLimit ? " over" : ""}`}>
              <title>{`${dmy(d.d)}: ${eur(d.pl)} · ${d.n} trade${d.overLimit ? " · oltre il limite" : ""}`}</title>
            </rect>
            {bw >= 60 && <text x={cx(i)} y={d.pl >= 0 ? Y(d.pl) - 5 : Y(d.pl) + 13} text-anchor="middle" class="val">{eur(d.pl)}</text>}
          </a>
        ))}
        {bw >= 40 ? days.map((d, i) => <text key={d.d} x={cx(i)} y={H - 5} text-anchor="middle" class="tick">{dayMonth(d.d)}</text>) : <>
          <text x={m.l} y={H - 5} class="tick">{dmy(days[0].d)}</text>
          <text x={W - m.r} y={H - 5} text-anchor="end" class="tick">{dmy(days[days.length - 1].d)}</text>
        </>}
      </svg>
      <p class="note" style="margin:4px 0 0">Tocca una barra per vedere i trade di quel giorno. Bordo evidenziato = giorno oltre il limite di perdita.</p>
    </div>
  );
}

function DaysTable({ days }: { days: DayRow[] }) {
  const pg = usePaged(days, 10, String(days.length));
  if (!days.length) return null;
  return (
    <Card flush title="Giorno per giorno">
      <div class="tw"><table class="t">
        <thead><tr><th class="l">Giorno</th><th>Trade</th><th>Vinti</th><th>Persi</th><th>P/L</th><th>Cumulato</th><th class="l">Segnali</th><th></th></tr></thead>
        <tbody>{pg.slice.map((d) => (
          <tr key={d.d} class={d.overLimit ? "over" : ""}>
            <td class="l">{wdShort(d.d)} {dmy(d.d)}</td><td>{d.n}</td><td>{d.won}</td><td>{d.lost}</td>
            <td class={d.closed ? (d.pl >= 0 ? "pos" : "neg") : "muted"}><b>{d.closed ? eur(d.pl) : "aperti"}</b></td>
            <td class={d.cum >= 0 ? "pos" : "neg"}>{eur(d.cum)}</td>
            <td class="l signals">{d.overLimit && <span class="sig stop">oltre il limite</span>}{d.afterLoss > 0 && <span class="sig warn">{d.afterLoss} dopo una perdita{d.afterLossUp ? `, ${d.afterLossUp} con rischio più alto` : ""}</span>}</td>
            <td><a class="mini-btn" href={href(["registro"], { giorno: d.d })}>vedi</a></td>
          </tr>
        ))}</tbody>
      </table></div>
      <Pager page={pg.page} pages={pg.pages} total={days.length} size={10} onPage={pg.setPage} label="giorni" />
    </Card>
  );
}

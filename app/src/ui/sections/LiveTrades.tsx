// I trade aperti fuori dal registro (1.38): in cima a Partite e dentro la diretta, con la chiusura registrata da lì.
import { useMemo, useState } from "preact/hooks";
import { dayToIso, todayDay } from "../../data/dates";
import { finalScore, inLiveWindow, liveClock, type LiveFile, type LiveRow } from "../../data/live";
import type { Trade } from "../../data/personal";
import { exitPL, hasPlan, planLine, planToAnswer } from "../../data/plan";
import { getStore, teamName } from "../../data/store";
import { fullOutcomes, marketLabel, netError } from "../../data/trades";
import { played, type Match } from "../../data/types";
import { canJudge, type PreGoals } from "../../stats/implied";
import { ahead, chancesAt, decided, type LiveAt } from "../../stats/liveMarkets";
import { closeStake, entryMinute, expected, planAlarms } from "../../stats/signals";
import { Strip } from "./LiveMarket";
import { Card, DecimalInput, fmtOdd, fmtPct } from "../components/common";
import { isOpen, useMyTrades } from "../components/useMyTrades";
import { OldOdd, useLiveOdd } from "../components/useLiveOdd";
import { href } from "../router";

const eur = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(2).replace(".", ",")} €`;
const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(Math.round(v * 100))}%`;
const line = (t: Trade) => `${t.side === "lay" ? "Lay" : "Back"} ${marketLabel(t.mkey, t.mk)} a ${fmtOdd(t.q)}`;

/** Trade aperti di oggi, o di una partita in corso: un tocco e sei su "Uscire adesso?". */
export function OpenNow({ file }: { file: LiveFile | null }) {
  const { snap } = useMyTrades();
  const s = getStore(), today = dayToIso(todayDay());
  const list = (snap?.list ?? []).filter((t) => {
    const m = t.mid ? s.byId.get(t.mid) : undefined;
    return isOpen(t) && (t.d === today || (!!m && !played(m) && inLiveWindow(m.ko)));
  }).sort((a, b) => a.id - b.id);
  if (!list.length) return null;
  return (
    <Card title={list.length === 1 ? "Il tuo trade aperto" : `I tuoi trade aperti (${list.length})`}>
      <div class="wl">{list.map((t) => {
        const m = t.mid ? s.byId.get(t.mid) : undefined, row = m ? file?.m[String(m.id)] : undefined;
        const over = !!m && (played(m) || row?.st === "post" || !!finalScore(file, m.id));
        const state = over ? "Finita: segna com'è andata" : row?.st === "in" ? `${liveClock(row)} · ${row.h}–${row.a}` : "";
        return (
          <a key={t.id} class="wl-row ot-row" href={over || !m ? "#/registro" : href(["partita", m.id], { tab: "minuti" })}>
            <span class="wl-m">{m ? `${teamName(m.h)} – ${teamName(m.a)}` : t.m}</span>
            <span class="ot-what">{line(t)} · {Number(t.s).toFixed(2).replace(".", ",")} €{t.sim ? " · simulato" : ""}</span>
            {state && <span class="ot-live">{state}</span>}
          </a>
        );
      })}</div>
    </Card>
  );
}

/** Un trade aperto su questa partita: piano, allarmi, quanto puntare per chiudere, e la chiusura nel registro. */
function OpenTrade({ t, g, st, minute, live, m, onClose }: { t: Trade; g: PreGoals | null; st: LiveAt; minute: number; live: LiveRow; m: Match; onClose: (now: Trade, before: Trade) => Promise<void> }) {
  // si esce dal lato opposto: la stessa quota scritta in "Entrare adesso?" vale anche qui
  const { q: now, set: setNowRaw, old } = useLiveOdd(m.id, t.mkey ?? t.mk, t.side === "lay" ? "back" : "lay", live, minute);
  const [ask, setAsk] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const setNow = (v: number | null) => { setNowRaw(v); setAsk(false); };
  const pr = g && t.mkey ? chancesAt(g, st)(t.mkey) : null;
  const entered = t.em ?? entryMinute(Math.floor(t.id / 60000), m.ko);
  const alarms = planAlarms(t, now, minute, live, entered === null ? null : Math.max(entered, 1), { h: teamName(m.h), a: teamName(m.a) });
  const rule = alarms.some((x) => x.k === "target" || x.k === "stop" || x.k === "minute");
  const stake = now ? closeStake(t, now) : null, raw = now ? exitPL(t, now) : null, pl = raw === null ? null : Math.round(raw * 100) / 100 + 0;
  const ev = pr !== null && now && now > 1 ? expected(t.side, now, pr, t.comm ?? 5) : null;
  const close = async () => {
    setBusy(true); setErr("");
    const note = `Chiuso a ${fmtOdd(now)} al ${minute}'`;
    try { await onClose({ ...t, res: "exit", exitpl: pl, n: t.n ? `${t.n} · ${note}` : note }, t); }
    catch (e) { setErr(netError((e as Error).message)); setBusy(false); }
  };
  return (
    <div class="lv-trade">
      <div class="row"><b>{line(t)}</b><span class="muted">{Number(t.s).toFixed(2).replace(".", ",")} €{t.sim ? " · simulato" : ""}</span></div>
      <p class="muted lv-plan">{hasPlan(t) ? `Piano: ${planLine(t.plan!)}` : "Nessun piano di uscita scritto."}</p>
      <div class="lv-now">
        <label class="lv-now-q"><span>Quota di adesso</span><DecimalInput class="input" value={now} onValue={setNow} placeholder="es. 3,00" /></label>
        {stake !== null && pl !== null && <p class="lv-out"><b class={pl >= 0 ? "pos" : "neg"}>{eur(pl)}</b><span>se chiudi con un {t.side === "lay" ? "back" : "lay"} di {stake.toFixed(2).replace(".", ",")} € a {fmtOdd(now)}</span></p>}
      </div>
      <OldOdd o={old} onUse={setNow} />
      {alarms.length > 0 && <ul class="lv-alarms">{alarms.map((x, i) => <li key={i} class={x.k}>{x.text}</li>)}</ul>}
      {rule && <p class="lv-plan-first">Il piano l'hai scritto a mente fredda: di solito conviene seguirlo.</p>}
      {pr !== null && <p class="lv-say">{marketLabel(t.mkey, t.mk)} adesso: <b>{fmtPct(pr * 100)}</b>, quota equa {fmtOdd(1 / pr)}.{ev !== null && <> Entrando ora a {fmtOdd(now)} la resa sarebbe {signed(ev)}{ev <= 0 ? ": restare dentro non ha margine." : "."}</>}</p>}
      {g && t.mkey && pr !== null && !decided(pr) && canJudge(g.src, t.mkey) && <Moves t={t} g={g} st={st} H={teamName(m.h)} A={teamName(m.a)} />}
      {pl !== null && (ask
        ? <div class="lv-close" role="group" aria-label="Conferma la chiusura">
            <p><b>Hai già chiuso sull'exchange?</b> Nel registro scrivo {eur(pl)}.</p>
            <button type="button" class="btn primary" disabled={busy} onClick={close}>Sì, registra {eur(pl)}</button>
            <button type="button" class="btn" disabled={busy} onClick={() => setAsk(false)}>Non ancora</button>
          </div>
        : <button type="button" class="btn" onClick={() => setAsk(true)}>Ho chiuso: registra</button>)}
      {err && <p class="form-err" role="alert">Non salvato: {err}</p>}
    </div>
  );
}

/** Quanto varrebbe la chiusura più avanti, alla quota equa: se il punteggio resta quello e se segna l'una o l'altra. */
function Moves({ t, g, st, H, A }: { t: Trade; g: PreGoals; st: LiveAt; H: string; A: string }) {
  const x = useMemo(() => ahead(t.mkey!, g, st), [t.mkey, g, st.min, st.h, st.a, st.second]);
  const worth = (p: number) => { const f = fullOutcomes(t); return decided(p) ? ((p > 0.5) === (t.side === "back") ? f.win : f.loss) : exitPL(t, 1 / p) ?? 0; };
  const cell = (top: string, p: number) => { const v = worth(p); return { top, big: eur(v), cls: v >= 0 ? "pos" : "neg" }; };
  return (
    <div class="lv-moves">
      <h4>Se chiudi più avanti <span class="muted">(circa, alla quota equa)</span></h4>
      {x.stay.length > 0 && <Strip label={`Se resta ${st.h}–${st.a}`} cells={x.stay.map((s) => cell(`${s.t}'`, s.p))} />}
      <Strip label="Se segna adesso" cells={x.goal.map((s) => cell(s.side === "h" ? H : A, s.p))} />
    </div>
  );
}

/** "Uscire adesso?": i trade aperti su questa partita e quelli appena chiusi da qui (con Annulla e la domanda sul piano). */
export function LiveTrades({ m, g, st, minute, live }: { m: Match; g: PreGoals | null; st: LiveAt; minute: number; live: LiveRow }) {
  const { snap, save } = useMyTrades();
  const [done, setDone] = useState<{ now: Trade; before: Trade }[]>([]);
  const [err, setErr] = useState("");
  const open = openOn(snap?.list, m.id);
  if (!open.length && !done.length) return null;
  const close = async (now: Trade, before: Trade) => { const v = await save(now); setDone((l) => [...l, { now: v, before }]); };
  const run = (f: () => Promise<void>) => { setErr(""); f().catch((e) => setErr(netError((e as Error).message))); };
  const undo = ({ now, before }: { now: Trade; before: Trade }) => run(async () => { await save({ ...before, upd: now.upd }); setDone((l) => l.filter((x) => x.now.id !== now.id)); });
  const kept = (x: { now: Trade; before: Trade }, k: 0 | 1) => run(async () => { const v = await save({ ...x.now, kept: k }); setDone((l) => l.map((y) => (y.now.id === v.id ? { ...y, now: v } : y))); });
  return (
    <div class="lv-sig lv-exit">
      {open.length > 0 && <h3 class="lv-h">Uscire adesso?</h3>}
      {open.map((t) => <OpenTrade key={t.id} t={t} g={g} st={st} minute={minute} live={live} m={m} onClose={close} />)}
      {done.map((x) => (
        <div class="lv-trade lv-done" key={x.now.id} role="status">
          <p><b>Registrato: {line(x.now)}, {eur(Number(x.now.exitpl))}.</b> Se l'importo sull'exchange è diverso, correggilo nel <a href="#/registro">registro</a>.</p>
          {planToAnswer(x.now) && <div class="row"><span>Hai seguito il piano?</span><button type="button" class="btn" onClick={() => kept(x, 1)}>Sì, seguito</button><button type="button" class="btn" onClick={() => kept(x, 0)}>No</button></div>}
          <button type="button" class="link-btn" onClick={() => undo(x)}>Annulla la chiusura</button>
        </div>
      ))}
      {err && <p class="form-err" role="alert">Non salvato: {err}</p>}
    </div>
  );
}
export const openOn = (list: Trade[] | undefined, mid: number) => (list ?? []).filter((t) => t.mid === mid && isOpen(t));

// I trade aperti fuori dal registro (1.38): in cima a Partite e dentro la diretta, con la chiusura registrata da lì.
import { useState } from "preact/hooks";
import { dayToIso, todayDay } from "../../data/dates";
import { inLiveWindow, liveClock, type LiveFile, type LiveRow } from "../../data/live";
import type { Trade } from "../../data/personal";
import { exitPL, hasPlan, planLine, planToAnswer } from "../../data/plan";
import { getStore, teamName } from "../../data/store";
import { marketLabel, netError } from "../../data/trades";
import { played, type Match } from "../../data/types";
import type { LiveProb } from "../../stats/live";
import { closeStake, entryMinute, expected, marketProb, planAlarms } from "../../stats/signals";
import { Card, DecimalInput, fmtOdd, fmtPct } from "../components/common";
import { isOpen, useMyTrades } from "../components/useMyTrades";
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
        const over = !!m && (played(m) || row?.st === "post");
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
function OpenTrade({ t, p, minute, live, m, onClose }: { t: Trade; p: LiveProb | null; minute: number; live: LiveRow; m: Match; onClose: (now: Trade, before: Trade) => Promise<void> }) {
  const [now, setNowRaw] = useState<number | null>(null);
  const [ask, setAsk] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const setNow = (v: number | null) => { setNowRaw(v); setAsk(false); };
  const pr = p ? marketProb(t.mkey, p) : null;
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
      <div class="row"><b>{line(t)}</b><span class="muted">puntata {Number(t.s).toFixed(2).replace(".", ",")} €{t.sim ? " · simulato" : ""}</span></div>
      {hasPlan(t) ? <p class="muted">Il tuo piano: {planLine(t.plan!)}</p> : <p class="muted">Nessun piano di uscita scritto per questo trade.</p>}
      <label class="lv-now-q"><span>Quota di adesso sull'exchange</span><DecimalInput class="input" value={now} onValue={setNow} placeholder="es. 3,00" /></label>
      {stake !== null && pl !== null && <p class="lv-say">Per chiudere: <b>{t.side === "lay" ? "back" : "lay"} di {stake.toFixed(2).replace(".", ",")} €</b> a {fmtOdd(now)}. Risultato su tutti gli esiti: <b class={pl >= 0 ? "pos" : "neg"}>{eur(pl)}</b>{pl > 0 ? " (commissione tolta)" : ""}.</p>}
      {alarms.length > 0 && <ul class="lv-alarms">{alarms.map((x, i) => <li key={i} class={x.k}>{x.text}</li>)}</ul>}
      {rule && <p class="lv-plan-first">Il piano l'hai scritto prima di entrare, a mente fredda: di solito conviene seguirlo, anche se la stima dice altro.</p>}
      {pr !== null && <p class="lv-say">Stima adesso: {fmtPct(pr * 100)}, quota equa {fmtOdd(1 / pr)}.{ev !== null && <> Se entrassi adesso a {fmtOdd(now)}, la resa attesa sarebbe {signed(ev)}{ev <= 0 ? ": restare dentro non ha margine." : "."}</>}</p>}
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

/** "Uscire adesso?": i trade aperti su questa partita e quelli appena chiusi da qui (con Annulla e la domanda sul piano). */
export function LiveTrades({ m, p, minute, live }: { m: Match; p: LiveProb | null; minute: number; live: LiveRow }) {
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
      {open.map((t) => <OpenTrade key={t.id} t={t} p={p} minute={minute} live={live} m={m} onClose={close} />)}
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

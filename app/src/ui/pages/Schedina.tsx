// Schedina come sui bookmaker: una riga per partita (giocata semplice o combo), solo puntate a favore.
// Le quote le inserisce chi gioca: l'app mette solo la probabilità stimata dai dati (testi: docs/TONO.md).
import "../markets.css";
import { useMemo, useState } from "preact/hooks";
import { dateShort } from "../../data/dates";
import { addManual, clearLegs, MAX_EVENTS, MAX_WIN, removeLeg, removePick, report, updateLeg, useLegs, type SchedinaLeg } from "../../data/schedina";
import { matchById } from "../../data/store";
import { market } from "../../stats/markets";
import { oneIn, outcome, type LegCheck, type LegStats } from "../../stats/schedina";
import { Card, DecimalInput, fmtOdd, usePref, useStore } from "../components/common";
import { href } from "../router";

const pct = (x: number | null) => (x === null ? "—" : x > 0 && x < 0.01 ? "<1%" : `${Math.round(x * 100)}%`);
const signedPct = (x: number) => { const r = Math.round(x * 100); return r === 0 ? "0%" : `${r < 0 ? "−" : "+"}${Math.abs(r)}%`; };
const eur = (x: number) => `${x < 0 ? "−" : ""}${Math.abs(x).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

export function Schedina() {
  useStore();
  const legs = useLegs();
  const [stake, setStake] = usePref<number>("schedinaStake", 5);
  const st = stake > 0 ? stake : 0;
  const r = useMemo(() => report(legs, st), [legs, st]);
  const c = r.a.combo, notes = r.notes;
  const order = useMemo(() => legs.map((_, i) => i).sort((a, b) => (legs[a].d ?? 1e9) - (legs[b].d ?? 1e9)), [legs]);
  const win = c.odd ? st * c.odd : null;

  return (
    <>
      <div class="page-head"><h1>Schedina</h1><span class="sub">Probabilità di vincita stimata dai dati, con le tue quote</span></div>
      <Card title={`Eventi${legs.length ? ` (${legs.length})` : ""}`} tour="legs" right={legs.length ? <button type="button" class="btn" onClick={() => { if (confirm("Svuotare la schedina?")) clearLegs(); }}>Svuota</button> : undefined}>
        <p class="sch-rule">Una riga per partita, solo puntate a favore. Più giocate sulla stessa partita formano una <b>combo</b>.</p>
        {legs.length ? (
          <ul class="legs">{order.map((i) => <LegRow key={legs[i].id} l={legs[i]} p={r.ps[i]} check={r.a.legs[i]} stats={r.stats[i]} weak={r.a.weak === i} />)}</ul>
        ) : (
          <p class="empty">Schedina vuota. Apri una partita e tocca <b>+</b> su una giocata, oppure aggiungila a mano.<br /><a class="btn" href="#/">Vai alle partite</a></p>
        )}
        {legs.length < MAX_EVENTS ? <ManualAdd /> : <p class="note">Massimo {MAX_EVENTS} partite, come sui bookmaker.</p>}
      </Card>

      {legs.length > 0 && (
        <Card title="Riepilogo" tour="conto">
          <div class="tiles sch-tiles">
            <div class="tile accent"><b>{pct(c.p)}</b><span>probabilità di vincita{c.p ? ` · ${oneIn(c.p)}` : ""}</span></div>
            <div class="tile"><b>{fmtOdd(c.odd)}</b><span>quota totale</span></div>
            <div class="tile"><b>{fmtOdd(c.fair)}</b><span>quota equa</span></div>
            <div class={`tile${c.ev === null || Math.round(c.ev * 100) === 0 ? "" : c.ev > 0 ? " pos" : " neg"}`}><b>{c.ev === null ? "—" : signedPct(c.ev)}</b><span>value</span></div>
          </div>
          {c.dist && c.n > 1 && (
            <div class="sch-dist">
              <div class="sch-bar" role="img" aria-label={`Vincente ${pct(c.dist.all)}, persa per una partita ${pct(c.dist.one)}, persa per due o più ${pct(c.dist.more)}`}>
                <i class="a" style={`width:${c.dist.all * 100}%`} /><i class="o" style={`width:${c.dist.one * 100}%`} /><i class="m" style={`width:${c.dist.more * 100}%`} />
              </div>
              <div class="sch-leg"><span><i class="a" />Vincente: <b>{pct(c.dist.all)}</b></span><span><i class="o" />Persa per 1: <b>{pct(c.dist.one)}</b></span><span><i class="m" />Persa per 2+: <b>{pct(c.dist.more)}</b></span></div>
            </div>
          )}
          <div class="sch-stake">
            <label>Puntata<DecimalInput class="input" value={stake} onValue={(x) => setStake(x === null ? 0 : Math.max(0, Math.min(100000, x)))} aria-label="Puntata in euro" /></label>
            <dl class="kv">
              <dt>Vincita potenziale</dt><dd>{win !== null ? eur(Math.min(win, MAX_WIN)) : "—"}</dd>
            </dl>
            {win !== null && win > MAX_WIN && <p class="sch-cap">Vincita limitata a {eur(MAX_WIN)}: è il massimo che pagano i bookmaker italiani (senza limite sarebbe {eur(win)}).</p>}
          </div>
          <ul class="sch-notes">{notes.map((n, i) => <li key={i} class={`n-${n.tone}`}>{n.text}</li>)}</ul>
          <p class="note sch-legal">Stime sui dati passati, non certezze. Gioco vietato ai minori di 18 anni, può causare dipendenza: Telefono Verde ISS <a href="tel:800558822">800 55 88 22</a>.</p>
        </Card>
      )}
    </>
  );
}

function LegRow({ l, p, check, stats, weak }: { l: SchedinaLeg; p: number | null; check: LegCheck; stats: LegStats | null; weak: boolean }) {
  const m = l.matchId ? matchById(l.matchId) : null;
  const res = m && l.evs.length ? outcome(l.evs, m) : null;
  const v = check.value, sn = stats ? stats.home.n + stats.away.n : 0;
  const combo = l.evs.length > 1;
  const what = l.src === "manuale" ? l.label : `${l.label} · ${l.evs.map((e) => market(e)?.label ?? e).join(" + ")}`;
  return (
    <li class={`leg${weak ? " weak" : ""}${combo ? " combo" : ""}`}>
      <div class="leg-what">
        {m ? <a href={href(["partita", m.id])}>{l.label}</a> : <span>{l.label}</span>}
        <span class="muted">{l.d !== null ? dateShort(l.d) : "manuale"}{m && m.fh !== null ? ` · finita ${m.fh}–${m.fa}` : ""}</span>
      </div>
      <div class="leg-pick">
        {combo && <span class="slip-tag">Combo</span>}
        {l.src === "manuale" ? null : combo
          ? l.evs.map((e) => <span class="pick-chip" key={e}>{market(e)?.label ?? e}<button type="button" aria-label={`Togli ${market(e)?.label ?? e} dalla combo`} onClick={() => removePick(l.id, e)}>×</button></span>)
          : <b>{market(l.evs[0])?.label ?? l.evs[0]}</b>}
        {res !== null && <span class={`leg-res ${res ? "ok" : "ko"}`}>{res ? "vinta" : "persa"}</span>}
      </div>
      <label class="leg-p"><span>Prob.</span>{l.src === "modello" ? <b title="Probabilità stimata dai dati">{pct(p)}</b>
        : <DecimalInput class="input slim" value={l.p === null ? null : Math.round(l.p * 1000) / 10} onValue={(x) => updateLeg(l.id, { p: x === null ? null : Math.min(100, Math.max(0, x)) / 100 })} aria-label="Probabilità in percentuale" placeholder="%" />}</label>
      <label class="leg-q"><span>{combo ? "Quota combo" : "Quota"}</span><DecimalInput class="input slim" value={l.odd} onValue={(x) => updateLeg(l.id, { odd: x !== null && x >= 1.01 ? x : null })} aria-label={`Quota per ${what}`} placeholder="inserisci" /></label>
      <button type="button" class="fx leg-x" aria-label={`Togli ${what}`} onClick={() => removeLeg(l.id)}>×</button>
      {(p !== null || weak) && (
        <div class="leg-more">
          {weak && <span class="leg-weak">Più a rischio</span>}
          {p !== null && p > 0 && <span>Quota equa <b>{fmtOdd(1 / p)}</b></span>}
          {v !== null && <span class={Math.round(v * 100) === 0 ? "" : v > 0 ? "pos" : "neg"} title="Probabilità × la tua quota − 1: sopra zero la tua quota paga più di quella equa">Value <b>{signedPct(v)}</b></span>}
          {stats && stats.p !== null && sn > 0 && <span title={`In stagione: casa in casa ${stats.home.hit} su ${stats.home.n}, ospite fuori ${stats.away.hit} su ${stats.away.n}`}>Stagione <b>{pct(stats.p)}</b></span>}
        </div>
      )}
    </li>
  );
}

function ManualAdd() {
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState(""), [p, setP] = useState<number | null>(null), [odd, setOdd] = useState<number | null>(null);
  if (!open) return <button type="button" class="btn" style="margin-top:10px" onClick={() => setOpen(true)}>+ Aggiungi a mano</button>;
  const ok = label.trim().length > 0 && (p === null || (p > 0 && p <= 100)) && (odd === null || odd >= 1.01);
  return (
    <form class="manual" onSubmit={(e) => {
      e.preventDefault();
      if (!ok) return;
      addManual(label.trim(), p === null ? null : p / 100, odd);
      setLabel(""); setP(null); setOdd(null); setOpen(false);
    }}>
      <label>Giocata<input class="input" value={label} maxLength={80} placeholder="Es. Roma – Lazio, 1X" onInput={(e) => setLabel((e.target as HTMLInputElement).value)} /></label>
      <label>Probabilità (%)<DecimalInput class="input" value={p} onValue={setP} placeholder="la tua stima" /></label>
      <label>Quota<DecimalInput class="input" value={odd} onValue={setOdd} placeholder="es. 1,85" /></label>
      <div class="manual-go"><button type="submit" class="btn primary" disabled={!ok}>Aggiungi</button><button type="button" class="btn" onClick={() => setOpen(false)}>Annulla</button></div>
    </form>
  );
}

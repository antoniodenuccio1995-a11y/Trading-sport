// Calcolatore di schedina: le scelte (dalla previsione delle partite o scritte a mano) e il conto del modello.
import { useMemo, useState } from "preact/hooks";
import { dateShort } from "../../data/dates";
import { addLeg, clearLegs, removeLeg, report, updateLeg, useLegs, type SchedinaLeg } from "../../data/schedina";
import { matchById } from "../../data/store";
import { oneIn, outcome, type LegCheck, type LegStats } from "../../stats/schedina";
import { Card, DecimalInput, fmtOdd, usePref, useStore } from "../components/common";
import { href } from "../router";

const pct = (x: number | null) => (x === null ? "—" : x > 0 && x < 0.01 ? "<1%" : `${Math.round(x * 100)}%`);
const signedPct = (x: number) => { const r = Math.round(x * 100); return r === 0 ? "0%" : `${r < 0 ? "−" : "+"}${Math.abs(r)}%`; };
const eur = (x: number) => `${x < 0 ? "−" : ""}${Math.abs(x).toFixed(2).replace(".", ",")} €`;

export function Schedina() {
  useStore();
  const legs = useLegs();
  const r = useMemo(() => report(legs), [legs]);
  const c = r.a.combo, notes = r.notes;
  const order = useMemo(() => legs.map((_, i) => i).sort((a, b) => (legs[a].d ?? 1e9) - (legs[b].d ?? 1e9)), [legs]);
  const [stake, setStake] = usePref<number>("schedinaStake", 5);
  const st = stake > 0 ? stake : 0;

  return (
    <>
      <div class="page-head"><h1>Schedina</h1><span class="sub">Quanto è probabile che entri tutta, secondo il modello</span></div>
      <Card title={`Le scelte${legs.length ? ` (${legs.length})` : ""}`} tour="legs" right={legs.length ? <button type="button" class="btn" onClick={() => { if (confirm("Svuotare la schedina?")) clearLegs(); }}>Svuota</button> : undefined}>
        {legs.length ? (
          <ul class="legs">{order.map((i) => <LegRow key={legs[i].id} l={legs[i]} check={r.a.legs[i]} stats={r.stats[i]} weak={r.a.weak === i} />)}</ul>
        ) : (
          <p class="empty">La schedina è vuota. Apri una partita e, nella <b>Previsione statistica</b>, tocca <b>+</b> accanto a 1, X, 2, Over…<br />Oppure aggiungi una scelta a mano qui sotto. <a href="#/">Vai alle partite</a></p>
        )}
        <ManualAdd />
      </Card>

      {legs.length > 0 && (
        <Card title="Il conto" tour="conto">
          <div class="tiles sch-tiles">
            <div class="tile accent"><b>{pct(c.p)}</b><span>entra tutta{c.p ? ` · ${oneIn(c.p)}` : ""}</span></div>
            <div class="tile"><b>{fmtOdd(c.fair)}</b><span>quota equa (modello)</span></div>
            <div class="tile"><b>{fmtOdd(c.odd)}</b><span>quota della schedina{c.implied ? ` · implicita ${pct(c.implied)}` : ""}</span></div>
            <div class="tile"><b>{c.ev === null ? "—" : signedPct(c.ev)}</b><span>valore atteso secondo il modello</span></div>
          </div>
          {c.dist && c.groups.length > 1 && (
            <div class="sch-dist">
              <div class="sch-bar" role="img" aria-label={`Tutte giuste ${pct(c.dist.all)}, una sbagliata ${pct(c.dist.one)}, due o più sbagliate ${pct(c.dist.more)}`}>
                <i class="a" style={`width:${c.dist.all * 100}%`} /><i class="o" style={`width:${c.dist.one * 100}%`} /><i class="m" style={`width:${c.dist.more * 100}%`} />
              </div>
              <div class="sch-leg"><span><i class="a" />Tutte giuste {pct(c.dist.all)}</span><span><i class="o" />Salta per una {pct(c.dist.one)}</span><span><i class="m" />Due o più sbagliate {pct(c.dist.more)}</span></div>
            </div>
          )}
          <div class="sch-stake">
            <label>Importo<DecimalInput class="input" value={stake} onValue={(x) => setStake(x === null ? 0 : Math.max(0, Math.min(100000, x)))} aria-label="Importo in euro" /></label>
            <dl class="kv">
              <dt>Se entra tutta</dt><dd>{c.odd ? eur(st * c.odd) : "—"}</dd>
              <dt>In media, secondo il modello</dt><dd>{c.odd && c.p !== null ? eur(st * c.p * c.odd) : "—"}</dd>
              {c.marginCost !== null && <><dt>Margini dei bookmaker</dt><dd>circa {pct(c.marginCost)} della vincita</dd></>}
            </dl>
          </div>
          <ul class="sch-notes">{notes.map((n, i) => <li key={i} class={`n-${n.tone}`}>{n.text}</li>)}</ul>
          <p class="note">Probabilità del modello di Poisson sui dati passati: è una lettura, non una previsione certa, e non è un invito a giocare. Le partite di una schedina non sono del tutto indipendenti (stessa giornata, stesso campionato). Il gioco può causare dipendenza.</p>
        </Card>
      )}
    </>
  );
}

function LegRow({ l, check, stats, weak }: { l: SchedinaLeg; check: LegCheck; stats: LegStats | null; weak: boolean }) {
  const m = l.matchId ? matchById(l.matchId) : null;
  const res = m && l.ev ? outcome(l.ev, m) : null;
  const v = check.value, sn = stats ? stats.home.n + stats.away.n : 0;
  return (
    <li class={`leg${weak ? " weak" : ""}`}>
      <div class="leg-what">
        {m ? <a href={href(["partita", m.id])}>{l.label}</a> : <span>{l.label}</span>}
        <span class="muted">{l.d !== null ? dateShort(l.d) : "scritta a mano"}{m && m.fh !== null ? ` · finita ${m.fh}–${m.fa}` : ""}</span>
      </div>
      <b class="leg-pick">{l.pick}{res !== null && <span class={`leg-res ${res ? "ok" : "ko"}`}>{res ? "uscita" : "non uscita"}</span>}</b>
      <label class="leg-p"><span>Prob.</span>{l.src === "modello" ? <b title="Probabilità del modello">{pct(l.p)}</b>
        : <DecimalInput class="input slim" value={l.p === null ? null : Math.round(l.p * 1000) / 10} onValue={(x) => updateLeg(l.id, { p: x === null ? null : Math.min(100, Math.max(0, x)) / 100 })} aria-label="Probabilità in percentuale" placeholder="%" />}</label>
      <label class="leg-q"><span>Quota</span><DecimalInput class="input slim" value={l.odd} onValue={(x) => updateLeg(l.id, { odd: x !== null && x >= 1.01 ? x : null })} aria-label={`Quota per ${l.pick || l.label}`} placeholder="—" /></label>
      <button type="button" class="fx leg-x" aria-label={`Togli ${l.pick ? `${l.pick} ` : ""}${l.label}`} onClick={() => removeLeg(l.id)}>×</button>
      {(l.p !== null || stats || weak) && (
        <div class="leg-more">
          {weak && <span class="leg-weak">Punto debole</span>}
          {l.p !== null && l.p > 0 && <span>Equa <b>{fmtOdd(1 / l.p)}</b></span>}
          {v !== null && <span class={Math.round(v * 100) === 0 ? "" : v > 0 ? "pos" : "neg"} title="Probabilità × quota − 1: sopra zero la quota offerta è più alta di quella equa del modello">Valore <b>{signedPct(v)}</b></span>}
          {stats && stats.p !== null && <span title={`Casa in casa ${stats.home.hit} su ${stats.home.n}, ospite fuori ${stats.away.hit} su ${stats.away.n}`}>In stagione <b>{pct(stats.p)}</b> <small class="muted">({stats.home.hit}/{stats.home.n} · {stats.away.hit}/{stats.away.n})</small></span>}
          {stats && stats.p === null && sn === 0 && <span class="muted">In stagione: ancora nessuna partita</span>}
          {weak && check.without.p !== null && <span>Senza: <b>{pct(check.without.p)}</b></span>}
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
      addLeg({ matchId: null, ev: null, label: label.trim(), pick: "", d: null, p: p === null ? null : p / 100, odd, margin: null, lh: null, la: null, src: "manuale" });
      setLabel(""); setP(null); setOdd(null); setOpen(false);
    }}>
      <label>Scelta<input class="input" value={label} maxLength={80} placeholder="Es. Roma – Lazio, 1X" onInput={(e) => setLabel((e.target as HTMLInputElement).value)} /></label>
      <label>Probabilità (%)<DecimalInput class="input" value={p} onValue={setP} placeholder="la tua stima" /></label>
      <label>Quota<DecimalInput class="input" value={odd} onValue={setOdd} placeholder="es. 1,85" /></label>
      <div class="manual-go"><button type="submit" class="btn primary" disabled={!ok}>Aggiungi</button><button type="button" class="btn" onClick={() => setOpen(false)}>Annulla</button></div>
    </form>
  );
}

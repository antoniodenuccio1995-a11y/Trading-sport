// Diretta (1.24): partita vera mentre si gioca. Dalla 1.38 la stima parte dalle quote prese prima del via, l'uscita viene
// prima dell'entrata e una quota "meglio della stima" non è un invito a entrare: nelle prove era in pari.
import type { ComponentChildren } from "preact";
import { useMemo, useState } from "preact/hooks";
import { isStale, liveClock, type LiveRow, type LiveStats } from "../../data/live";
import { teamName } from "../../data/store";
import type { Match } from "../../data/types";
import { goalsNote, type PreGoals } from "../../stats/implied";
import { liveAt } from "../../stats/liveMarkets";
import { useSituation } from "./LiveArchive";
import { LiveMarket } from "./LiveMarket";
import { LiveTrades, openOn } from "./LiveTrades";
import { Momentum } from "./Momentum";
import { Card } from "../components/common";
import { useMyTrades } from "../components/useMyTrades";

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });

function StatRow({ k, h, a, pct }: { k: string; h: number | null; a: number | null; pct?: boolean }) {
  if (h === null && a === null) return null;
  const f = (v: number | null) => (v === null ? "—" : pct ? `${Math.round(v)}%` : String(v));
  return <tr><td>{f(h)}</td><td class="l lv-sk">{k}</td><td>{f(a)}</td></tr>;
}

function Stats({ h, a, H, A }: { h: LiveStats; a: LiveStats; H: string; A: string }) {
  return (
    <div class="tw"><table class="t lv-t lv-st">
      <thead><tr><th>{H}</th><th class="l"></th><th>{A}</th></tr></thead>
      <tbody>
        <StatRow k="Tiri" h={h.sh} a={a.sh} /><StatRow k="In porta" h={h.sot} a={a.sot} />
        <StatRow k="Angoli" h={h.co} a={a.co} /><StatRow k="Possesso" h={h.poss} a={a.poss} pct /><StatRow k="Falli" h={h.fo} a={a.fo} />
      </tbody>
    </table></div>
  );
}

export function LiveSignals({ m, g, live, at, manual, children }: { m: Match; g: PreGoals | null; live: LiveRow; at: string | null; manual?: boolean; children?: ComponentChildren }) {
  const H = teamName(m.h), A = teamName(m.a);
  const now = useMemo(() => liveAt(live), [live]), minute = now.min, done = live.st === "post";
  const sit = useSituation(m, { min: minute, h: live.h, a: live.a }, "auto", !done);
  const inTrade = openOn(useMyTrades().snap?.list, m.id).length > 0;
  // null = scelta automatica: con un trade aperto "Entrare adesso?" resta chiuso
  const [openE, setOpenE] = useState<boolean | null>(null);
  const old = at ? isStale(at) : true;
  const reds = [live.rh && `${H} in ${11 - live.rh}`, live.ra && `${A} in ${11 - live.ra}`].filter(Boolean).join(", ");
  return (
    <Card title="In diretta" cid="partita.diretta">
      <div class={`lv-head ${live.st}`}>
        <span class="lv-clock">{liveClock(live)}</span>
        <span class="lv-sc"><span>{H}</span> <b>{live.h}–{live.a}</b> <span>{A}</span></span>
      </div>
      {manual
        ? <p class="note">Scritta da te, solo su questo telefono o computer. Fonte: tu.</p>
        : <p class="note">{at ? `Aggiornato alle ${hhmm(at)}, ogni minuto circa. Fonte: ESPN.` : "Fonte: ESPN."}{old && !done ? " I dati non arrivano da qualche minuto: controlla il risultato sull'exchange." : ""}</p>}
      {manual && children}
      {reds && <p class="lv-warn">Espulsione: {reds}. Le stime non ne tengono conto: per la squadra in dieci sono troppo alte.</p>}
      {!done && <LiveTrades m={m} g={g} st={now} minute={minute} live={live} />}
      {!manual && <Momentum id={m.id} live={live} H={H} A={A} />}
      {live.ev.length > 0 && <ul class="lv-ev">{live.ev.map((e, i) => (
        <li key={i}><span class={`lv-ek ${e.k}`}>{e.k === "g" ? "Gol" : "Rosso"}</span> {e.min} {e.side === "h" ? H : e.side === "a" ? A : ""}{e.by ? ` · ${e.by}` : ""}{e.og ? " (autogol)" : e.pen ? " (rigore)" : ""}</li>
      ))}</ul>}
      {!done && (g
        ? <details class="lv-sig lv-ent" open={openE ?? !inTrade} onToggle={(e) => { const o = (e.currentTarget as HTMLDetailsElement).open; if (o !== (openE ?? !inTrade)) setOpenE(o); }}>
            <summary>Entrare adesso?{inTrade && <span class="muted"> Hai già un trade aperto su questa partita</span>}</summary>
            <LiveMarket m={m} g={g} st={now} sit={sit} H={H} A={A} minute={minute} now={`${liveClock(live)}, ${live.h}-${live.a}`} />
          </details>
        : <p class="muted">Pochi dati e nessuna quota di prima del via: niente stima per questa partita.</p>)}
      {!manual && <Stats h={live.sh} a={live.sa} H={H} A={A} />}
      {!manual && children}
      {g && <p class="note">{goalsNote(g)} Guarda minuto e punteggio, non vede tiri, cambi ed espulsioni: è una lettura dei numeri, non una certezza.</p>}
    </Card>
  );
}

// La schedina dalla pagina partita: tasti "+" sulla previsione e tutti i mercati da bookmaker (solo puntate a favore),
// con probabilità del modello e quota equa. Più giocate sulla stessa partita diventano una combo (una riga, una quota).
import "../markets.css";
import { useEffect, useMemo, useState } from "preact/hooks";
import { hasPick, legFor, legP, legPick, togglePick, useLegs } from "../../data/schedina";
import { played, type Match } from "../../data/types";
import { allProbs, groupsOf, market, modelOf, SECTIONS, type Section } from "../../stats/markets";
import type { Forecast } from "../../stats/poisson";
import { fmtOdd, fmtPct, Seg, usePref } from "../components/common";
import { useHiddenFlag } from "../../data/layout";

// messaggio breve dopo un tocco (combo creata, giocata non compatibile…), condiviso tra i tasti della pagina;
// compare vicino a dove si è toccato (previsione o tutti i mercati) e sparisce dopo qualche secondo
type Where = "poisson" | "all";
let flash: { matchId: number; text: string; ok: boolean; t: number; where: Where } | null = null;
let flashTimer: ReturnType<typeof setTimeout> | undefined;
const flashSubs = new Set<() => void>();
function setFlash(f: typeof flash) {
  flash = f; flashSubs.forEach((x) => x());
  clearTimeout(flashTimer);
  if (f) flashTimer = setTimeout(() => { if (flash === f) setFlash(null); }, 9000);
}
function useFlash(matchId: number) {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((x) => x + 1); flashSubs.add(f); return () => { flashSubs.delete(f); }; }, []);
  return flash && flash.matchId === matchId ? flash : null;
}
function tap(m: Match, fc: Forecast, ev: string, where: Where) {
  const r = played(m) && !hasPick(m.id, ev) ? { ok: false, msg: "Partita già finita: non si può aggiungere alla schedina." } : togglePick(m, fc, ev);
  setFlash(r.msg ? { matchId: m.id, text: r.msg, ok: r.ok, t: Date.now(), where } : null);
}

/** "+" accanto a una riga della previsione; "✓" se è già nella schedina (toccandolo si toglie). */
export function AddLeg({ m, fc, ev }: { m: Match; fc: Forecast; ev: string }) {
  useLegs();
  const on = hasPick(m.id, ev);
  const name = market(ev)?.label ?? ev;
  if (played(m) && !on) return null; // partita finita: non si aggiunge più
  return (
    <button type="button" class={`addleg${on ? " on" : ""}`} aria-pressed={on} title={on ? "Togli dalla schedina" : "Aggiungi alla schedina"}
      aria-label={`${on ? "Togli dalla" : "Aggiungi alla"} schedina: ${name}`} onClick={() => tap(m, fc, ev, "poisson")}>{on ? "✓" : "+"}</button>
  );
}

/** La giocata di questa partita in schedina (semplice o combo) e l'ultimo messaggio dato dalla previsione. */
export function SlipBar({ m, all = false }: { m: Match; all?: boolean }) {
  const legs = useLegs();
  const fl = useFlash(m.id);
  const f = fl && (all || fl.where === "poisson") ? fl : null;
  const l = legFor(m.id);
  const p = l ? legP(l) : null;
  return (
    <div class="slipbar" aria-live="polite">
      {l ? (
        <p class="slip-now"><span class="slip-tag">{l.evs.length > 1 ? "Combo" : "In schedina"}</span><b>{legPick(l)}</b>{p !== null && <span class="muted"> · {fmtPct(p * 100)} · quota equa {fmtOdd(p > 0 ? 1 / p : null)}</span>}</p>
      ) : played(m) ? null : <p class="slip-now muted">Tocca <b>+</b> per aggiungere una giocata. Più giocate sulla stessa partita formano una combo.</p>}
      {f && <p class={`slip-msg${f.ok ? "" : " ko"}`}>{f.text}</p>}
      {legs.length > 0 && <a class="chip go" href="#/schedina">Apri la schedina ({legs.length}) →</a>}
    </div>
  );
}

/** Tutti i mercati della partita, raggruppati come nei palinsesti dei bookmaker. */
export function AllMarkets({ m, fc }: { m: Match; fc: Forecast }) {
  useLegs();
  const [saved, setSec] = usePref<Section>("mk.section", "principali");
  const sec = SECTIONS.some((x) => x.id === saved) ? saved : "principali";
  const mm = useMemo(() => modelOf(fc), [fc]);
  const probs = useMemo(() => allProbs(mm), [mm]);
  const groups = groupsOf(sec);
  // con la Previsione nascosta la riga della schedina sta qui; il messaggio di un tocco resta in vista in fondo
  const noPoisson = useHiddenFlag("partita.poisson");
  const f = useFlash(m.id);
  return (
    <div class="allmk">
      {noPoisson && <SlipBar m={m} all />}
      <Seg label="Gruppo di mercati" value={sec} options={SECTIONS.map((s) => [s.id, s.label] as [Section, string])} onChange={setSec} />
      {sec === "tempi" && !mm.halvesFromData && <p class="note">Mancano i risultati all'intervallo: i tempi sono stimati (45% dei gol attesi nel 1° tempo, 55% nel 2°).</p>}
      {groups.map((g) => (
        <section class="mk-group" key={g.group}>
          <h3>{g.group}</h3>
          <div class={`mk-grid${g.sels.every((x) => /^(Under|Over) /.test(x.short)) ? " pairs" : g.sels.length > 12 ? " dense" : ""}`}>
            {g.sels.map((s) => {
              const p = probs.get(s.id) ?? 0, on = hasPick(m.id, s.id);
              return (
                <button type="button" key={s.id} class={`mk${on ? " on" : ""}`} aria-pressed={on} onClick={() => tap(m, fc, s.id, "all")}
                  aria-label={`${on ? "Togli dalla" : "Aggiungi alla"} schedina: ${s.label}, ${fmtPct(p * 100)}`}>
                  <span class="mk-k">{s.short}</span>
                  <b class="mk-p">{p > 0 && p < 0.005 ? "<1%" : fmtPct(p * 100)}</b>
                  <span class="mk-q">{p >= 0.005 ? fmtOdd(1 / p) : "—"}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
      <p class="note">Probabilità stimata dai dati e quota equa (1 ÷ probabilità): confrontala con la quota del tuo bookmaker. Solo puntate a favore.</p>
      {!noPoisson && f && f.where === "all" && <p class={`slip-msg mk-msg${f.ok ? "" : " ko"}`} role="status">{f.text}</p>}
    </div>
  );
}

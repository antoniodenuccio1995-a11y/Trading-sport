// Tasti per mettere una giocata della partita nella schedina (probabilità del modello e quota media già compilate).
import { addLeg, findLeg, removeLeg, useLegs } from "../../data/schedina";
import { teamName } from "../../data/store";
import type { Match } from "../../data/types";
import type { Forecast } from "../../stats/poisson";
import { EV_LABEL, marketOdds, modelProb, type Ev } from "../../stats/schedina";
import { fmtPct } from "../components/common";

function toggle(m: Match, fc: Forecast, ev: Ev) {
  const have = findLeg(m.id, ev);
  if (have) { removeLeg(have.id); return; }
  const { odd, margin } = marketOdds(ev, m);
  addLeg({ matchId: m.id, ev, label: `${teamName(m.h)} – ${teamName(m.a)}`, pick: EV_LABEL[ev], d: m.d, p: modelProb(ev, fc), odd, margin, lh: fc.lh, la: fc.la, src: "modello" });
}

/** "+" accanto a una riga della previsione; "✓" se è già nella schedina (toccandolo si toglie). */
export function AddLeg({ m, fc, ev }: { m: Match; fc: Forecast; ev: Ev }) {
  useLegs();
  const on = !!findLeg(m.id, ev);
  return (
    <button type="button" class={`addleg${on ? " on" : ""}`} aria-pressed={on} title={on ? "Togli dalla schedina" : "Aggiungi alla schedina"}
      aria-label={`${on ? "Togli dalla" : "Aggiungi alla"} schedina: ${EV_LABEL[ev]}`} onClick={() => toggle(m, fc, ev)}>{on ? "✓" : "+"}</button>
  );
}

const MORE: Ev[] = ["1X", "X2", "12", "u25", "ng"];
/** Le altre giocate più comuni (doppia chance, Under, No Goal), con la probabilità del modello. */
export function MoreLegs({ m, fc }: { m: Match; fc: Forecast }) {
  const legs = useLegs();
  const n = legs.length;
  return (
    <div class="moreleg">
      <span class="muted">Schedina:</span>
      {MORE.map((ev) => {
        const on = !!findLeg(m.id, ev), p = modelProb(ev, fc);
        return <button key={ev} type="button" class={`chip${on ? " on" : ""}`} aria-pressed={on} onClick={() => toggle(m, fc, ev)}>{on ? "✓" : "+"} {EV_LABEL[ev]} <span class="muted">{p === null ? "" : fmtPct(p * 100)}</span></button>;
      })}
      {n > 0 && <a class="chip go" href="#/schedina">Apri la schedina ({n}) →</a>}
    </div>
  );
}

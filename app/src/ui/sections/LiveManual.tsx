// Diretta scritta a mano (1.28): minuto, gol, espulsioni e statistiche inseriti da chi guarda la partita.
// Serve dove ESPN non arriva (Romania, Croazia) o quando è in ritardo. Resta solo su questo dispositivo.
import { teamName } from "../../data/store";
import type { Match } from "../../data/types";
import {
  manualCount, manualHalf, manualMinute, manualSetMinute, saveManual, startManual,
  type LiveRow, type LiveStats, type Manual,
} from "../../data/live";

const STATS: [keyof LiveStats, string][] = [["sh", "Tiri"], ["sot", "In porta"], ["co", "Angoli"], ["fo", "Falli"]];

/** Bottone per iniziare: dalla diretta ESPN se c'è (per correggerla), altrimenti da zero. */
export function ManualStart({ m, espn }: { m: Match; espn: LiveRow | null }) {
  const go = () => saveManual(m.id, startManual(espn, m.ko));
  return espn && espn.st !== "pre"
    ? <p class="lv-man-go"><button class="btn" onClick={go}>Correggi a mano</button> <span class="muted">se ESPN è in ritardo o sbaglia: parti dai suoi dati e cambi tu.</span></p>
    : <p class="lv-man-go"><button class="btn" onClick={go}>Segui a mano</button> <span class="muted">scrivi tu minuto, gol, espulsioni e statistiche mentre la guardi: le stime qui sotto si aggiornano.</span></p>;
}

function Step({ label, v, on }: { label: string; v: number; on: (d: 1 | -1) => void }) {
  return (
    <div class="lv-mstep">
      <button class="btn" aria-label={`${label}: meno uno`} onClick={() => on(-1)} disabled={v === 0}>−</button>
      <b>{v}</b>
      <button class="btn" aria-label={`${label}: più uno`} onClick={() => on(1)}>+</button>
    </div>
  );
}

const num = (s: string, max: number): number | null => {
  const t = s.trim();
  if (!t) return null;
  const n = Math.round(Number(t.replace(",", ".")));
  return Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : null;
};

/** Pannello per scrivere la partita a mano. */
export function ManualPanel({ m, man }: { m: Match; man: Manual }) {
  const H = teamName(m.h), A = teamName(m.a);
  const set = (x: Manual) => saveManual(m.id, x);
  const min = manualMinute(man);
  const stat = (side: "sh" | "sa", k: keyof LiveStats, v: number | null) => set({ ...man, [side]: { ...man[side], [k]: v } });
  const poss = (v: number | null) => set({ ...man, sh: { ...man.sh, poss: v }, sa: { ...man.sa, poss: v === null ? null : 100 - v } });
  return (
    <div class="lv-man">
      <h3>Scrivi tu la partita</h3>
      <p class="muted">Il minuto va avanti da solo. Correggilo se serve: da lì riparte.</p>
      <div class="lv-man-min">
        <label><span>Minuto</span>
          <input type="number" inputMode="numeric" min={0} max={90} value={man.ht ? "" : min} placeholder={man.ht ? "Int." : ""}
            onChange={(e) => { const v = num((e.target as HTMLInputElement).value, 90); if (v !== null) set(manualSetMinute(man, v)); }} />
        </label>
        <button class="btn" onClick={() => set(manualSetMinute(man, min - 1))} aria-label="Minuto meno uno">−1'</button>
        <button class="btn" onClick={() => set(manualSetMinute(man, min + 1))} aria-label="Minuto più uno">+1'</button>
        {man.ht
          ? <button class="btn" onClick={() => set(manualHalf(man, false))}>Inizia il 2° tempo</button>
          : !man.p2 && <button class="btn" onClick={() => set(manualHalf(man, true))}>Intervallo</button>}
      </div>
      <div class="lv-man-grid">
        <span /><b class="tm">{H}</b><b class="tm">{A}</b>
        <span class="lk">Gol</span>
        <Step label={`Gol ${H}`} v={man.h} on={(d) => set(manualCount(man, "g", "h", d))} />
        <Step label={`Gol ${A}`} v={man.a} on={(d) => set(manualCount(man, "g", "a", d))} />
        <span class="lk">Rossi</span>
        <Step label={`Rossi ${H}`} v={man.rh} on={(d) => set(manualCount(man, "r", "h", d))} />
        <Step label={`Rossi ${A}`} v={man.ra} on={(d) => set(manualCount(man, "r", "a", d))} />
      </div>
      <details class="lv-man-st">
        <summary>Statistiche (facoltative)</summary>
        <div class="tw"><table class="t lv-t lv-st">
          <thead><tr><th>{H}</th><th class="l"></th><th>{A}</th></tr></thead>
          <tbody>
            {STATS.map(([k, l]) => (
              <tr key={k}>
                <td><input type="number" inputMode="numeric" min={0} aria-label={`${l} ${H}`} value={man.sh[k] ?? ""} onChange={(e) => stat("sh", k, num((e.target as HTMLInputElement).value, 99))} /></td>
                <td class="lv-sk">{l}</td>
                <td><input type="number" inputMode="numeric" min={0} aria-label={`${l} ${A}`} value={man.sa[k] ?? ""} onChange={(e) => stat("sa", k, num((e.target as HTMLInputElement).value, 99))} /></td>
              </tr>
            ))}
            <tr>
              <td><input type="number" inputMode="numeric" min={0} max={100} aria-label={`Possesso ${H}`} value={man.sh.poss ?? ""} onChange={(e) => poss(num((e.target as HTMLInputElement).value, 100))} /></td>
              <td class="lv-sk">Possesso %</td>
              <td class="lv-man-auto">{man.sa.poss ?? "—"}</td>
            </tr>
          </tbody>
        </table></div>
        <p class="note">Le statistiche servono a te per leggere la partita: le stime usano minuto, punteggio e forza delle squadre, non i tiri (non abbiamo ancora verificato sullo storico quanto contano).</p>
      </details>
      <p><button class="btn" onClick={() => saveManual(m.id, null)}>Smetti di scrivere a mano</button></p>
    </div>
  );
}

// Lo stadio nella pagina: carica la scena 3D, le passa i numeri e gestisce attesa, errori e spegnimento.
import { useEffect, useRef, useState } from "preact/hooks";
import type { Stage } from "./scene";
import { pct, type StageState } from "./towers";

const FONTS = ['italic 800 20px "Barlow Condensed"', '700 20px "Barlow Condensed"', '600 20px "Barlow Condensed"'];
/** I nomi sul prato e sul tabellone sono disegnati una volta sola: prima servono i caratteri (al massimo un secondo e mezzo). */
const fonts = () => Promise.race([Promise.all(FONTS.map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 1500))]).catch(() => {});
let opened = false; // l'apertura con le squadre schierate si vede una volta sola, poi si va subito al dunque

const WHY = {
  net: "Lo stadio non si è caricato. I numeri qui sotto sono completi.",
  gpu: "Questo dispositivo non mostra il 3D. I numeri qui sotto sono completi.",
  lost: "Lo stadio si è spento. I numeri qui sotto sono completi.",
};

export function Stadio({ home, away, state, goal }: { home: string; away: string; state: StageState; goal: { n: number; side: "h" | "a" } }) {
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), plates = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null), now = useRef(state); now.current = state;
  const [st, setSt] = useState<"wait" | "on" | keyof typeof WHY>("wait");
  const [near, setNear] = useState(false);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let off = false;
    setSt("wait"); setNear(false);
    Promise.all([import("./scene"), fonts()]).then(([{ mountStage }]) => {
      if (off || !cv.current) return;
      try {
        stage.current = mountStage({
          canvas: cv.current, box: box.current!, plates: plates.current!, home, away, opening: !opened,
          still: matchMedia("(prefers-reduced-motion: reduce)").matches, onLost: () => { if (!off) setSt("lost"); },
        }, now.current);
        opened = true; setSt("on");
      } catch (e) { console.warn("Stadio 3D:", e); setSt("gpu"); }
    }, () => { if (!off) setSt("net"); });
    return () => { off = true; stage.current?.dispose(); stage.current = null; };
  }, [round, home, away]);

  useEffect(() => { stage.current?.set(state); }, [state]);
  useEffect(() => { setNear(false); }, [state.view]);
  useEffect(() => { if (goal.n) stage.current?.goal(goal.side); }, [goal.n]);

  const p = state.p, bad = st !== "wait" && st !== "on" ? WHY[st] : null;
  return (
    <div ref={box} class={`sd${bad ? " off" : ""}`} data-stadio={st}>
      {/* a ogni accensione un disegno nuovo: quello spento non si può riusare */}
      <canvas key={round} ref={cv} tabIndex={0} role="img"
        aria-label={`Stadio in 3D, ${state.min ? `${state.min}° minuto` : "vigilia"}: ${home} ${pct(p.home)}, pareggio ${pct(p.draw)}, ${away} ${pct(p.away)}. Frecce per girare, più e meno per avvicinarsi.`} />
      <div ref={plates} class="sd-tags" aria-hidden="true" />
      {st === "wait" && <p class="sd-msg" role="status">Si accendono i fari</p>}
      {bad && <p class="sd-msg" role="status">{bad}{st !== "gpu" && <button type="button" class="btn" onClick={() => setRound(round + 1)}>Riaccendi</button>}</p>}
      {st === "on" && <button type="button" class="sd-near" aria-pressed={near} onClick={() => { stage.current?.near(!near); setNear(!near); }}>{near ? "Tutto lo stadio" : "Bordo campo"}</button>}
    </div>
  );
}

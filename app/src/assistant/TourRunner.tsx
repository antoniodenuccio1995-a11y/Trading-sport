// Motore dei giri: oscura la pagina, illumina un elemento alla volta e spiega con la striscia.
// I passi con un bersaglio che non c'è (o non si vede) vengono saltati all'avvio.
import { useEffect, useLayoutEffect, useMemo, useState } from "preact/hooks";
import { Strip } from "./Strip";
import type { Step, Tour } from "./tours";

/** Il primo elemento visibile tra i selettori (scarta quelli nascosti o fuori schermo, es. il menu chiuso sul telefono). */
export function findVisible(sel: string[]): HTMLElement | null {
  for (const s of sel) {
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(s))) {
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4 || r.right <= 0 || r.left >= innerWidth) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "none") continue;
      return el;
    }
  }
  return null;
}

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export function TourRunner({ tour, onEnd, onTarget }: { tour: Tour; onEnd: (done: boolean) => void; onTarget: (r: DOMRect | null, at: "top" | "bottom") => void }) {
  const steps = useMemo<Step[]>(() => tour.steps.filter((s) => !s.target || findVisible(s.target)), [tour]);
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const step = steps[i];
  // la striscia va dalla parte opposta all'elemento; per gli elementi alti (più di mezzo schermo) sempre in basso
  const placeOf = (r: DOMRect): "top" | "bottom" => (r.height < innerHeight * 0.6 && r.top + r.height / 2 > innerHeight * 0.55 ? "top" : "bottom");
  const at: "top" | "bottom" = rect ? placeOf(rect) : "bottom";

  useEffect(() => { if (!steps.length) onEnd(false); }, [steps]);
  useLayoutEffect(() => {
    if (!step) return;
    if (!step.target) { setRect(null); onTarget(null, "bottom"); return; }
    const el = findVisible(step.target);
    if (!el) { setRect(null); onTarget(null, "bottom"); return; }
    const tall = el.getBoundingClientRect().height > innerHeight * 0.6;
    el.scrollIntoView({ block: tall ? "start" : "center", inline: "nearest", behavior: reduced() ? "auto" : "smooth" });
    let raf = 0;
    const measure = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => setRect(el.getBoundingClientRect())); };
    measure();
    const settle = setTimeout(() => { const r = el.getBoundingClientRect(); setRect(r); onTarget(r, placeOf(r)); }, reduced() ? 60 : 450);
    addEventListener("scroll", measure, { passive: true, capture: true });
    addEventListener("resize", measure);
    return () => { clearTimeout(settle); cancelAnimationFrame(raf); removeEventListener("scroll", measure, { capture: true } as EventListenerOptions); removeEventListener("resize", measure); };
  }, [i, steps]);

  const next = () => (i + 1 >= steps.length ? onEnd(true) : setI(i + 1));
  const back = () => setI(Math.max(0, i - 1));
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); onEnd(false); }
      else if (e.key === "ArrowRight") { e.preventDefault(); next(); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); back(); }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [i, steps]);

  if (!step) return null;
  const pad = 6;
  // riquadro illuminato, tenuto dentro lo schermo anche per gli elementi più grandi
  const top = rect ? Math.max(4, rect.top - pad) : 0, bottom = rect ? Math.min(innerHeight - 4, rect.bottom + pad) : 0;
  const left = rect ? Math.max(4, rect.left - pad) : 0, right = rect ? Math.min(innerWidth - 4, rect.right + pad) : 0;
  const spot = rect ? `top:${top}px;left:${left}px;width:${Math.max(0, right - left)}px;height:${Math.max(0, bottom - top)}px` : "";
  const last = i + 1 >= steps.length;
  return (
    <>
      <div class="tour-block" aria-hidden="true" />
      {rect ? <div class="tour-spot" style={spot} aria-hidden="true" /> : <div class="tour-dim" aria-hidden="true" />}
      <Strip level="tutorial" tag={tour.title} title={step.title} text={step.text} progress={`${i + 1} di ${steps.length}`} at={at} dialog
        onClose={() => onEnd(false)}
        actions={[...(i > 0 ? [{ label: "Indietro", run: back }] : []), { label: last ? "Fine" : "Avanti", primary: true, run: next }]} />
    </>
  );
}

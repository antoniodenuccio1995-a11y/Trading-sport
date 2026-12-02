// La figura di Fulvio: clip animata se c'è nel manifest, altrimenti figura ferma con il movimento CSS.
// Il cambio d'abito è una mezza piroetta: a metà giro si scambia l'immagine.
import { useEffect, useRef, useState } from "preact/hooks";
import { clipFor, type Action, type Outfit } from "./art";

export function FulvioFigure({ outfit, action, facing = 1 }: { outfit: Outfit; action: Action; facing?: 1 | -1 }) {
  const [shown, setShown] = useState(outfit);
  const [turning, setTurning] = useState(false);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; setShown(outfit); return; }
    if (outfit === shown) return;
    setTurning(true);
    const swap = setTimeout(() => setShown(outfit), 260);
    const end = setTimeout(() => setTurning(false), 560);
    return () => { clearTimeout(swap); clearTimeout(end); };
  }, [outfit]);
  const a: Action = turning ? "change" : action;
  const c = clipFor(shown, a);
  return (
    <div class={`fv-face${facing < 0 ? " left" : ""}${c.css ? "" : " anim"}`}>
      <div class={`fv${c.css ? ` fv-${a}` : ""}`} data-outfit={shown} data-action={a}>
        {c.kind === "video"
          ? <video key={c.src} src={c.src} muted playsInline autoPlay loop={c.loop} aria-hidden="true" />
          : <img key={c.src} src={c.src} alt="" draggable={false} />}
      </div>
    </div>
  );
}

// La figura di Fulvio: clip animata se c'è nel manifest, altrimenti figura ferma con il movimento CSS.
// Il cambio d'abito è una mezza piroetta: a metà giro si scambia l'immagine.
// Mentre una clip si carica (o se non si carica, es. offline la prima volta) resta la figura ferma dello stesso abito.
import { useEffect, useRef, useState } from "preact/hooks";
import { clipFor, STILL, type Action, type Outfit } from "./art";

export function FulvioFigure({ outfit, action, facing = 1 }: { outfit: Outfit; action: Action; facing?: 1 | -1 }) {
  const [shown, setShown] = useState(outfit);
  const [turning, setTurning] = useState(false);
  const [failed, setFailed] = useState<Record<string, true>>({});
  const [ready, setReady] = useState<string | null>(null);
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
  let c = clipFor(shown, a);
  if (failed[c.src]) c = { src: STILL[shown], kind: "image", css: true, loop: true };
  const fail = () => setFailed((f) => ({ ...f, [c.src]: true }));
  const clip = c.kind !== "image";
  return (
    <div class={`fv-face${facing < 0 ? " left" : ""}${c.css ? "" : " anim"}`}>
      <div class={`fv${c.css ? ` fv-${a}` : ""}`} data-outfit={shown} data-action={a}>
        {clip && ready !== c.src && <img class="fv-hold" src={STILL[shown]} alt="" draggable={false} />}
        {c.kind === "video"
          ? <video key={c.src} src={c.src} poster={STILL[shown]} muted playsInline autoPlay preload="auto" loop={c.loop} aria-hidden="true"
              class={ready === c.src ? "" : "fv-loading"} onLoadedData={() => setReady(c.src)} onError={fail} />
          : <img key={c.src} src={c.src} alt="" draggable={false} class={clip && ready !== c.src ? "fv-loading" : ""}
              onLoad={() => clip && setReady(c.src)} onError={clip ? fail : undefined} />}
      </div>
    </div>
  );
}

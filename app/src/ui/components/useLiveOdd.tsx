// Campo "quota che vedi" della diretta: ricorda l'ultima quota scritta per quel mercato e lato, la stessa in entrata e in uscita.
import { useEffect, useState } from "preact/hooks";
import { freshOdd, liveOdd, onLiveOdds, setLiveOdd, type OddSide } from "../../data/liveOdds";
import { fmtOdd } from "./common";

export function useLiveOdd(id: number, k: string, side: OddSide, at: { h: number; a: number }, min: number) {
  const [, force] = useState(0);
  useEffect(() => onLiveOdds(() => force((x) => x + 1)), []);
  const [raw, setRaw] = useState<number | null>(null); // a metà scrittura ("1" di "1,85") non è ancora una quota
  const o = liveOdd(id, k, side), fresh = freshOdd(o, at);
  const set = (v: number | null) => { setRaw(v); setLiveOdd(id, k, side, v && v > 1 ? { v, t: Date.now(), min, h: at.h, a: at.a } : null); };
  return { q: fresh ? o!.v : raw !== null && raw <= 1 ? raw : null, set, at: fresh ? o!.min : null, old: o && !fresh ? o : null };
}

/** La quota di prima non vale più da sola: si riprende con un tocco se è ancora quella. */
export function OldOdd({ o, onUse }: { o: { v: number; min: number } | null; onUse: (v: number) => void }) {
  return o ? <button type="button" class="chip lv-oldq" onClick={() => onUse(o.v)}>Era {fmtOdd(o.v)} al {o.min}': è ancora questa</button> : null;
}

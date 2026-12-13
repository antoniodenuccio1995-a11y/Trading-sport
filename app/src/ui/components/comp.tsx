// Etichette della partita: tipo di competizione (campionato, coppa nazionale, coppa europea) e casa/trasferta.
import { compKind, compShort, KIND_LABEL, type CompKind } from "../../data/competitions";
import { leagueName } from "../../data/store";

export function CompTag({ code }: { code: string }) {
  const k = compKind(code);
  return <span class={`comp ${k}`} title={`${KIND_LABEL[k]} · ${leagueName(code)}`}>{compShort(code)}</span>;
}

export function VenueTag({ home }: { home: boolean }) {
  return <span class={`venue ${home ? "h" : "a"}`} title={home ? "In casa" : "In trasferta"} aria-label={home ? "In casa" : "In trasferta"}>{home ? "Casa" : "Fuori"}</span>;
}

/** Legenda dei colori, solo per i tipi presenti nella lista. */
export function CompLegend({ codes }: { codes: string[] }) {
  const kinds = (["league", "cup", "europe"] as CompKind[]).filter((k) => codes.some((c) => compKind(c) === k));
  if (kinds.length < 2) return null;
  return <p class="comp-legend">{kinds.map((k) => <span key={k}><i class={`comp-dot ${k}`} />{KIND_LABEL[k]}</span>)}</p>;
}

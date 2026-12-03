// La "striscia da telecronaca": fascia in basso (o in alto) con etichetta colorata, nome del capitano,
// la frase e i pulsanti. Sparisce da sola dopo `ttl` millisecondi (la linea dorata si accorcia), salvo
// mentre ci si passa sopra o si usa la tastiera.
import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";
import type { Note } from "./notes";
import { NAME } from "./name";

export type Level = "parere" | "ultimora" | "dati" | "tutorial";
const TAG: Record<Level, string> = { parere: "Il parere", ultimora: "Ultim'ora", dati: "Dati nuovi", tutorial: "Tutorial" };

export interface StripAction { label: string; primary?: boolean; run: () => void }
export interface StripProps {
  level: Level; tag?: string; title: string; notes?: Note[]; text?: string; children?: ComponentChildren;
  actions?: StripAction[]; progress?: string; ttl?: number; at: "top" | "bottom"; padLeft?: number; padRight?: number;
  onClose: () => void; onTap?: () => void; dialog?: boolean;
}

export function Strip(p: StripProps) {
  const timer = useRef<number | undefined>(undefined);
  const start = () => { if (p.ttl) { clearTimeout(timer.current); timer.current = window.setTimeout(p.onClose, p.ttl); } };
  const stop = () => clearTimeout(timer.current);
  useEffect(() => { start(); return stop; }, [p.ttl, p.title, p.text, p.notes]);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (p.dialog) first.current?.focus({ preventScroll: true }); }, [p.title, p.progress]);
  return (
    <section class={`fstrip ${p.at} lv-${p.level}${p.ttl ? " timed" : ""}`} role={p.dialog ? "dialog" : "status"} aria-label={`${NAME}: ${p.title}`}
      style={`${p.padLeft ? `--pl:${p.padLeft}px;` : ""}${p.padRight ? `--pr:${p.padRight}px;` : ""}${p.ttl ? `--ttl:${p.ttl}ms` : ""}`}
      onPointerEnter={stop} onPointerLeave={start} onFocusCapture={stop} onBlurCapture={start}>
      <div class="fstrip-in">
        <div class="fstrip-head">
          <span class={`ftag ${p.level}`}>{p.tag ?? TAG[p.level]}</span>
          {p.progress && <span class="fprog">{p.progress}</span>}
          <span class="spacer" />
          <button type="button" class="fx" aria-label="Chiudi" onClick={p.onClose}>×</button>
        </div>
        <div class={`fstrip-body${p.onTap ? " tap" : ""}`} onClick={p.onTap} role={p.onTap ? "button" : undefined} tabIndex={p.onTap ? 0 : undefined}
          onKeyDown={(e) => { if (p.onTap && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); p.onTap(); } }}>
          <b class="fwho">{NAME} <span>· {p.title}</span></b>
          {p.text && <p>{p.text}</p>}
          {p.notes && (p.notes.length === 1 ? <p class={`n-${p.notes[0].tone}`}>{p.notes[0].text}</p>
            : <ul>{p.notes.map((n, i) => <li key={i} class={`n-${n.tone}`}>{n.text}</li>)}</ul>)}
          {p.children}
        </div>
        {p.actions && p.actions.length > 0 && (
          <div class="facts">{p.actions.map((a, i) => <button key={a.label} ref={(p.actions!.some((x) => x.primary) ? a.primary : i === 0) ? first : undefined} type="button" class={`btn${a.primary ? " primary" : ""}`} onClick={a.run}>{a.label}</button>)}</div>
        )}
      </div>
    </section>
  );
}

import type { ComponentChildren, JSX } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { getStore, leagueName, subscribe, teamName } from "../../data/store";
import { href } from "../router";
import { replaceLink } from "../history";
import { TeamBadge } from "./badge";
import { useHiddenFlag } from "../../data/layout";
import { COMM_KEY, clampComm, getComm } from "../../data/commission";
import { HideButton } from "./layout";

export function useStore() {
  const [, force] = useState(0);
  useEffect(() => subscribe(() => force((x) => x + 1)), []);
  return getStore();
}

const prefSubs = new Map<string, Set<(v: unknown) => void>>();
/** Valore memorizzato nel browser (preferenze dell'utente), uguale in tutti i punti della pagina che lo usano. */
export function usePref<T>(key: string, initial: T): [T, (v: T) => void] {
  const read = () => { try { const v = localStorage.getItem(`ta.${key}`); return v === null ? initial : ((JSON.parse(v) as T | null) ?? initial); } catch { return initial; } };
  const [v, setV] = useState<T>(read);
  useEffect(() => {
    const l = prefSubs.get(key) ?? prefSubs.set(key, new Set()).get(key)!, on = (x: unknown) => setV(() => x as T);
    l.add(on);
    return () => { l.delete(on); };
  }, [key]);
  return [v, (nv: T) => { setV(() => nv); prefSubs.get(key)?.forEach((f) => f(nv)); try { localStorage.setItem(`ta.${key}`, JSON.stringify(nv)); } catch { /* memoria non disponibile */ } }];
}

/** La commissione dell'exchange, una sola per tutta l'app. */
export function useComm(): [number, (v: number | null) => void] {
  const [v, set] = usePref<number>(COMM_KEY, getComm());
  return [v, (n) => set(clampComm(n))];
}

export const fmtPct = (v: number | null) => (v === null ? "—" : `${Math.round(v)}%`);
export const fmtNum = (v: number | null, d = 2) => (v === null || !Number.isFinite(v) ? "—" : v.toFixed(d).replace(".", ","));
export const fmtOdd = (v: number | null | undefined) => (v ? v.toFixed(2).replace(".", ",") : "—");

/** Classe colore "mappa di calore" per una percentuale (alto = verde). */
export function heat(v: number | null, invert = false): string {
  if (v === null) return "";
  const x = invert ? 100 - v : v;
  return x >= 70 ? "h5" : x >= 58 ? "h4" : x <= 30 ? "h1" : x <= 42 ? "h2" : "";
}

/**
 * Colore rispetto alla media del campionato (1.38): solo se lo scarto è più grande di quello che di solito fa il caso con
 * così poche partite (circa 1 volta su 5; pieno: 1 su 20) e di almeno 5 punti. Con 8 partite ne servono una ventina.
 */
export function tone(v: number | null, avg: number | null, n: number, invert = false): string {
  if (v === null || avg === null || n < 5 || Math.abs(v - avg) < 5) return "";
  const a = Math.max(0.05, Math.min(0.95, avg / 100)), z = (v / 100 - a) / Math.sqrt((a * (1 - a)) / n), x = invert ? -z : z;
  return x >= 1.96 ? "h5" : x >= 1.28 ? "h4" : x <= -1.96 ? "h1" : x <= -1.28 ? "h2" : "";
}

/** avg: media del campionato, il colore dice lo scarto da lì; senza media nessun colore. */
export function PctTd({ v, avg, invert, n }: { v: number | null; avg: number | null; invert?: boolean; n: number }) {
  return <td class={`num ${tone(v, avg, n, invert)}`} title={`${n} ${n === 1 ? "partita" : "partite"}${avg === null ? "" : `, media ${fmtPct(avg)}`}`}>{fmtPct(v)}</td>;
}

export function Form({ list, n = 5 }: { list: ("V" | "N" | "P")[]; n?: number }) {
  const l = list.slice(-n);
  return <span class="form" aria-label={`Forma: ${l.join(" ")}`}>{l.map((x, i) => <i key={i} class={x}>{x}</i>)}</span>;
}

export const TeamLink = ({ id, season, badge = true }: { id: number; season?: string; badge?: boolean }) =>
  <a class="team-link" href={href(["squadra", id], { s: season })}>{badge && <TeamBadge id={id} size={18} />}<span>{teamName(id)}</span></a>;
export const LeagueLink = ({ code }: { code: string }) => <a href={href(["lega", code])}>{leagueName(code)}</a>;

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div class="seg" role="group" aria-label={label}>
      {options.map(([k, t]) => <button type="button" key={k} class={k === value ? "on" : ""} aria-pressed={k === value} onClick={() => onChange(k)}>{t}</button>)}
    </div>
  );
}

/** fit: poche schede, tutte visibili sul telefono. */
export function Tabs({ tabs, active, link, fit }: { tabs: [string, string][]; active: string; link: (k: string) => string; fit?: boolean }) {
  // sul telefono le schede scorrono: quella aperta resta sempre in vista
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = box.current, on = nav?.querySelector<HTMLElement>("a.on");
    if (nav && on) nav.scrollLeft = on.offsetLeft - nav.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2;
  }, [active]);
  return <nav ref={box} class={`tabs${fit ? " fit" : ""}`} role="tablist">{tabs.map(([k, t]) => <a key={k} role="tab" aria-selected={k === active} class={k === active ? "on" : ""} href={link(k)} onClick={replaceLink}>{t}</a>)}</nav>;
}

/** Le parti di una scheda (es. Squadre: Statistiche, Gol e tempi, Forma): ognuna ha il suo indirizzo. */
export function SubTabs({ tabs, active, link, label }: { tabs: [string, string][]; active: string; link: (k: string) => string; label: string }) {
  return <nav class="sub-tabs" aria-label={label}>{tabs.map(([k, t]) => <a key={k} class={k === active ? "on" : ""} aria-current={k === active ? "page" : undefined} href={link(k)} onClick={replaceLink}>{t}</a>)}</nav>;
}

/**
 * Sezione della pagina. Con `cid` (identificativo stabile dell'elenco "Cosa vedere", in data/layout.ts) si può
 * nascondere: tasto con l'occhio barrato nell'intestazione; se è nascosta non si disegna.
 */
export function Card({ title, children, flush, right, id, tour, cid }: { title?: ComponentChildren; children: ComponentChildren; flush?: boolean; right?: ComponentChildren; id?: string; tour?: string; cid?: string }) {
  const hidden = useHiddenFlag(cid);
  if (hidden) return null;
  const hide = cid ? <HideButton cid={cid} /> : null;
  const side = right ? <span class="card-right">{right}</span> : null;
  return (
    <section class={`card${flush ? " flush" : ""}`} id={id} data-tour={tour} data-cid={cid}>
      {title && (flush ? <div class="card-h"><span class="card-t">{title}</span>{side}{hide}</div> : <div class="row card-top"><h2 class="card-t">{title}</h2>{side}{hide}</div>)}
      {children}
    </section>
  );
}

export function Loading() {
  return <div aria-busy="true" aria-label="Caricamento">{[1, 2, 3, 4, 5].map((i) => <div key={i} class="skel" style={`width:${90 - i * 9}%`} />)}</div>;
}

/** Tabella ordinabile cliccando l'intestazione. */
export function useSort<K extends string>(initial: K, desc = true): [K, boolean, (k: K) => void] {
  const [key, setKey] = useState<K>(initial);
  const [d, setD] = useState(desc);
  return [key, d, (k: K) => { if (k === key) setD(!d); else { setKey(k); setD(true); } }];
}

/** "2,5" o "2.5" → 2.5; "1.250,50" → 1250.5; testo vuoto o non numerico → null. money: anche "1.000" vale mille. */
export function parseDecimal(s: string, money = false): number | null {
  let t = s.trim().replace(/\s/g, "");
  if (/^-?\d{1,3}(\.\d{3})+,\d*$/.test(t) || (money && /^-?\d{1,3}(\.\d{3})+$/.test(t))) t = t.replace(/\./g, "");
  t = t.replace(",", ".");
  if (t === "" || t === "." || t === "-") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
const showDecimal = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? "" : String(n).replace(".", ","));

/**
 * Campo per numeri con la virgola (quote, importi, percentuali). Lascia il testo com'è mentre si scrive
 * ("1," a metà resta "1,") e passa il numero; accetta virgola o punto. Tastiera numerica con il separatore sul telefono.
 */
export function DecimalInput({ value, onValue, money, ...rest }: { value: number | null | undefined; onValue: (n: number | null) => void; money?: boolean }
  & Omit<JSX.InputHTMLAttributes<HTMLInputElement>, "value" | "onInput" | "type" | "inputMode">) {
  const [text, setText] = useState(() => showDecimal(value));
  const [typing, setTyping] = useState(false);
  // mentre si scrive si vede sempre quello che si è scritto, anche se a metà non è ancora un valore accettato
  // (es. "1" di "1,85": una quota 1 non vale, ma il campo non deve svuotarsi). Fuori dal campo: se il valore
  // cambia da fuori (es. lato back → lay, modulo riempito da una partita) si mostra il nuovo valore;
  // finché il testo scritto corrisponde al valore, resta com'è (anche "1," a metà)
  const p = parseDecimal(text, money);
  const shown = typing || p === value || (p === null && !value) ? text : showDecimal(value);
  return (
    <input {...rest} type="text" inputMode="decimal" autoComplete="off" value={shown}
      onFocus={() => { setText(shown); setTyping(true); }}
      onBlur={() => setTyping(false)}
      onInput={(e) => {
        const v = (e.target as HTMLInputElement).value.replace(/[^0-9.,\-\s]/g, "");
        setText(v);
        onValue(parseDecimal(v, money));
      }} />
  );
}

/** Elenco a pagine: torna alla prima pagina quando cambia `resetKey` (filtri) e non esce mai dall'ultima. */
export function usePaged<T>(list: T[], size: number, resetKey: string) {
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [resetKey, size]);
  const pages = Math.max(1, Math.ceil(list.length / size));
  const p = Math.min(page, pages - 1);
  return { page: p, pages, setPage, slice: list.slice(p * size, p * size + size) };
}

const SIZES = [20, 50, 100];
/** Pulsanti di pagina sotto un elenco, con la scelta di quante righe vedere. */
export function Pager({ page, pages, total, size, onPage, onSize, label = "righe" }: {
  page: number; pages: number; total: number; size: number; onPage: (p: number) => void; onSize?: (n: number) => void; label?: string;
}) {
  if (total <= SIZES[0] && !onSize) return null;
  const from = total ? page * size + 1 : 0, to = Math.min(total, (page + 1) * size);
  return (
    <nav class="pager" aria-label="Pagine">
      {pages > 1 && <>
        <button type="button" class="btn" disabled={page === 0} onClick={() => onPage(0)} aria-label="Prima pagina">«</button>
        <button type="button" class="btn" disabled={page === 0} onClick={() => onPage(page - 1)}>‹ Prec.</button>
      </>}
      <span class="pager-info">{from}–{to} di {total}{pages > 1 && <small> · pagina {page + 1} di {pages}</small>}</span>
      {pages > 1 && <>
        <button type="button" class="btn" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>Succ. ›</button>
        <button type="button" class="btn" disabled={page >= pages - 1} onClick={() => onPage(pages - 1)} aria-label="Ultima pagina">»</button>
      </>}
      {onSize && (
        <label class="pager-size">
          <select class="input slim" value={size} onChange={(e) => onSize(Number((e.target as HTMLSelectElement).value))} aria-label={`${label} per pagina`}>
            {[...new Set([size, ...SIZES])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n} per pagina</option>)}
          </select>
        </label>
      )}
    </nav>
  );
}

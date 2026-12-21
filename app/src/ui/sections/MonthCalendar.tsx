import { useState } from "preact/hooks";
import type { DayRow } from "../../data/control";
import { Card } from "../components/common";
import { href } from "../router";

const MONTHS = ["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"];
/** Settimane del mese "2026-12" da lunedì a domenica; null = casella fuori dal mese. */
export function monthGrid(ym: string): (string | null)[][] {
  const [y, m] = ym.split("-").map(Number), n = new Date(Date.UTC(y, m, 0)).getUTCDate(), lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const cells: (string | null)[] = [...new Array<null>(lead).fill(null), ...Array.from({ length: n }, (_, i) => `${ym}-${String(i + 1).padStart(2, "0")}`)];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}
const shift = (ym: string, k: number) => { const [y, m] = ym.split("-").map(Number); return new Date(Date.UTC(y, m - 1 + k, 1)).toISOString().slice(0, 7); };
const eur = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(2).replace(".", ",")} €`;
/** Nella casella piccola: senza centesimi da 10 € in su. */
const short = (v: number) => { const a = Math.abs(v), t = a >= 9.95 ? String(Math.round(a)) : a.toFixed(1).replace(".", ","); return `${v > 0 ? "+" : v < 0 ? "−" : ""}${t}`; };

export function MonthCalendar({ days, today }: { days: DayRow[]; today: string }) {
  const last = days.length ? days[days.length - 1].d.slice(0, 7) : today.slice(0, 7), first = days.length ? days[0].d.slice(0, 7) : last;
  const [ym, setYm] = useState(last);
  const by = new Map(days.map((d) => [d.d, d])), max = last > today.slice(0, 7) ? last : today.slice(0, 7);
  const mine = days.filter((d) => d.d.startsWith(ym) && d.closed > 0), tot = mine.reduce((s, d) => s + d.pl, 0);
  const up = mine.filter((d) => d.pl > 0).length, down = mine.filter((d) => d.pl < 0).length;
  const [y, m] = ym.split("-").map(Number);
  return (
    <Card title="Calendario" right={<span class="cal-nav">
      <button type="button" class="btn" aria-label="Mese precedente" disabled={ym <= first} onClick={() => setYm(shift(ym, -1))}>‹</button>
      <b aria-live="polite">{MONTHS[m - 1]} {y}</b>
      <button type="button" class="btn" aria-label="Mese successivo" disabled={ym >= max} onClick={() => setYm(shift(ym, 1))}>›</button></span>}>
      <table class="cal">
        <thead><tr>{["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"].map((d) => <th key={d} scope="col">{d}</th>)}</tr></thead>
        <tbody>{monthGrid(ym).map((w, i) => <tr key={i}>{w.map((d, j) => {
          const r = d ? by.get(d) : undefined;
          if (!d) return <td key={j} class="off" />;
          const n = Number(d.slice(8));
          if (!r) return <td key={j} class={d === today ? "now" : ""}><span class="cal-d">{n}</span></td>;
          const kind = !r.closed ? "" : r.pl > 0 ? " up" : r.pl < 0 ? " down" : "";
          const say = `${n} ${MONTHS[m - 1].toLowerCase()}: ${r.closed ? eur(r.pl) : "ancora aperto"}, ${r.n} trade${r.overLimit ? ", oltre il limite di perdita" : ""}${r.afterLoss ? `, ${r.afterLoss} dopo una perdita` : ""}`;
          return <td key={j} class={`has${kind}${r.overLimit ? " over" : ""}${d === today ? " now" : ""}`}><a href={href(["registro"], { giorno: d })} aria-label={say} title={say}><span class="cal-d">{n}{r.afterLoss > 0 && <i class="cal-dot" />}</span><b>{r.closed ? short(r.pl) : "…"}</b></a></td>;
        })}</tr>)}</tbody>
      </table>
      <p class="cal-sum"><b class={tot > 0 ? "pos" : tot < 0 ? "neg" : ""}>{eur(tot)}</b> nel mese · {up} {up === 1 ? "giorno" : "giorni"} in attivo, {down} in perdita</p>
      <p class="note">Importi in €. Bordo rosso = oltre il limite di perdita. Pallino = trade aperti subito dopo una perdita. Tocca un giorno per vedere i suoi trade.</p>
    </Card>
  );
}

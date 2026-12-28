// Partite come questa, adesso (1.36): l'archivio accanto alla stima del modello, allo stesso minuto e punteggio.
import { useMemo } from "preact/hooks";
import { getStore, leagueName } from "../../data/store";
import type { Match } from "../../data/types";
import { goalBy, type LiveProb } from "../../stats/live";
import { BANDS } from "../../stats/similar";
import { theMin } from "../../stats/minutes";
import { agree, candidates, countAt, SIT_MIN, type Situation, type SitQuery } from "../../stats/situation";
import { fmtPct } from "../components/common";

export type SitScope = "auto" | "league" | "all";
const P = (x: number) => fmtPct(x * 100);

/**
 * Le partite come questa: stesso campionato se sono abbastanza, altrimenti (con "auto") tutti i campionati.
 * I candidati si preparano una volta per partita; il conto per minuto e punteggio è veloce.
 */
export function useSituation(m: Match, q: SitQuery, scope: SitScope = "auto", on = true): Situation | null {
  const s = getStore();
  const lg = useMemo(() => (on ? candidates(m, s.matches, m.lg) : null), [s.matches, m, on]);
  const all = useMemo(() => (on && scope !== "league" ? candidates(m, s.matches, null) : null), [s.matches, m, on, scope !== "league"]);
  return useMemo(() => {
    if (!lg) return null;
    const a = countAt(lg.list, q);
    if (scope === "league" || (scope === "auto" && a.n >= SIT_MIN) || !all) return { group: lg.group, league: m.lg, s: a };
    return { group: all.group, league: null, s: countAt(all.list, q) };
  }, [lg, all, q.min, q.h, q.a, scope]);
}

/** "di Serie A con la favorita in casa a 1,50–1,99" */
export function sitWhere(x: Situation): string {
  const where = x.league ? `di ${leagueName(x.league)}` : "di tutti i campionati";
  if (!x.group) return where;
  const b = BANDS[x.group.band];
  return x.group.band === 3 ? `${where}, partite aperte (favorita da 2,50)` : `${where} con la favorita ${x.group.fav === "h" ? "in casa" : "in trasferta"} a ${b.label}`;
}

const at = (min: number, h: number, a: number) => `sul ${h}-${a} ${min === 0 ? "al via" : min === 45 ? "all'intervallo" : `al ${min}'`}`;

/** ✓ se i due numeri tornano, altrimenti quale dei due è più alto. */
export function Agree({ model, p, n }: { model: number; p: number; n: number }) {
  const k = agree(model, p, n);
  if (k === "few") return <span class="muted">—</span>;
  return k === "same"
    ? <span class="sit-ok" title="Modello e archivio dicono la stessa cosa">✓</span>
    : <span class="sit-no" title={k === "higher" ? "Nell'archivio è successo più spesso di quanto stima il modello" : "Nell'archivio è successo meno spesso di quanto stima il modello"}>{k === "higher" ? "≠ più" : "≠ meno"}</span>;
}

/** La tabella: cosa è successo dopo nelle partite come questa, con la stima del modello accanto. */
export function SituationView({ x, p, q, H, A, lh, la, scope, setScope, lgCode }: {
  x: Situation; p: LiveProb; q: SitQuery; H: string; A: string; lh: number; la: number;
  scope: SitScope; setScope: (v: SitScope) => void; lgCode: string;
}) {
  const s = x.s, n = s.n, tot = q.h + q.a, few = n < SIT_MIN;
  const by = useMemo(() => goalBy(lh, la, q, p), [lh, la, q.min, q.h, q.a, p]);
  const pc = (k: number, base = n) => (base ? P(k / base) : "—");
  const rows: [string, number, number, number][] = [
    [`1 · ${H}`, s.home, p.home, n], ["X · Pareggio", s.draw, p.draw, n], [`2 · ${A}`, s.away, p.away, n],
    ...s.within.map((w): [string, number, number, number] => [`Gol entro ${theMin(w.t)}`, w.k, by(w.t), n]),
    ["Almeno un altro gol", s.more, p.more, n],
    ...[1, 2, 3, 4, 5].filter((k) => k >= tot).slice(0, 2).map((k): [string, number, number, number] => [`Over ${k},5`, s.over[k], p.over[k], n]),
    ...(q.h && q.a ? [] : [["Goal (GG)", s.btts, p.btts, n] as [string, number, number, number]]),
    [`Prossimo gol: ${H}`, s.nextH, p.nextH, s.nextN], [`Prossimo gol: ${A}`, s.nextA, p.nextA, s.nextN],
  ];
  const lgName = leagueName(lgCode);
  return (
    <div class="sit">
      <div class="sit-scope" role="group" aria-label="Quali partite">
        {([["auto", "Automatico"], ["league", lgName], ["all", "Tutti i campionati"]] as [SitScope, string][]).map(([k, l]) => (
          <button key={k} type="button" class={`chip${scope === k ? " on" : ""}`} aria-pressed={scope === k} onClick={() => setScope(k)}>{l}</button>
        ))}
      </div>
      <p class="lv-say sit-intro">{n
        ? <><b>{n.toLocaleString("it-IT")}</b> {n === 1 ? "partita" : "partite"} {sitWhere(x)}, {at(q.min, q.h, q.a)}.{few ? " Sono poche: numeri da leggere con cautela." : ""}</>
        : <>Nell'archivio nessuna partita {sitWhere(x)} {at(q.min, q.h, q.a)}.</>}</p>
      {n > 0 && <div class="tw"><table class={`t lv-t sit-t${few ? " few" : ""}`}>
        <thead><tr><th class="l">Da qui</th><th>Archivio</th><th>Modello</th><th>Accordo</th></tr></thead>
        <tbody>{rows.map(([k, c, mp, base]) => (
          <tr key={k}><td class="l">{k}</td><td><b>{pc(c, base)}</b></td><td>{P(mp)}</td><td>{base ? <Agree model={mp} p={c / base} n={base} /> : ""}</td></tr>
        ))}</tbody>
      </table></div>}
      <p class="note">Archivio: partite vere giocate prima di questa, dal 2021/22, con tutti i minuti dei gol; quelle che {at(q.min, q.h, q.a)} erano nella stessa situazione, e cosa è successo dopo. "Automatico" usa il campionato se le partite sono almeno {SIT_MIN}, altrimenti tutti. ✓: modello e archivio tornano (la differenza sta nel margine dell'archivio). ≠: non tornano, e si vede quale dei due è più alto. Sono letture del passato, non previsioni.</p>
    </div>
  );
}

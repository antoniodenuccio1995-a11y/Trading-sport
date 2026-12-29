// "Da seguire" (1.38): le partite del giorno con una percentuale tra le più alte. Stessi numeri della pagina partita.
import { useEffect, useMemo, useState } from "preact/hooks";
import { preListFor, usePreRules } from "../../data/alerts";
import { kickoffTime } from "../../data/dates";
import { localQuotes } from "../../data/personal";
import { teamName } from "../../data/store";
import { played, type Match } from "../../data/types";
import { HI, watchlist, type HiKey } from "../../stats/highlights";
import { preGoals } from "../../stats/implied";
import { Card, fmtPct } from "../components/common";
import { href } from "../router";

/** Sul telefono le prime tre: la lista delle partite deve restare a un colpo di dito. */
const first = () => (matchMedia("(max-width: 700px)").matches ? 3 : 5);
/** Etichette corte, le stesse delle colonne della lista. */
const TAG: Partial<Record<HiKey, string>> = { ht05: "Gol 1T", o25: "O2,5", gg: "GG", o15: "O1,5", u25: "U2,5" };
export interface Follow { m: Match; tags: { k: HiKey; p: number }[]; rules: string[] }
/** Le partite delle tue regole "Prima del via" (con il nome della regola), poi quelle con una percentuale verde. */
export function useFollow(matches: Match[], day: number): { list: Follow[]; green: Set<number>; rules: number } {
  const pre = usePreRules(), on = pre.filter((r) => r.on);
  const watch = useMemo(() => watchlist(matches, (m) => preGoals(m, null, localQuotes(m.id))), [matches]);
  // le regole sul passato rileggono l'archivio: si calcolano un attimo dopo, la lista delle partite non aspetta
  const [byRule, setByRule] = useState<Map<number, string[]>>(new Map());
  const names = JSON.stringify(on);
  useEffect(() => {
    if (!on.length || !matches.length) { setByRule(new Map()); return; }
    const t = setTimeout(() => {
      const out = new Map<number, string[]>();
      for (const r of on) for (const { m } of preListFor(r, day).list) out.set(m.id, [...(out.get(m.id) ?? []), r.name]);
      setByRule(out);
    }, 30);
    return () => clearTimeout(t);
  }, [names, matches, day]);
  const list = useMemo(() => {
    const tags = new Map(watch.map((w) => [w.m.id, w.tags]));
    const mine = matches.filter((m) => byRule.has(m.id) && !played(m)).sort((a, b) => (a.ko ?? 0) - (b.ko ?? 0));
    return [...mine.map((m) => ({ m, tags: tags.get(m.id) ?? [], rules: byRule.get(m.id)! })), ...watch.filter((w) => !byRule.has(w.m.id)).map((w) => ({ m: w.m, tags: w.tags, rules: [] }))];
  }, [watch, byRule, matches]);
  return { list, green: new Set(watch.map((w) => w.m.id)), rules: on.length };
}

export function WatchList({ list, rules }: { list: Follow[]; rules: number }) {
  const [all, setAll] = useState(false), FIRST = first();
  if (!list.length) return null;
  return (
    <Card title="Da seguire" cid="home.seguire" right={<span class="muted">{list.length} {list.length === 1 ? "partita" : "partite"}</span>}>
      <div class="wl">{(all ? list : list.slice(0, FIRST)).map(({ m, tags, rules: names }) => (
        <a key={m.id} class="wl-row" href={href(["partita", m.id])}>
          <span class="wl-ko">{kickoffTime(m.ko)}</span>
          <span class="wl-m">{teamName(m.h)} – {teamName(m.a)}{names.length > 0 && <small class="wl-rule">{names.join(" · ")}</small>}</span>
          <span class="wl-tags">{tags.map((t) => <span key={t.k} class="h5" title={HI[t.k].label}>{TAG[t.k]} <b>{fmtPct(t.p * 100)}</b></span>)}</span>
        </a>
      ))}</div>
      {list.length > FIRST && <button type="button" class="link-btn" onClick={() => setAll(!all)}>{all ? "Mostra meno" : `Mostra tutte (${list.length})`}</button>}
      <p class="note">Verde: tra le percentuali più alte. Non vuol dire conveniente: conta la quota.{!rules && <> <a href="#/impostazioni">Scegli cosa cercare</a></>}</p>
    </Card>
  );
}

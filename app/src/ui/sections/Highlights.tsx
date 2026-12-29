// "Da seguire" (1.38): le partite del giorno con una percentuale tra le più alte. Stessi numeri della pagina partita.
import { useMemo, useState } from "preact/hooks";
import { kickoffTime } from "../../data/dates";
import { localQuotes } from "../../data/personal";
import { teamName } from "../../data/store";
import type { Match } from "../../data/types";
import { HI, watchlist, type HiKey } from "../../stats/highlights";
import { preGoals } from "../../stats/implied";
import { Card, fmtPct } from "../components/common";
import { href } from "../router";

/** Sul telefono le prime tre: la lista delle partite deve restare a un colpo di dito. */
const first = () => (matchMedia("(max-width: 700px)").matches ? 3 : 5);
/** Etichette corte, le stesse delle colonne della lista. */
const TAG: Partial<Record<HiKey, string>> = { ht05: "Gol 1T", o25: "O2,5", gg: "GG", o15: "O1,5", u25: "U2,5" };
export function WatchList({ matches }: { matches: Match[] }) {
  const [all, setAll] = useState(false), FIRST = first();
  const list = useMemo(() => watchlist(matches, (m) => preGoals(m, null, localQuotes(m.id))), [matches]);
  if (!list.length) return null;
  return (
    <Card title="Da seguire" cid="home.seguire" right={<span class="muted">{list.length} {list.length === 1 ? "partita" : "partite"}</span>}>
      <div class="wl">{(all ? list : list.slice(0, FIRST)).map(({ m, tags }) => (
        <a key={m.id} class="wl-row" href={href(["partita", m.id])}>
          <span class="wl-ko">{kickoffTime(m.ko)}</span>
          <span class="wl-m">{teamName(m.h)} – {teamName(m.a)}</span>
          <span class="wl-tags">{tags.map((t) => <span key={t.k} class="h5" title={HI[t.k].label}>{TAG[t.k]} <b>{fmtPct(t.p * 100)}</b></span>)}</span>
        </a>
      ))}</div>
      {list.length > FIRST && <button type="button" class="link-btn" onClick={() => setAll(!all)}>{all ? "Mostra meno" : `Mostra tutte (${list.length})`}</button>}
      <p class="note">Verde: percentuale tra le più alte, solo una partita su sette ci arriva. Alta non vuol dire conveniente: conta la quota, la soglia è nella pagina della partita.</p>
    </Card>
  );
}

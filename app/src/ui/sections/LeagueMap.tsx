// Mappa dei campionati: i continenti (forme Natural Earth, generate da tools/geo-gen) con i paesi che hanno un campionato
// nell'app colorati. Tocchi un paese (o il suo nome sotto la mappa) e compaiono i suoi campionati.
// Le forme si caricano a parte, solo quando serve la mappa, per non appesantire l'apertura dell'app.
import { useEffect, useMemo, useState } from "preact/hooks";
import type { League } from "../../data/types";
import { Flag } from "../components/badge";
import { Card, Seg, useStore, usePref } from "../components/common";
import { href } from "../router";

type Geo = typeof import("../../data/geo/mappa");
type View = "europa" | "mondo";

/** Paesi con almeno un campionato e una forma sulla mappa, nell'ordine del menu. */
export function countriesOnMap(leagues: League[], shapes: Record<string, unknown>) {
  const m = new Map<string, { code: string; name: string; leagues: League[] }>();
  for (const l of leagues) {
    if (!shapes[l.country]) continue;
    const c = m.get(l.country) ?? m.set(l.country, { code: l.country, name: l.countryName, leagues: [] }).get(l.country)!;
    c.leagues.push(l);
  }
  return [...m.values()];
}

export function LeagueMap() {
  const s = useStore();
  const [geo, setGeo] = useState<Geo | null>(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = usePref<View>("mapView", "europa");
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => { import("../../data/geo/mappa").then(setGeo).catch(() => setFailed(true)); }, []);

  const list = useMemo(() => (geo ? countriesOnMap(s.leagues, geo.COUNTRIES) : []), [geo, s.leagues]);
  if (!s.leagues.length) return null;
  const picked = list.find((c) => c.code === sel) ?? null;
  const toggle = (code: string) => setSel(sel === code ? null : code);
  const vb = geo ? (view === "mondo" ? geo.VIEW_WORLD : geo.VIEW_EUROPE) : null;

  return (
    <Card title="Campionati sulla mappa" cid="home.mappa" right={<Seg label="Zona della mappa" value={view} onChange={setView} options={[["europa", "Europa"], ["mondo", "Mondo"]]} />}>
      {failed && <p class="empty">Mappa non disponibile senza connessione. Riprova più tardi.</p>}
      {!geo && !failed && <div class="lmap-box" aria-busy="true" />}
      {geo && vb && (
        <svg class={`lmap ${view}`} viewBox={vb.join(" ")} role="group" aria-label={`Mappa: ${list.length} paesi con campionati`}>
          {geo.CONTINENTS.map((c, i) => <path key={c.key} class={`ct ct${i}`} d={c.d} />)}
          {list.map((c) => (
            <path
              key={c.code}
              class={`cn${c.code === sel ? " on" : ""}`}
              d={geo.COUNTRIES[c.code].d}
              role="button"
              tabIndex={0}
              aria-pressed={c.code === sel}
              aria-label={`${c.name}: ${c.leagues.length === 1 ? "1 campionato" : `${c.leagues.length} campionati`}`}
              onClick={() => toggle(c.code)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(c.code); } }}
            ><title>{c.name}</title></path>
          ))}
          {view === "mondo" && geo.CONTINENTS.map((c) => <text key={c.key} class="ct-label" x={c.x} y={c.y}>{c.name}</text>)}
        </svg>
      )}
      {geo && (
        <>
          <div class="lmap-countries" role="group" aria-label="Paesi">
            {list.map((c) => (
              <button type="button" key={c.code} class={`chip${c.code === sel ? " on" : ""}`} aria-pressed={c.code === sel} onClick={() => toggle(c.code)}>
                <Flag country={c.code} size={12} />{c.name}
              </button>
            ))}
          </div>
          {picked
            ? <div class="lmap-leagues"><b>{picked.name}</b>{picked.leagues.map((l) => <a key={l.code} class="btn" href={href(["lega", l.code])}>{l.name}</a>)}</div>
            : <p class="muted lmap-hint">Tocca un paese colorato per vedere i suoi campionati.</p>}
          <p class="note lmap-src">Forme: Natural Earth (dominio pubblico).</p>
        </>
      )}
    </Card>
  );
}

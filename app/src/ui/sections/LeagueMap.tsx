// Il globo dei campionati: la Terra in 3D (forme Natural Earth, generate da tools/geo-gen) con confini, laghi, fiumi,
// ghiacci e atmosfera; i paesi che hanno un campionato nell'app sono colorati e hanno una luce che pulsa.
// Gira piano da solo; col dito o col mouse lo giri, con la rotellina, due dita o + e − ti avvicini.
// Filtri per continente: quelli senza campionati sono "da sbloccare". Tocchi un paese (sul globo o il suo nome) e il
// globo si gira verso di lui e mostra i campionati. Le forme si caricano a parte; il disegno si ferma quando non si vede.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { todayDay } from "../../data/dates";
import type { League } from "../../data/types";
import { Flag } from "../components/badge";
import { Card, useStore } from "../components/common";
import { href } from "../router";
import { centerScale, clipCap, clipRing, parseRings, perspective, shortest, subsolar, type Ring } from "./globe";
import { GLOBE_STYLE_EVENT, paletteFor, type Palette } from "./globePalettes";

type Geo = typeof import("../../data/geo/mappa");
interface Item { code: string; name: string; cont: string; leagues: League[] }

/** Paesi con almeno un campionato e una forma sul globo, nell'ordine del menu. */
export function countriesOnMap(leagues: League[], shapes: Record<string, { cont?: string }>): Item[] {
  const m = new Map<string, Item>();
  for (const l of leagues) {
    const sh = shapes[l.country];
    if (!sh) continue;
    const c = m.get(l.country) ?? m.set(l.country, { code: l.country, name: l.countryName, cont: sh.cont ?? "", leagues: [] }).get(l.country)!;
    c.leagues.push(l);
  }
  return [...m.values()];
}

/** Partite di oggi per campionato e per paese. */
export function todayCounts(matches: { lg: string }[], leagueByCode: Map<string, League>) {
  const byLeague = new Map<string, number>(), byCountry = new Map<string, number>();
  for (const m of matches) {
    const l = leagueByCode.get(m.lg);
    if (!l) continue;
    byLeague.set(l.code, (byLeague.get(l.code) ?? 0) + 1);
    byCountry.set(l.country, (byCountry.get(l.country) ?? 0) + 1);
  }
  return { byLeague, byCountry };
}

/** Continenti per i filtri (senza Antartide), con quanti campionati ci sono. */
export function continentFilters(continents: { key: string; name: string }[], list: Item[]) {
  return continents.filter((c) => c.key !== "Antarctica").map((c) => ({
    key: c.key, name: c.name, n: list.filter((x) => x.cont === c.key).reduce((s, x) => s + x.leagues.length, 0),
  }));
}

interface View { lon: number; lat: number; zoom: number }
const HOME: View = { lon: 10, lat: 38, zoom: 1 };
const ZMIN = 0.9, ZMAX = 6;
/** Dove guardare per ogni continente. */
const CONT_VIEW: Record<string, View> = {
  Europe: { lon: 14, lat: 50, zoom: 2 }, Asia: { lon: 92, lat: 35, zoom: 1.15 }, Africa: { lon: 18, lat: 3, zoom: 1.2 },
  "North America": { lon: -98, lat: 42, zoom: 1.2 }, "South America": { lon: -60, lat: -18, zoom: 1.3 }, Oceania: { lon: 140, lat: -25, zoom: 1.4 },
};
const RAD = Math.PI / 180;
const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const clampLat = (x: number) => Math.max(-80, Math.min(80, x));
const clampZ = (z: number) => Math.max(ZMIN, Math.min(ZMAX, z));
/** Avvicinarsi al globo è avvicinare la "macchina fotografica" a una palla, non ingrandire una lente:
 *  il bordo della Terra resta (quasi) dentro il riquadro, con l'atmosfera visibile negli angoli, e lo zoom
 *  viene dalla distanza D (in raggi terrestri). Il centro cresce proprio come lo zoom. */
const D1 = 4.2, CS1 = centerScale(D1), RMAX = 1.12;
export const limbRadius = (base: number, zoom: number) => base * Math.min(zoom, RMAX);
export const camDist = (zoom: number) => {
  const cs = (zoom * CS1) / Math.min(zoom, RMAX);
  return (cs * cs + 1) / (cs * cs - 1);
};
type Api = { select: (code: string | null) => void; zoom: (f: number) => void; home: () => void; cont: (key: string | null) => void };

/** day: il giorno scelto nella pagina Partite (le luci forti sono per i paesi che giocano quel giorno). */
export function LeagueMap({ day }: { day?: number }) {
  const s = useStore();
  const [geo, setGeo] = useState<Geo | null>(null);
  const [failed, setFailed] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [cont, setCont] = useState<string | null>(null);
  useEffect(() => { import("../../data/geo/mappa").then(setGeo).catch(() => setFailed(true)); }, []);
  const list = useMemo(() => (geo ? countriesOnMap(s.leagues, geo.COUNTRIES) : []), [geo, s.leagues]);
  const filters = useMemo(() => (geo ? continentFilters(geo.CONTINENTS, list) : []), [geo, list]);
  const now = todayDay(), d = day ?? now;
  const today = useMemo(() => todayCounts(s.byDay.get(d) ?? [], s.leagueByCode), [s.byDay, s.leagueByCode, d]);
  const tag = d === now ? "oggi" : d === now + 1 ? "domani" : d === now - 1 ? "ieri" : "partite";
  const globe = useRef<Api | null>(null);

  if (!s.leagues.length) return null;
  const picked = list.find((c) => c.code === sel) ?? null;
  const shown = cont ? list.filter((c) => c.cont === cont) : list;
  const fc = filters.find((f) => f.key === cont);
  const choose = (code: string | null) => {
    setSel(code);
    const c = list.find((x) => x.code === code);
    if (c && cont && c.cont !== cont) setCont(c.cont);
    globe.current?.select(code);
  };
  const pickCont = (key: string | null) => { setCont(key); setSel(null); if (key) globe.current?.cont(key); else globe.current?.home(); };
  // prima si sceglie il continente: un tocco su un paese col globo "aperto" apre il suo continente
  const toggle = (code: string) => {
    const c = list.find((x) => x.code === code);
    if (!cont && c) { pickCont(c.cont); return; }
    choose(sel === code ? null : code);
  };
  const locked = filters.filter((f) => !f.n).map((f) => f.key);

  return (
    <Card title="Campionati nel mondo" cid="home.mappa">
      {failed && <p class="empty">Globo non disponibile senza connessione. Riprova più tardi.</p>}
      {geo && (
        <div class="cfilter" role="group" aria-label="Continenti">
          {filters.map((f) => (
            <button type="button" key={f.key} class={`${cont === f.key ? "on" : ""}${f.n ? "" : " locked"}`} aria-pressed={cont === f.key}
              aria-label={f.n ? `${f.name}: ${f.n === 1 ? "1 campionato" : `${f.n} campionati`}` : `${f.name}: da sbloccare`} onClick={() => pickCont(cont === f.key ? null : f.key)}>
              <span>{!f.n && <Lock />}{f.name}{f.n > 0 && <b>{f.n}</b>}</span>
            </button>
          ))}
        </div>
      )}
      <div class="globe-wrap">
        <div class="globe-stage">
          {!geo && !failed && <div class="globe-box" aria-busy="true" />}
          {geo && <Globe geo={geo} list={list} sel={sel} cont={cont} today={today.byCountry} locked={locked} onPick={toggle} onCont={pickCont} api={globe} />}
          {geo && (
            <div class="globe-ctl" role="group" aria-label="Comandi del globo">
              <button type="button" class="btn" aria-label="Avvicina" onClick={() => globe.current?.zoom(1.4)}>+</button>
              <button type="button" class="btn" aria-label="Allontana" onClick={() => globe.current?.zoom(1 / 1.4)}>−</button>
              <button type="button" class="btn" aria-label="Torna sull'Europa" title="Torna sull'Europa" onClick={() => { setSel(null); setCont(null); globe.current?.home(); }}>
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.8" /><circle cx="12" cy="12" r="2.5" fill="currentColor" /></svg>
              </button>
            </div>
          )}
        </div>
        {geo && (
          <div class="globe-side">
            {!cont
              ? <p class="lmap-pick"><b>Prima scegli un continente</b> <span>Toccalo sul globo o nei pulsanti qui sopra: si apriranno i suoi paesi e i campionati. Il lucchetto giallo indica i continenti da sbloccare.</span></p>
              : fc && !fc.n
              ? <p class="globe-locked"><Lock /> <span><b>{fc.name}: da sbloccare.</b> Ancora nessun campionato di questo continente. Quando ne aggiungeremo uno, i suoi paesi si accenderanno qui.</span></p>
              : (
                <div class="lmap-countries explode" key={cont} role="group" aria-label={`Paesi: ${fc?.name ?? ""}`}>
                  {shown.map((c, i) => (
                    <button type="button" key={c.code} class={c.code === sel ? "on" : ""} style={{ "--i": i }} aria-pressed={c.code === sel} onClick={() => toggle(c.code)}>
                      <span><Flag country={c.code} size={14} />{c.name}{today.byCountry.get(c.code) ? <em class="today" title="Partite del giorno scelto">{today.byCountry.get(c.code)} {tag}</em> : <i>{c.leagues.length}</i>}</span>
                    </button>
                  ))}
                </div>
              )}
            {picked
              ? <div class="lmap-leagues"><b>{picked.name}</b>{picked.leagues.map((l) => <a key={l.code} class="btn" href={href(["lega", l.code])}>{l.name}{today.byLeague.get(l.code) ? <small class="today">{today.byLeague.get(l.code)} {tag}</small> : null}</a>)}</div>
              : cont && !(fc && !fc.n) && <p class="muted lmap-hint">Tocca un paese acceso, sul globo o qui sopra, per vedere i suoi campionati.{today.byCountry.size > 0 && ` I paesi con le luci più forti giocano ${d === now ? "oggi" : d === now + 1 ? "domani" : d === now - 1 ? "ieri" : "nel giorno scelto"}.`}</p>}
            <p class="note lmap-src">Forme: Natural Earth (dominio pubblico).</p>
          </div>
        )}
      </div>
    </Card>
  );
}

const Lock = () => (
  <svg class="lock" viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="1.5" fill="currentColor" /><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2.2" /></svg>
);

interface GlobeProps {
  geo: Geo; list: Item[]; sel: string | null; cont: string | null; today: Map<string, number>; locked: string[];
  onPick: (code: string) => void; onCont: (key: string) => void; api: { current: Api | null };
}

/** Lucchetto al neon giallo fluo, centrato in (x, y), alto circa 1,2·s. */
function neonLock(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, glow: number, light: boolean) {
  const body = new Path2D(), shackle = new Path2D(), hole = new Path2D();
  const w = s * 1.1, h = s * 0.8, top = y - s * 0.05, r = s * 0.16;
  body.moveTo(x - w / 2 + r, top); body.arcTo(x + w / 2, top, x + w / 2, top + h, r); body.arcTo(x + w / 2, top + h, x - w / 2, top + h, r);
  body.arcTo(x - w / 2, top + h, x - w / 2, top, r); body.arcTo(x - w / 2, top, x + w / 2, top, r); body.closePath();
  const sr = s * 0.34;
  shackle.moveTo(x - sr, top); shackle.lineTo(x - sr, top - s * 0.3); shackle.arc(x, top - s * 0.3, sr, Math.PI, 0); shackle.lineTo(x + sr, top);
  hole.arc(x, top + h * 0.42, s * 0.09, 0, 7); hole.moveTo(x, top + h * 0.5); hole.lineTo(x, top + h * 0.74);
  const tube = light ? "#c99700" : "#f6ff3b", core = light ? "#ffe45c" : "#fffde6";
  ctx.save();
  ctx.lineJoin = ctx.lineCap = "round";
  ctx.shadowColor = light ? "rgba(201,151,0,.55)" : "rgba(238,255,0,.95)"; ctx.shadowBlur = glow;
  ctx.fillStyle = light ? "rgba(255,214,0,.22)" : "rgba(230,255,0,.16)"; ctx.fill(body);
  ctx.strokeStyle = tube; ctx.lineWidth = Math.max(2, s * 0.13);
  ctx.stroke(shackle); ctx.stroke(body); ctx.lineWidth = Math.max(1.6, s * 0.09); ctx.stroke(hole);
  ctx.shadowBlur = 0; ctx.strokeStyle = core; ctx.lineWidth = Math.max(0.8, s * 0.045);
  ctx.stroke(shackle); ctx.stroke(body); ctx.stroke(hole);
  ctx.restore();
}

function Globe({ geo, list, sel, cont, today, locked, onPick, onCont, api }: GlobeProps) {
  const cv = useRef<HTMLCanvasElement>(null);
  const live = useRef({ sel, list, onPick, cont, today, locked, onCont });
  live.current = { sel, list, onPick, cont, today, locked, onCont };
  const kick = useRef<() => void>(() => {});
  useEffect(() => kick.current(), [sel, cont, list, today, locked]);

  useEffect(() => {
    const canvas = cv.current!;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const continents = geo.CONTINENTS.map((c) => ({ ...c, rings: parseRings(c.d) }));
    const countries = new Map<string, { rings: Ring[]; lon: number; lat: number }>(
      Object.entries(geo.COUNTRIES).map(([k, c]) => [k, { rings: parseRings(c.d), lon: c.lon, lat: c.lat }]));
    const borders = parseRings(geo.BORDERS), rivers = parseRings(geo.RIVERS), lakes = parseRings(geo.LAKES), ice = parseRings(geo.ICE);
    const landDots = decodeDots(geo.LAND_DOTS, geo.DOT_LAT0, geo.DOT_STEP);
    const cities = Float64Array.from(geo.CITIES.split(" ").map(Number));
    const graticule: Ring[] = [];
    for (let lon = -180; lon < 180; lon += 15) { const r = new Float64Array(2 * 35); for (let i = 0; i < 35; i++) { r[2 * i] = lon; r[2 * i + 1] = -85 + i * 5; } graticule.push(r); }
    for (let lat = -75; lat <= 75; lat += 15) { const r = new Float64Array(2 * 73); for (let i = 0; i < 73; i++) { r[2 * i] = -180 + i * 5; r[2 * i + 1] = lat; } graticule.push(r); }
    // stelle fisse attorno al globo (sempre le stesse)
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const stars = Array.from({ length: 70 }, () => [rnd(), rnd(), rnd() * 1.1 + 0.3, rnd()] as const);

    const v: View = { ...HOME };
    let target: View | null = null;
    let lastUser = -1e9, size = 0, dpr = 1, raf = 0, visible = true;
    const t0 = performance.now(); let last = t0;
    let pal: Palette = paletteFor(canvas);
    const shapes = new Map<string, Path2D>();
    const contShapes = new Map<string, Path2D>();
    let lockHits: { key: string; x: number; y: number; r: number }[] = [];
    let shownCont: string | null = null, burstAt = -1e9; // "esplosione" quando si apre un continente

    const resize = () => {
      const w = canvas.parentElement!.clientWidth;
      dpr = Math.min(2, devicePixelRatio || 1);
      size = Math.max(200, Math.min(w, 560));
      canvas.style.width = canvas.style.height = `${size}px`;
      canvas.width = canvas.height = Math.round(size * dpr);
    };

    const draw = (now: number) => {
      const W = size, c = W / 2, R = limbRadius(W / 2 - 16, v.zoom);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, W);
      ctx.lineJoin = "round"; ctx.lineCap = "round";
      const rot = perspective(v.lon, v.lat, camDist(v.zoom));
      const poly = (rings: Ring[]) => {
        const p = new Path2D();
        for (const r of rings) {
          const xy = clipRing(r, rot);
          if (!xy) continue;
          p.moveTo(c + R * xy[0], c - R * xy[1]);
          for (let i = 2; i < xy.length; i += 2) p.lineTo(c + R * xy[i], c - R * xy[i + 1]);
          p.closePath();
        }
        return p;
      };
      const line = (rings: Ring[]) => {
        const p = new Path2D();
        for (const r of rings) {
          let pen = false;
          for (let i = 0; i < r.length; i += 2) {
            const q = rot(r[i], r[i + 1]);
            if (q[2] < 0) { pen = false; continue; }
            const x = c + R * q[0], y = c - R * q[1];
            if (pen) p.lineTo(x, y); else { p.moveTo(x, y); pen = true; }
          }
        }
        return p;
      };
      const glowStroke = (p: Path2D, color: string, w: number, glow: number) => {
        if (glow > 0) { ctx.globalAlpha = 0.22; ctx.strokeStyle = color; ctx.lineWidth = w + glow; ctx.stroke(p); ctx.globalAlpha = 1; }
        ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke(p);
      };

      // stelle (solo sui temi scuri) e alone
      if (pal.stars) {
        for (const [sx, sy, sr, tw] of stars) {
          const x = sx * W, y = sy * W;
          if ((x - c) ** 2 + (y - c) ** 2 < (R * 1.04) ** 2) continue;
          ctx.globalAlpha = 0.15 + 0.4 * (reduced() ? 0.6 : (Math.sin(now / 900 + tw * 20) + 1) / 2);
          ctx.fillStyle = pal.star; ctx.fillRect(x, y, sr, sr);
        }
        ctx.globalAlpha = 1;
      }
      const halo = ctx.createRadialGradient(c, c, R * 0.96, c, c, R * 1.16);
      halo.addColorStop(0, pal.atmo); halo.addColorStop(0.35, pal.atmo2); halo.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(c, c, R * 1.16, 0, 7); ctx.fill();

      ctx.save();
      ctx.beginPath(); ctx.arc(c, c, R, 0, 7); ctx.clip();
      // oceano
      const sea = ctx.createRadialGradient(c - R * 0.35, c - R * 0.4, R * 0.05, c, c, R);
      sea.addColorStop(0, pal.sea2); sea.addColorStop(1, pal.sea);
      ctx.fillStyle = sea; ctx.fillRect(c - R, c - R, 2 * R, 2 * R);
      ctx.strokeStyle = pal.grid; ctx.lineWidth = 0.6; ctx.stroke(line(graticule));
      // terre
      const chosenCont = live.current.cont;
      for (const k of continents) {
        const p = poly(k.rings);
        const isIce = k.key === "Antarctica", on = chosenCont === k.key;
        ctx.fillStyle = isIce ? pal.ice : on ? pal.landOn : pal.land;
        ctx.fill(p);
        glowStroke(p, on ? pal.coastOn : pal.coast, pal.coastW, on ? pal.coastGlow + 3 : pal.coastGlow);
        contShapes.set(k.key, p);
      }
      const iceP = poly(ice); ctx.fillStyle = pal.ice; ctx.fill(iceP); glowStroke(iceP, pal.coast, pal.coastW * 0.8, 0);
      // terre a punti
      if (pal.dots) {
        const sz = Math.max(1, Math.min(3, R / 200));
        ctx.fillStyle = pal.dots;
        for (let i = 0; i < landDots.length; i += 2) {
          const q = rot(landDots[i], landDots[i + 1]);
          if (q[2] < 0.02) continue;
          ctx.globalAlpha = 0.3 + 0.7 * q[2];
          ctx.fillRect(c + R * q[0] - sz / 2, c - R * q[1] - sz / 2, sz, sz);
        }
        ctx.globalAlpha = 1;
      }
      // punti agli incroci del reticolo
      if (pal.gridDots) {
        ctx.fillStyle = pal.gridDots;
        for (let lon = -180; lon < 180; lon += 15) for (let lat = -75; lat <= 75; lat += 15) {
          const q = rot(lon, lat);
          if (q[2] < 0.05) continue;
          ctx.globalAlpha = 0.25 + 0.6 * q[2]; ctx.beginPath(); ctx.arc(c + R * q[0], c - R * q[1], 1.4, 0, 7); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = pal.lake; ctx.fill(poly(lakes));
      ctx.globalAlpha = pal.riverA; ctx.strokeStyle = pal.river; ctx.lineWidth = 0.7; ctx.stroke(line(rivers)); ctx.globalAlpha = 1;
      ctx.globalAlpha = pal.borderA; ctx.strokeStyle = pal.border; ctx.lineWidth = 0.6; ctx.stroke(line(borders)); ctx.globalAlpha = 1;
      // paesi con campionato
      shapes.clear();
      const { sel: chosen, list: lst } = live.current;
      for (const { code } of lst) {
        const p = poly(countries.get(code)!.rings);
        shapes.set(code, p);
        // riempimento leggero e contorno luminoso (il giallo pieno confondeva sul telefono)
        const on = code === chosen;
        ctx.globalAlpha = on ? 0.42 : 0.2; ctx.fillStyle = pal.hot; ctx.fill(p); ctx.globalAlpha = 1;
        ctx.shadowColor = pal.hot; ctx.shadowBlur = on ? 12 : 5;
        ctx.strokeStyle = pal.hot; ctx.lineWidth = on ? 2.2 : 1.3; ctx.stroke(p); ctx.shadowBlur = 0;
        ctx.globalAlpha = on ? 0.9 : 0.6; ctx.strokeStyle = on ? pal.hotEdgeOn : pal.hotEdge; ctx.lineWidth = 0.6; ctx.stroke(p); ctx.globalAlpha = 1;
      }
      // notte: la parte della Terra senza Sole adesso, con il crepuscolo sfumato (quindici calotte una dentro l'altra, un grado di differenza)
      const sun = subsolar(new Date(Math.floor(Date.now() / 60000) * 60000)); // una volta al minuto
      const anti: [number, number] = [((sun[0] + 360) % 360) - 180, -sun[1]];
      ctx.fillStyle = pal.night;
      for (let rad = 92; rad >= 78; rad -= 1) {
        const xy = clipCap(anti, rad, rot);
        if (!xy) continue;
        const p = new Path2D();
        p.moveTo(c + R * xy[0], c - R * xy[1]);
        for (let i = 2; i < xy.length; i += 2) p.lineTo(c + R * xy[i], c - R * xy[i + 1]);
        p.closePath();
        ctx.fill(p);
      }
      // luci delle città: piene dove è notte, deboli di giorno
      if (pal.city) {
        const sl = Math.sin(sun[1] * RAD), cl = Math.cos(sun[1] * RAD);
        const big = Math.max(1, Math.min(2.2, R / 230));
        ctx.fillStyle = pal.city;
        for (let i = 0; i < cities.length; i += 2) {
          const q = rot(cities[i], cities[i + 1]);
          if (q[2] < 0.03) continue;
          const la = cities[i + 1] * RAD, sunUp = Math.sin(la) * sl + Math.cos(la) * cl * Math.cos((cities[i] - sun[0]) * RAD);
          const night = Math.max(0, Math.min(1, (0.06 - sunUp) / 0.14));
          const a = (pal.cityDay + (1 - pal.cityDay) * night) * Math.min(1, q[2] * 2.5);
          const x = c + R * q[0], y = c - R * q[1];
          if (night > 0.3) { ctx.globalAlpha = a * 0.22; ctx.beginPath(); ctx.arc(x, y, 3.2 * big, 0, 7); ctx.fill(); }
          ctx.globalAlpha = a; ctx.fillRect(x - big * 0.6, y - big * 0.6, big * 1.2, big * 1.2);
        }
        ctx.globalAlpha = 1;
      }
      // luce del Sole: riflesso sul mare dove il Sole è alto, ombra sul bordo dalla parte opposta
      const sv = rot(sun[0], sun[1]);
      const sx = c + R * sv[0] * (sv[2] >= 0 ? 1 : 1 / Math.max(1e-6, Math.hypot(sv[0], sv[1]))), sy = c - R * sv[1] * (sv[2] >= 0 ? 1 : 1 / Math.max(1e-6, Math.hypot(sv[0], sv[1])));
      const lit = ctx.createRadialGradient(sx, sy, 0, sx, sy, R * 1.6);
      lit.addColorStop(0, pal.spec); lit.addColorStop(0.35, "rgba(255,255,255,0)"); lit.addColorStop(0.75, "rgba(0,0,0,0.08)"); lit.addColorStop(1, pal.rim);
      ctx.fillStyle = lit; ctx.fillRect(c - R, c - R, 2 * R, 2 * R);
      if (sv[2] > 0) { // scintillio del Sole sull'acqua
        const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, R * 0.18);
        g.addColorStop(0, `rgba(255,255,255,${(0.28 * sv[2]).toFixed(3)})`); g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.globalCompositeOperation = "lighter"; ctx.fillStyle = g; ctx.fillRect(sx - R * 0.2, sy - R * 0.2, R * 0.4, R * 0.4); ctx.globalCompositeOperation = "source-over";
      }
      const edge = ctx.createRadialGradient(c, c, R * 0.7, c, c, R);
      edge.addColorStop(0, "rgba(0,0,0,0)"); edge.addColorStop(1, pal.rim);
      ctx.fillStyle = edge; ctx.fillRect(c - R, c - R, 2 * R, 2 * R);
      ctx.restore();
      // bordo luminoso dell'atmosfera (luce di contorno)
      ctx.strokeStyle = pal.limb;
      if (pal.limbGlow) { ctx.globalAlpha = 0.18; ctx.lineWidth = pal.limbW + pal.limbGlow; ctx.beginPath(); ctx.arc(c, c, R, 0, 7); ctx.stroke(); ctx.globalAlpha = 0.35; ctx.lineWidth = pal.limbW + pal.limbGlow / 2.5; ctx.stroke(); }
      ctx.globalAlpha = 0.9; ctx.lineWidth = pal.limbW; ctx.beginPath(); ctx.arc(c, c, R, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;

      // luci sui paesi: più forti (con un'onda che si allarga) dove si gioca oggi
      const tday = live.current.today;
      const pulse = reduced() ? 0.5 : (Math.sin((now - t0) / 450) + 1) / 2;
      if (chosenCont !== shownCont) { shownCont = chosenCont; burstAt = chosenCont && !reduced() ? now : -1e9; }
      const bt = (now - burstAt) / 1400; // esplosione: 1,4 secondi dopo la scelta del continente
      for (const { code, cont: cc } of lst) {
        const cn = countries.get(code)!, q = rot(cn.lon, cn.lat);
        if (q[2] < 0.05) continue;
        const x = c + R * q[0], y = c - R * q[1], on = code === chosen, live_ = (tday.get(code) ?? 0) > 0;
        if (bt < 1 && cc === chosenCont) { // anelli che si aprono dal paese
          for (const d of [0, 0.22]) {
            const t = (bt - d) / (1 - d); if (t <= 0) continue;
            const e = 1 - (1 - t) ** 3;
            ctx.globalAlpha = (1 - t) * q[2]; ctx.strokeStyle = d ? pal.hotEdgeOn : pal.hot; ctx.lineWidth = 2.5 * (1 - t) + 0.5;
            ctx.beginPath(); ctx.arc(x, y, 4 + e * 44, 0, 7); ctx.stroke();
          }
        }
        if (live_ && !reduced()) {
          const w = ((now - t0) / 1600) % 1; // onda: 1,6 secondi
          ctx.globalAlpha = (1 - w) * 0.9 * q[2]; ctx.strokeStyle = pal.hot; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(x, y, 5 + w * 26, 0, 7); ctx.stroke();
        }
        ctx.globalAlpha = (on || live_ ? 0.4 : 0.16) * (1 - pulse) * q[2];
        ctx.fillStyle = pal.hot; ctx.beginPath(); ctx.arc(x, y, (on || live_ ? 7 : 4) + pulse * (on || live_ ? 13 : 8), 0, 7); ctx.fill();
        ctx.globalAlpha = q[2];
        ctx.fillStyle = on ? pal.hotEdgeOn : pal.dot; ctx.beginPath(); ctx.arc(x, y, on ? 4 : 2.6, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
      // lucchetti al neon sui continenti ancora da sbloccare
      const lk = live.current.locked, light = !pal.stars;
      const flick = reduced() ? 1 : 0.82 + 0.18 * Math.sin((now - t0) / 620) + (Math.sin((now - t0) / 97) > 0.985 ? -0.35 : 0);
      lockHits = [];
      const lockAt = new Map<string, number>();
      for (const k of continents) {
        if (!lk.includes(k.key)) continue;
        const q = rot(k.lon, k.lat);
        if (q[2] < 0.25) continue;
        const on = chosenCont === k.key;
        const s = Math.min(46, (on ? 30 : 20) * Math.max(0.9, Math.min(1.6, v.zoom)) * (0.55 + 0.45 * q[2]));
        const x = c + R * q[0], y = c - R * q[1] - s * 0.35;
        ctx.globalAlpha = Math.min(1, (q[2] - 0.25) * 4);
        neonLock(ctx, x, y, s, (on ? 26 : 16) * flick, light);
        lockHits.push({ key: k.key, x: x * dpr, y: y * dpr, r: Math.max(22, s) * dpr });
        lockAt.set(k.key, s);
      }
      ctx.globalAlpha = 1;
      if (v.zoom < 1.9) {
        ctx.font = `600 ${Math.round(11 + v.zoom * 2)}px ${pal.font}`; ctx.textAlign = "center"; ctx.fillStyle = pal.label;
        for (const k of continents) {
          if (k.key === "Antarctica") continue;
          const q = rot(k.lon, k.lat);
          if (q[2] < 0.55) continue;
          ctx.globalAlpha = Math.min(1, (q[2] - 0.55) * 4);
          const ls = lockAt.get(k.key);
          ctx.fillText(k.name.toUpperCase(), c + R * q[0], c - R * q[1] + (ls ? ls * 0.95 + 6 : 0));
        }
        ctx.globalAlpha = 1;
      }
      // nomi dei paesi del continente aperto, quando ci si avvicina (senza sovrapposizioni)
      if (chosenCont && v.zoom >= 1.5) {
        const fs = Math.round(Math.min(14, 9 + v.zoom * 1.5));
        ctx.font = `700 ${fs}px ${pal.font}`; ctx.textAlign = "center"; ctx.textBaseline = "top";
        const boxes: [number, number, number, number][] = [];
        const order = lst.filter((x) => x.cont === chosenCont)
          .sort((a, b) => (a.code === chosen ? -1 : b.code === chosen ? 1 : (tday.get(b.code) ?? 0) - (tday.get(a.code) ?? 0)));
        ctx.lineJoin = "round";
        for (const it of order) {
          const cn = countries.get(it.code)!, q = rot(cn.lon, cn.lat);
          if (q[2] < 0.2) continue;
          const t = it.name.toUpperCase(), w = ctx.measureText(t).width, x = c + R * q[0], y = c - R * q[1] + 7;
          const b: [number, number, number, number] = [x - w / 2 - 3, y - 2, x + w / 2 + 3, y + fs + 2];
          const inside = (px: number, py: number) => (px - c) ** 2 + (py - c) ** 2 < (R * 0.96) ** 2;
          if (!inside(b[0], b[1]) || !inside(b[2], b[1]) || !inside(b[0], b[3]) || !inside(b[2], b[3]) || b[0] < 2 || b[2] > W - 2 || b[3] > W - 2 || boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) continue;
          boxes.push(b);
          ctx.globalAlpha = Math.min(1, (q[2] - 0.2) * 4) * Math.min(1, (v.zoom - 1.5) * 4);
          ctx.strokeStyle = pal.stars ? "rgba(2,8,24,.85)" : "rgba(255,255,255,.9)"; ctx.lineWidth = 3.5; ctx.strokeText(t, x, y);
          ctx.fillStyle = it.code === chosen ? pal.hotEdgeOn : pal.label; ctx.fillText(t, x, y);
        }
        ctx.globalAlpha = 1; ctx.textBaseline = "alphabetic";
      }
    };

    // dito e mouse: un puntatore gira, due puntatori avvicinano (pizzico)
    const pointers = new Map<number, { x: number; y: number }>();
    let moved = 0, pinch0 = 0, zoom0 = 1;
    // inerzia: lasciato il dito, il globo continua a girare e rallenta piano, come una palla vera
    let vel = { lon: 0, lat: 0, t: 0 }, spin: { lon: number; lat: number } | null = null;

    const tick = (now: number) => {
      raf = 0;
      // al massimo 30 disegni al secondo quando il globo gira da solo: meno batteria, stessa resa
      const busy = !!target || !!spin || pointers.size > 0 || now - lastUser < 300;
      if (!busy && now - last < 30) { if (visible && !document.hidden) raf = requestAnimationFrame(tick); return; }
      const dt = Math.min(64, now - last); last = now;
      if (target) {
        const k = 1 - Math.pow(0.0035, (dt / 1000) * 1.6);
        const dl = shortest(v.lon, target.lon);
        v.lon += dl * k; v.lat += (target.lat - v.lat) * k; v.zoom += (target.zoom - v.zoom) * k;
        if (Math.abs(dl) < 0.05 && Math.abs(target.lat - v.lat) < 0.05 && Math.abs(target.zoom - v.zoom) < 0.005) { v.lon = target.lon; v.lat = target.lat; v.zoom = target.zoom; target = null; }
      } else if (spin) {
        v.lon += spin.lon * dt; v.lat = clampLat(v.lat + spin.lat * dt);
        const f = Math.exp(-dt / 420); spin.lon *= f; spin.lat *= f;
        if (Math.abs(spin.lon) + Math.abs(spin.lat) < 0.002) spin = null;
        lastUser = now;
      } else if (!reduced() && pointers.size === 0 && now - lastUser > 4000 && !live.current.sel && !live.current.cont) {
        v.lon -= dt * 0.006; // circa 6° al secondo
      }
      v.lon = ((v.lon + 540) % 360) - 180;
      draw(now);
      // con "riduci movimento" e niente in corso il globo sta fermo: non serve ridisegnarlo
      if (reduced() && !target && !spin && pointers.size === 0) return;
      if (visible && !document.hidden) raf = requestAnimationFrame(tick);
    };
    const wake = () => { if (!raf && visible && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick); } };
    kick.current = wake;

    const radius = () => (size / 2 - 16) * v.zoom * CS1; // scala al centro del globo
    const dist = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    const down = (e: PointerEvent) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) moved = 0;
      if (pointers.size === 2) { pinch0 = dist(); zoom0 = v.zoom; moved = 99; }
      target = null; spin = null; vel = { lon: 0, lat: 0, t: performance.now() }; lastUser = performance.now();
    };
    const move = (e: PointerEvent) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (pointers.size >= 2) { if (pinch0 > 0) v.zoom = clampZ(zoom0 * (dist() / pinch0)); }
      else {
        moved += Math.abs(dx) + Math.abs(dy);
        if (moved > 4) { try { canvas.setPointerCapture(e.pointerId); } catch { /* già catturato */ } }
        const k = 57.3 / radius();
        v.lon -= dx * k; v.lat = clampLat(v.lat + dy * k);
        const tn = performance.now(), dtm = Math.max(8, tn - vel.t), a = Math.min(1, dtm / 60);
        vel = { lon: vel.lon * (1 - a) + (-dx * k / dtm) * a, lat: vel.lat * (1 - a) + (dy * k / dtm) * a, t: tn };
      }
      lastUser = performance.now(); wake();
    };
    const up = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      lastUser = performance.now();
      if (pointers.size === 0 && moved > 6 && moved < 99 && !reduced() && performance.now() - vel.t < 90) {
        const sp = Math.hypot(vel.lon, vel.lat), mx = 0.4; // al massimo 0,4° al millisecondo
        if (sp > 0.01) { spin = { lon: (vel.lon * Math.min(sp, mx)) / sp, lat: (vel.lat * Math.min(sp, mx)) / sp }; wake(); }
      }
      if (pointers.size > 0 || moved > 6) return;
      const r = canvas.getBoundingClientRect(), x = (e.clientX - r.left) * dpr, y = (e.clientY - r.top) * dpr;
      for (const h of lockHits) if (Math.hypot(h.x - x, h.y - y) <= h.r) { if (h.key !== live.current.cont) live.current.onCont(h.key); return; }
      for (const [code, p] of shapes) if (ctx.isPointInPath(p, x, y)) { live.current.onPick(code); return; }
      for (const [key, p] of contShapes) if (key !== "Antarctica" && key !== live.current.cont && ctx.isPointInPath(p, x, y)) { live.current.onCont(key); return; }
    };
    const cancel = (e: PointerEvent) => { pointers.delete(e.pointerId); };
    const wheel = (e: WheelEvent) => {
      const cur = (target ?? v).zoom;
      const z = clampZ(cur * Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0018)));
      if (z === cur) return; // al limite: lascia scorrere la pagina
      e.preventDefault();
      target = null; v.zoom = z; lastUser = performance.now(); wake();
    };
    const key = (e: KeyboardEvent) => {
      const step = 12 / v.zoom;
      if (e.key === "ArrowLeft") v.lon -= step; else if (e.key === "ArrowRight") v.lon += step;
      else if (e.key === "ArrowUp") v.lat = clampLat(v.lat + step); else if (e.key === "ArrowDown") v.lat = clampLat(v.lat - step);
      else if (e.key === "+" || e.key === "=") target = { ...v, zoom: clampZ(v.zoom * 1.4) };
      else if (e.key === "-") target = { ...v, zoom: clampZ(v.zoom / 1.4) };
      else return;
      e.preventDefault(); lastUser = performance.now(); wake();
    };
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", cancel);
    canvas.addEventListener("wheel", wheel, { passive: false });
    canvas.addEventListener("keydown", key);

    api.current = {
      select: (code) => {
        lastUser = performance.now();
        const cn = code ? countries.get(code) : null;
        if (cn) target = { lon: cn.lon, lat: clampLat(cn.lat), zoom: Math.max(v.zoom, 2.4) };
        wake();
      },
      cont: (k) => { lastUser = performance.now(); const t = k ? CONT_VIEW[k] : null; if (t) target = { ...t }; wake(); },
      zoom: (f) => { lastUser = performance.now(); target = { ...(target ?? v), zoom: clampZ((target ?? v).zoom * f) }; wake(); },
      home: () => { lastUser = -1e9; target = { ...HOME }; wake(); },
    };

    resize();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => { resize(); draw(performance.now()); wake(); }) : null;
    ro?.observe(canvas.parentElement!);
    const io = typeof IntersectionObserver === "function" ? new IntersectionObserver((es) => { visible = es.some((x) => x.isIntersecting); wake(); }) : null;
    io?.observe(canvas);
    const vis = () => wake();
    document.addEventListener("visibilitychange", vis);
    const mo = new MutationObserver(() => { pal = paletteFor(canvas); wake(); });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const restyle = () => { pal = paletteFor(canvas); draw(performance.now()); wake(); };
    addEventListener(GLOBE_STYLE_EVENT, restyle);
    draw(performance.now());
    wake();
    return () => {
      cancelAnimationFrame(raf); ro?.disconnect(); io?.disconnect(); mo.disconnect();
      document.removeEventListener("visibilitychange", vis);
      removeEventListener(GLOBE_STYLE_EVENT, restyle);
      canvas.removeEventListener("wheel", wheel);
      api.current = null; kick.current = () => {};
    };
  }, [geo]);

  return (
    <canvas
      ref={cv}
      class="globe"
      tabIndex={0}
      role="img"
      aria-label={`Globo con ${list.length} paesi accesi: ${list.map((c) => c.name).join(", ")}. Frecce per girarlo, + e − per avvicinarlo.`}
      data-sel={sel ?? ""}
    />
  );
}

/** Terre a punti: dai bit (base64) alle coppie lon, lat. Stesse righe del generatore (tools/geo-gen/gen.mjs). */
export function decodeDots(b64: string, lat0: number, step: number): Float64Array {
  const bin = atob(b64), out: number[] = [];
  let k = 0;
  for (let lat = lat0; lat <= -lat0 + 1e-9; lat += step) {
    const n = Math.max(1, Math.round(360 * Math.cos(lat * RAD)));
    for (let i = 0; i < n; i++, k++) if (bin.charCodeAt(k >> 3) & (1 << (k & 7))) out.push(-180 + ((i + 0.5) * 360) / n, lat);
  }
  return Float64Array.from(out);
}

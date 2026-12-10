// Il globo dei campionati: la Terra in 3D (forme Natural Earth, generate da tools/geo-gen) con i paesi che hanno un
// campionato nell'app colorati e una luce che pulsa sul loro centro. Gira da solo piano; col dito o col mouse lo giri,
// con + e − ti avvicini. Tocchi un paese (sul globo o il suo nome) e il globo si gira verso di lui e mostra i campionati.
// Le forme si caricano a parte, solo quando serve; il disegno si ferma quando il globo non si vede.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { League } from "../../data/types";
import { Flag } from "../components/badge";
import { Card, useStore } from "../components/common";
import { href } from "../router";
import { clipRing, parseRings, rotator, shortest, type Ring } from "./globe";

type Geo = typeof import("../../data/geo/mappa");

/** Paesi con almeno un campionato e una forma sul globo, nell'ordine del menu. */
export function countriesOnMap(leagues: League[], shapes: Record<string, unknown>) {
  const m = new Map<string, { code: string; name: string; leagues: League[] }>();
  for (const l of leagues) {
    if (!shapes[l.country]) continue;
    const c = m.get(l.country) ?? m.set(l.country, { code: l.country, name: l.countryName, leagues: [] }).get(l.country)!;
    c.leagues.push(l);
  }
  return [...m.values()];
}

interface View { lon: number; lat: number; zoom: number }
const HOME: View = { lon: 10, lat: 42, zoom: 1.6 };
const ZMIN = 1, ZMAX = 5;
const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const clampLat = (x: number) => Math.max(-80, Math.min(80, x));

export function LeagueMap() {
  const s = useStore();
  const [geo, setGeo] = useState<Geo | null>(null);
  const [failed, setFailed] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => { import("../../data/geo/mappa").then(setGeo).catch(() => setFailed(true)); }, []);
  const list = useMemo(() => (geo ? countriesOnMap(s.leagues, geo.COUNTRIES) : []), [geo, s.leagues]);
  const globe = useRef<{ select: (code: string | null) => void; zoom: (f: number) => void; home: () => void } | null>(null);

  if (!s.leagues.length) return null;
  const picked = list.find((c) => c.code === sel) ?? null;
  const choose = (code: string | null) => { setSel(code); globe.current?.select(code); };
  const toggle = (code: string) => choose(sel === code ? null : code);

  return (
    <Card title="Campionati nel mondo" cid="home.mappa">
      {failed && <p class="empty">Globo non disponibile senza connessione. Riprova più tardi.</p>}
      <div class="globe-wrap">
        <div class="globe-stage">
          {!geo && !failed && <div class="globe-box" aria-busy="true" />}
          {geo && <Globe geo={geo} list={list} sel={sel} onPick={toggle} api={globe} />}
          {geo && (
            <div class="globe-ctl" role="group" aria-label="Comandi del globo">
              <button type="button" class="btn" aria-label="Avvicina" onClick={() => globe.current?.zoom(1.4)}>+</button>
              <button type="button" class="btn" aria-label="Allontana" onClick={() => globe.current?.zoom(1 / 1.4)}>−</button>
              <button type="button" class="btn" aria-label="Torna sull'Europa" title="Torna sull'Europa" onClick={() => { setSel(null); globe.current?.home(); }}>
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.8" /><circle cx="12" cy="12" r="2.5" fill="currentColor" /></svg>
              </button>
            </div>
          )}
        </div>
        {geo && (
          <div class="globe-side">
            <div class="lmap-countries" role="group" aria-label="Paesi">
              {list.map((c) => (
                <button type="button" key={c.code} class={`chip${c.code === sel ? " on" : ""}`} aria-pressed={c.code === sel} onClick={() => toggle(c.code)}>
                  <Flag country={c.code} size={12} />{c.name}
                </button>
              ))}
            </div>
            {picked
              ? <div class="lmap-leagues"><b>{picked.name}</b>{picked.leagues.map((l) => <a key={l.code} class="btn" href={href(["lega", l.code])}>{l.name}</a>)}</div>
              : <p class="muted lmap-hint">Gira il globo col dito e tocca un paese colorato per vedere i suoi campionati.</p>}
            <p class="note lmap-src">Forme: Natural Earth (dominio pubblico).</p>
          </div>
        )}
      </div>
    </Card>
  );
}

interface GlobeProps {
  geo: Geo; list: { code: string; name: string }[]; sel: string | null; onPick: (code: string) => void;
  api: { current: { select: (code: string | null) => void; zoom: (f: number) => void; home: () => void } | null };
}

function Globe({ geo, list, sel, onPick, api }: GlobeProps) {
  const cv = useRef<HTMLCanvasElement>(null);
  const live = useRef({ sel, list, onPick });
  live.current = { sel, list, onPick };

  useEffect(() => {
    const canvas = cv.current!;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const continents = geo.CONTINENTS.map((c) => ({ ...c, rings: parseRings(c.d) }));
    const countries = new Map<string, { rings: Ring[]; lon: number; lat: number }>(
      Object.entries(geo.COUNTRIES).map(([k, c]) => [k, { rings: parseRings(c.d), lon: c.lon, lat: c.lat }]));
    const graticule: Ring[] = [];
    for (let lon = -180; lon < 180; lon += 20) { const r = new Float64Array(2 * 35); for (let i = 0; i < 35; i++) { r[2 * i] = lon; r[2 * i + 1] = -85 + i * 5; } graticule.push(r); }
    for (let lat = -60; lat <= 60; lat += 20) { const r = new Float64Array(2 * 73); for (let i = 0; i < 73; i++) { r[2 * i] = -180 + i * 5; r[2 * i + 1] = lat; } graticule.push(r); }

    const v: View = { ...HOME };
    let target: View | null = null;
    let lastUser = -1e9, size = 0, dpr = 1, raf = 0, visible = true, t0 = performance.now(), last = t0;
    let colors = readColors(canvas);
    const shapes = new Map<string, Path2D>(); // per il tocco: forme dei paesi nell'ultimo disegno

    const resize = () => {
      const w = canvas.parentElement!.clientWidth;
      dpr = Math.min(2, devicePixelRatio || 1);
      size = Math.max(200, Math.min(w, 560));
      canvas.style.width = canvas.style.height = `${size}px`;
      canvas.width = canvas.height = Math.round(size * dpr);
    };

    const draw = (now: number) => {
      const W = size, c = W / 2, R = (W / 2 - 14) * v.zoom;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, W);
      const rot = rotator(v.lon, v.lat);
      const pathOf = (rings: Ring[], close = true) => {
        const p = new Path2D();
        for (const r of rings) {
          const xy = close ? clipRing(r, rot) : null;
          if (close) {
            if (!xy) continue;
            p.moveTo(c + R * xy[0], c - R * xy[1]);
            for (let i = 2; i < xy.length; i += 2) p.lineTo(c + R * xy[i], c - R * xy[i + 1]);
            p.closePath();
          } else {
            let pen = false;
            for (let i = 0; i < r.length; i += 2) {
              const q = rot(r[i], r[i + 1]);
              if (q[2] < 0) { pen = false; continue; }
              const x = c + R * q[0], y = c - R * q[1];
              if (pen) p.lineTo(x, y); else { p.moveTo(x, y); pen = true; }
            }
          }
        }
        return p;
      };
      // alone (atmosfera)
      const halo = ctx.createRadialGradient(c, c, R * 0.92, c, c, R * 1.12);
      halo.addColorStop(0, colors.glow); halo.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(c, c, R * 1.12, 0, 7); ctx.fill();
      // mare con luce da in alto a sinistra
      ctx.save();
      ctx.beginPath(); ctx.arc(c, c, R, 0, 7); ctx.clip();
      const sea = ctx.createRadialGradient(c - R * 0.4, c - R * 0.45, R * 0.1, c, c, R);
      sea.addColorStop(0, colors.seaLight); sea.addColorStop(1, colors.sea);
      ctx.fillStyle = sea; ctx.fillRect(c - R, c - R, 2 * R, 2 * R);
      // reticolo
      ctx.strokeStyle = colors.grid; ctx.lineWidth = 0.6; ctx.stroke(pathOf(graticule, false));
      // continenti
      ctx.fillStyle = colors.land; ctx.strokeStyle = colors.coast; ctx.lineWidth = 0.6;
      for (const k of continents) { const p = pathOf(k.rings); ctx.fill(p); ctx.stroke(p); }
      // paesi con campionato
      shapes.clear();
      const { sel: chosen, list: lst } = live.current;
      for (const { code } of lst) {
        const cn = countries.get(code)!;
        const p = pathOf(cn.rings);
        shapes.set(code, p);
        ctx.globalAlpha = code === chosen ? 1 : 0.78;
        ctx.fillStyle = colors.accent; ctx.fill(p);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = code === chosen ? colors.text : colors.sea; ctx.lineWidth = code === chosen ? 1.4 : 0.7; ctx.stroke(p);
      }
      // ombra e riflesso: danno il volume
      const shade = ctx.createRadialGradient(c - R * 0.35, c - R * 0.4, R * 0.05, c, c, R * 1.02);
      shade.addColorStop(0, "rgba(255,255,255,0.10)"); shade.addColorStop(0.5, "rgba(255,255,255,0)"); shade.addColorStop(1, "rgba(0,0,0,0.5)");
      ctx.fillStyle = shade; ctx.fillRect(c - R, c - R, 2 * R, 2 * R);
      ctx.restore();
      // luci sui paesi (pulsano piano), davanti al globo
      const pulse = reduced() ? 0.5 : (Math.sin((now - t0) / 450) + 1) / 2;
      for (const { code } of lst) {
        const cn = countries.get(code)!, q = rot(cn.lon, cn.lat);
        if (q[2] < 0.05) continue;
        const x = c + R * q[0], y = c - R * q[1], on = code === chosen;
        ctx.globalAlpha = (on ? 0.5 : 0.28) * (1 - pulse) * q[2];
        ctx.fillStyle = colors.accent; ctx.beginPath(); ctx.arc(x, y, (on ? 7 : 4) + pulse * (on ? 12 : 8), 0, 7); ctx.fill();
        ctx.globalAlpha = q[2];
        ctx.fillStyle = on ? colors.text : colors.dot; ctx.beginPath(); ctx.arc(x, y, on ? 4 : 2.6, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
      // nomi dei continenti quando il globo è lontano
      if (v.zoom < 1.9) {
        ctx.font = `600 ${Math.round(11 + v.zoom * 2)}px ${colors.font}`; ctx.textAlign = "center"; ctx.fillStyle = colors.label;
        for (const k of continents) {
          const q = rot(k.lon, k.lat);
          if (q[2] < 0.55) continue;
          ctx.globalAlpha = Math.min(1, (q[2] - 0.55) * 4);
          ctx.fillText(k.name.toUpperCase(), c + R * q[0], c - R * q[1]);
        }
        ctx.globalAlpha = 1;
      }
    };

    const tick = (now: number) => {
      raf = 0;
      const dt = Math.min(64, now - last); last = now;
      if (target) {
        const k = 1 - Math.pow(0.0035, dt / 1000 * 1.6);
        const dl = shortest(v.lon, target.lon);
        v.lon += dl * k; v.lat += (target.lat - v.lat) * k; v.zoom += (target.zoom - v.zoom) * k;
        if (Math.abs(dl) < 0.05 && Math.abs(target.lat - v.lat) < 0.05 && Math.abs(target.zoom - v.zoom) < 0.005) { v.lon = target.lon; v.lat = target.lat; v.zoom = target.zoom; target = null; }
      } else if (!reduced() && !dragging && now - lastUser > 4000 && !live.current.sel) {
        v.lon -= dt * 0.006; // circa 6° al secondo, da ovest a est come la Terra
      }
      v.lon = ((v.lon + 540) % 360) - 180;
      draw(now);
      if (visible && !document.hidden) raf = requestAnimationFrame(tick);
    };
    const wake = () => { if (!raf && visible && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick); } };

    // trascinamento
    let dragging = false, moved = 0, px = 0, py = 0, pid = -1;
    const R = () => (size / 2 - 14) * v.zoom;
    const down = (e: PointerEvent) => { dragging = true; moved = 0; px = e.clientX; py = e.clientY; pid = e.pointerId; target = null; lastUser = performance.now(); };
    const move = (e: PointerEvent) => {
      if (!dragging || e.pointerId !== pid) return;
      const dx = e.clientX - px, dy = e.clientY - py; px = e.clientX; py = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
      if (moved > 4) { try { canvas.setPointerCapture(pid); } catch { /* già catturato */ } }
      const k = 57.3 / R();
      v.lon -= dx * k; v.lat = clampLat(v.lat + dy * k);
      lastUser = performance.now(); wake();
    };
    const up = (e: PointerEvent) => {
      if (!dragging || e.pointerId !== pid) return;
      dragging = false; lastUser = performance.now();
      if (moved > 6) return;
      // tocco: quale paese?
      const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      for (const [code, p] of shapes) if (ctx.isPointInPath(p, x * dpr, y * dpr)) { live.current.onPick(code); return; }
    };
    const cancel = () => { dragging = false; };
    const key = (e: KeyboardEvent) => {
      const step = 12 / v.zoom;
      if (e.key === "ArrowLeft") v.lon -= step; else if (e.key === "ArrowRight") v.lon += step;
      else if (e.key === "ArrowUp") v.lat = clampLat(v.lat + step); else if (e.key === "ArrowDown") v.lat = clampLat(v.lat - step);
      else if (e.key === "+" || e.key === "=") target = { ...v, zoom: Math.min(ZMAX, v.zoom * 1.4) };
      else if (e.key === "-") target = { ...v, zoom: Math.max(ZMIN, v.zoom / 1.4) };
      else return;
      e.preventDefault(); lastUser = performance.now(); wake();
    };
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", cancel);
    canvas.addEventListener("keydown", key);

    api.current = {
      select: (code) => {
        lastUser = performance.now();
        const cn = code ? countries.get(code) : null;
        if (cn) target = { lon: cn.lon, lat: clampLat(cn.lat), zoom: Math.max(v.zoom, 2.2) };
        wake();
      },
      zoom: (f) => { lastUser = performance.now(); target = { ...(target ?? v), zoom: Math.max(ZMIN, Math.min(ZMAX, (target ?? v).zoom * f)) }; wake(); },
      home: () => { lastUser = -1e9; target = { ...HOME }; wake(); },
    };

    resize();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => { resize(); wake(); draw(performance.now()); }) : null;
    ro?.observe(canvas.parentElement!);
    const io = typeof IntersectionObserver === "function" ? new IntersectionObserver((es) => { visible = es.some((x) => x.isIntersecting); wake(); }) : null;
    io?.observe(canvas);
    const vis = () => wake();
    document.addEventListener("visibilitychange", vis);
    const mo = new MutationObserver(() => { colors = readColors(canvas); wake(); });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    draw(performance.now());
    wake();
    return () => {
      cancelAnimationFrame(raf); ro?.disconnect(); io?.disconnect(); mo.disconnect();
      document.removeEventListener("visibilitychange", vis);
      api.current = null;
    };
  }, [geo]);

  return (
    <canvas
      ref={cv}
      class="globe"
      tabIndex={0}
      role="img"
      aria-label={`Globo con ${list.length} paesi colorati: ${list.map((c) => c.name).join(", ")}. Frecce per girarlo, + e − per avvicinarlo.`}
      data-sel={sel ?? ""}
    />
  );
}

function readColors(el: Element) {
  const cs = getComputedStyle(el);
  const v = (n: string, f: string) => cs.getPropertyValue(n).trim() || f;
  const accent = v("--accent", "#ffd400");
  return {
    accent, text: v("--text", "#ffffff"), sea: v("--globe-sea", "#0a1838"), seaLight: v("--globe-sea-2", "#1c3a78"),
    land: v("--globe-land", "#2c4a86"), coast: v("--globe-coast", "rgba(255,255,255,.18)"), grid: v("--globe-grid", "rgba(255,255,255,.08)"),
    glow: v("--globe-glow", "rgba(90,150,255,.35)"), dot: v("--globe-dot", "#ffffff"), label: v("--globe-label", "rgba(255,255,255,.75)"),
    font: v("--font-display", "sans-serif"),
  };
}

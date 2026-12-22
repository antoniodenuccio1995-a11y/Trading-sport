// Lo stadio 3D della partita: le torri sul campo sono le probabilità, il resto è lo spettacolo.
// Si carica solo quando serve (import dinamico) e si spegne del tutto quando si esce dalla scheda.
import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { People, type Person } from "./people";
import { boards, canvasTex, crowd, dugouts, flags, goals, grass, lamps, stands } from "./stadium";
import { notch, playing, towers as wanted, twoLines, type Side, type StageState, type Tower } from "./towers";

type Team = "h" | "a";
export interface StageHost {
  canvas: HTMLCanvasElement; box: HTMLElement; plates: HTMLElement;
  home: string; away: string;
  /** "riduci movimento": niente apertura né gioco, si ridisegna solo quando cambia qualcosa */
  still: boolean;
  /** apertura dalle squadre schierate a tutto lo stadio */
  opening: boolean;
  onLost: () => void;
}
export interface Stage { set: (s: StageState) => void; near: (v: boolean) => void; goal: (t: Team) => void; dispose: () => void }

const DISPLAY = '"Barlow Condensed"';

export function mountStage(host: StageHost, first: StageState): Stage {
  const { canvas: cv, box, plates, still } = host, HOME = host.home.toUpperCase(), AWAY = host.away.toUpperCase();
  let st = first, near = false, yaw = -.3, zoom = 1, intro = still || !host.opening ? 1 : 0;
  const isOn = () => playing(st);

  const R = new T.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: "high-performance" });
  R.debug.checkShaderErrors = false; R.toneMapping = T.NeutralToneMapping; R.toneMappingExposure = 1.05; R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap;
  const S = new T.Scene(); S.fog = new T.Fog("#081230", 260, 520);
  S.background = canvasTex(4, 256, (g) => { const q = g.createLinearGradient(0, 0, 0, 256); q.addColorStop(0, "#030713"); q.addColorStop(.55, "#0a1738"); q.addColorStop(1, "#13265a"); g.fillStyle = q; g.fillRect(0, 0, 4, 256); });
  const pm = new T.PMREMGenerator(R), env = pm.fromScene(new RoomEnvironment(), .04); S.environment = env.texture; S.environmentIntensity = .22; pm.dispose();
  S.add(new T.HemisphereLight("#a9c0ff", "#1b3a22", .75));
  const key = new T.DirectionalLight("#fff6e2", 2.7); key.position.set(-58, 118, 62); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0006; key.shadow.normalBias = .12;
  Object.assign(key.shadow.camera, { left: -78, right: 78, top: 62, bottom: -62, near: 20, far: 260 }); S.add(key);
  const fill = new T.DirectionalLight("#cfdcff", 1.05); fill.position.set(80, 70, -40); S.add(fill);

  const floor = new T.Mesh(new T.PlaneGeometry(700, 500).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: "#0d1836", roughness: 1 })); floor.position.y = -.08; floor.receiveShadow = true;
  const C = crowd(9000), B = boards();
  S.add(floor, grass(), stands(), C.m, flags(C.seats, C.u), B.G, goals(), dugouts(), lamps());

  // tabellone
  const jc = document.createElement("canvas"); jc.width = 1024; jc.height = 320; const jt = new T.CanvasTexture(jc); jt.colorSpace = T.SRGBColorSpace; jt.anisotropy = 4;
  function jumbo(gol = false) {
    const g = jc.getContext("2d")!; g.fillStyle = gol ? "#ffd400" : "#050b1c"; g.fillRect(0, 0, 1024, 320); g.textAlign = "center"; g.textBaseline = "alphabetic";
    if (gol) { g.fillStyle = "#040915"; g.font = `italic 800 300px ${DISPLAY}`; g.fillText("GOL!", 512, 262); }
    else {
      for (const [name, x, color] of [[HOME, 200, "#ffd400"], [AWAY, 824, "#eef2fb"]] as const) { const l = twoLines(name); g.font = `700 ${l.length > 1 ? 72 : 92}px ${DISPLAY}`; g.fillStyle = color; l.forEach((t, i) => g.fillText(t, x, l.length > 1 ? 112 + i * 74 : 150, 350)); }
      g.font = `italic 800 190px ${DISPLAY}`; g.fillStyle = "#fff"; g.fillText(isOn() ? `${st.h}–${st.a}` : "VS", 505, 178, 260); g.font = `600 74px ${DISPLAY}`; g.fillStyle = "#9fb0d6"; g.fillText(st.min ? `${st.min}'` : "VIGILIA", 512, 282);
    }
    jt.needsUpdate = true;
  }
  { const G = new T.Group(), dark = new T.MeshStandardMaterial({ color: "#0a1228", roughness: .7 }), f = new T.Mesh(new T.BoxGeometry(47, 16.2, 1.6), dark), s = new T.Mesh(new T.PlaneGeometry(45, 14.1), new T.MeshBasicMaterial({ map: jt, toneMapped: false, fog: false })); s.position.z = .85; G.add(f, s);
    for (const x of [-15, 15]) { const p = new T.Mesh(new T.CylinderGeometry(.7, .7, 14, 8), dark); p.position.set(x, -14, -.4); G.add(p); } G.position.set(0, 42, -87); G.rotation.x = .16; G.scale.setScalar(.9); S.add(G); }

  // scritte pitturate sull'erba
  const decals = new T.Group(); S.add(decals);
  /** h = altezza di una riga; room = larghezza massima: il testo più largo si rimpicciolisce. */
  function paint(txt: string, x: number, z: number, h: number, color: string, room = 28, turn = 0, split = false) {
    const lines = split ? twoLines(txt) : [txt], c = document.createElement("canvas"), g = c.getContext("2d")!, F = `italic 800 120px ${DISPLAY}`;
    g.font = F; const w = Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width))) + 24, tall = 20 + 112 * lines.length;
    c.width = w; c.height = tall; g.font = F; g.fillStyle = color; g.textBaseline = "alphabetic"; g.textAlign = "center"; lines.forEach((l, i) => g.fillText(l, w / 2, 112 + i * 112));
    // erba che spunta tra la vernice
    g.globalCompositeOperation = "destination-out"; for (let i = 0; i < w * 5 * lines.length; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * .5})`; g.fillRect(Math.random() * w, Math.random() * tall, 1.6, 4); }
    const k = Math.min((lines.length > 1 ? h * .72 : h) / 132, room / w), t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
    const m = new T.Mesh(new T.PlaneGeometry(w * k, tall * k * (turn ? 1 : 1.35)).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: t, transparent: true, roughness: .9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.rotation.y = turn; m.position.set(x, .04, z); m.receiveShadow = true; decals.add(m);
  }
  function write() {
    decals.children.slice().forEach((m) => { const q = m as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>; q.geometry.dispose(); q.material.map?.dispose(); q.material.dispose(); decals.remove(q); });
    const W = "#ffffff", Y = "#ffd400";
    if (st.view === "esito") { paint(HOME, -31, 9.5, 8, W, 28, 0, true); paint("PAREGGIO", 0, 9.5, 8, W); paint(AWAY, 31, 9.5, 8, W, 28, 0, true); }
    if (st.view === "gol") for (let i = 0; i < 6; i++) paint(`${i * 15 + 15}'`, -43.75 + i * 17.5, 4, 8, W);
    if (st.view === "risultati") { for (let i = 0; i < 5; i++) { paint(String(st.h + i), -34 + i * 17, 20.4, 6, Y); paint(String(st.a + i), -46.5, 12 - i * 10.4, 6, W); } paint(`GOL ${HOME}`, 0, 28.6, 5.2, Y, 80); paint(`GOL ${AWAY}`, -53.4, -9, 5.4, W, 46, Math.PI / 2); }
  }

  // ---------- torri: salgono dal terreno ----------
  interface Rising { m: T.Mesh; rim?: T.Mesh; el?: HTMLElement; tag?: HTMLElement; t: Tower; h: number; vh: number; delay: number; gone: boolean }
  const LEN = 92, geos = new Map<number, T.BufferGeometry>(), tw = new Map<string, Rising>();
  const mats: Record<Side, T.MeshStandardMaterial> = { h: new T.MeshStandardMaterial({ color: "#ffcf00", roughness: .32 }), x: new T.MeshStandardMaterial({ color: "#5474c8", roughness: .32 }), a: new T.MeshStandardMaterial({ color: "#e9eef9", roughness: .32 }) };
  // una tacca ogni 10% (5% nei risultati), così l'altezza si legge
  const cut = { value: 5.6 };
  for (const m of Object.values(mats)) m.onBeforeCompile = (s) => { s.uniforms.uN = cut; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying float vY;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvY=(modelMatrix*vec4(position,1.)).y;"); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vY; uniform float uN;").replace("#include <color_fragment>", "#include <color_fragment>\n float nq=abs(fract(vY/uN+.5)-.5)*uN, nw=max(.1,fwidth(vY)*.7); if(vY>uN*.5) diffuseColor.rgb*=1.-.42*(1.-smoothstep(nw*.5,nw*1.5,nq)); diffuseColor.rgb*=.8+.2*smoothstep(0.,14.,vY);"); };
  const rimMat = new T.MeshStandardMaterial({ color: "#0a1330", roughness: .5 });
  const geo = (w: number) => { let g = geos.get(w); if (!g) { g = new RoundedBoxGeometry(w, LEN, w, 3, .45).translate(0, -LEN / 2, 0); geos.set(w, g); } return g; };
  let obst: { x: number; z: number; r: number }[] = [];
  function plan() {
    cut.value = notch(st); const W = wanted(st), seen = new Set(W.map((t) => t.k)); let i = 0;
    for (const t of W) {
      let l = tw.get(t.k);
      if (!l) {
        const m = new T.Mesh(geo(t.w), mats[t.side]); m.castShadow = m.receiveShadow = true; m.position.set(t.x, 0, t.z); S.add(m); l = { m, t, h: -.6, vh: 0, delay: still ? 0 : i * (st.view === "esito" ? .13 : .045), gone: false };
        if (!t.on) { l.rim = new T.Mesh(new T.BoxGeometry(t.w + 1.5, .16, t.w + 1.5), rimMat); l.rim.position.set(t.x, .02, t.z); l.rim.receiveShadow = true; S.add(l.rim); }
        tw.set(t.k, l);
      }
      l.t = t; l.gone = false; i++;
      if (t.label && !l.el) { l.el = document.createElement("div"); l.tag = document.createElement("span"); l.el.append(document.createElement("i"), l.tag); plates.append(l.el); }
      if (l.el) { l.el.className = `sd-tg ${t.side}${t.big ? " big" : ""}`; l.el.hidden = !t.label; l.tag!.textContent = t.label ?? ""; }
    }
    for (const [k, l] of tw) if (!seen.has(k)) { l.gone = true; if (l.el) l.el.hidden = true; }
    obst = W.filter((t) => !t.on).map((t) => ({ x: t.x, z: t.z, r: t.w * .72 + 1.2 }));
  }
  const V = new T.Vector3();
  function rise(dt: number) {
    const tags: { el: HTMLElement; x: number; y: number; z: number; big: boolean; wide: boolean }[] = [];
    for (const [k, l] of tw) {
      if (l.delay > 0) { l.delay -= dt; continue; }
      const goal = l.gone ? -1.2 : Math.max(l.t.v, l.t.on && l.t.v < .05 ? -1.2 : .12);
      if (still) l.h = goal; else { l.vh += ((goal - l.h) * 42 - l.vh * 10.5) * dt; l.h += l.vh * dt; }
      const under = l.t.on ? Math.max(0, tw.get(l.t.on)?.h ?? 0) : 0; l.m.position.y = under + l.h; l.m.visible = l.h > -.5 || !l.gone;
      if (l.rim) l.rim.visible = !l.gone;
      if (l.gone && l.h < -1) { S.remove(l.m); if (l.rim) { S.remove(l.rim); l.rim.geometry.dispose(); } l.el?.remove(); tw.delete(k); continue; }
      if (l.el && !l.el.hidden) { V.set(l.t.x, under + Math.max(0, l.h), l.t.z).project(cam); tags.push({ el: l.el, x: ((V.x + 1) / 2) * W, y: ((1 - V.y) / 2) * H, z: V.z, big: !!l.t.big, wide: l.t.label!.length > 5 }); }
    }
    // le targhette non si coprono: quella dietro sale, con un filo fino alla sua torre
    tags.sort((a, b) => a.z - b.z); const put: { x: number; y: number; w: number; h: number }[] = [];
    for (const t of tags) { const h = t.big ? 40 : 27, w = t.big ? 74 : t.wide ? 74 : 48; let y = Math.max(h + 12, t.y); for (let g = 0; g < 6; g++) { const c = put.find((q) => Math.abs(q.x - t.x) < (q.w + w) / 2 && Math.abs(q.y - y) < (q.h + h) / 2 + 3); if (!c) break; y = c.y - (c.h + h) / 2 - 4; } put.push({ x: t.x, y, w, h }); t.el.style.transform = `translate(${t.x}px,${y}px)`; t.el.style.setProperty("--f", `${Math.max(0, t.y - y)}px`); }
  }

  // ---------- squadre ----------
  interface Pl extends Person { team: Team | null; base: [number, number]; line: [number, number, number]; fixed?: boolean }
  const SK = ["#e8b996", "#d9a27c", "#c68a63", "#8d5a3b", "#5d3a26", "#f0c8a8"], HA = ["#1a120d", "#2b1b12", "#4a2f1c", "#8a6a3a", "#111111", null];
  const seedOf = (i: number) => { const v = Math.sin(i * 127.1 + 3.3) * 43758.5453; return v - Math.floor(v); };
  const mkP = (i: number, o: Partial<Pl>): Pl => ({ kit: "x", team: null, shirt: "#111", shorts: "#111", socks: "#111", boots: seedOf(i + 50) > .6 ? "#ff5a3c" : seedOf(i + 50) > .3 ? "#f4f4f4" : "#15171c", skin: SK[Math.floor(seedOf(i) * SK.length)], hair: HA[Math.floor(seedOf(i + 9) * HA.length)], num: 0, tall: .95 + seedOf(i + 4) * .1, x: 0, z: 0, vx: 0, vz: 0, head: 0, ph: seedOf(i + 2) * 6, run: 0, up: 0, wantUp: 0, back: seedOf(i + 7) > .45 ? 1 : 0, seed: seedOf(i + 1), base: [0, 0], line: [0, 0, 0], ...o });
  const F433: [number, number][] = [[-49, 0], [-34, -23], [-37, -8], [-37, 8], [-34, 23], [-21, -13], [-24, 1], [-21, 14], [-8, -22], [-5, 1], [-8, 22]], F442: [number, number][] = [[-49, 0], [-35, -22], [-38, -7], [-38, 7], [-35, 22], [-19, -23], [-22, -7], [-22, 7], [-19, 23], [-7, -7], [-7, 8]];
  const ps: Pl[] = [];
  for (let i = 0; i < 11; i++) ps.push(mkP(i, { team: "h", kit: i ? "h" : "x", shirt: i ? "#ffd21a" : "#2fbf71", shorts: i ? "#0b1d4f" : "#167a45", socks: i ? "#ffd21a" : "#2fbf71", num: i + 1, base: F433[i], line: [-4.8 - i * 2.75, 0, 0] }));
  for (let i = 0; i < 11; i++) ps.push(mkP(i + 20, { team: "a", kit: i ? "a" : "x", shirt: i ? "#f4f6fb" : "#ff7a3c", shorts: i ? "#f0f3fa" : "#c94f18", socks: i ? "#0b1d4f" : "#ff7a3c", num: i + 1, base: [-F442[i][0], F442[i][1]], line: [4.8 + i * 2.75, 0, 0] }));
  for (let i = 0; i < 3; i++) ps.push(mkP(i + 40, { shirt: "#c8322f", shorts: "#0c0e14", socks: "#0c0e14", boots: "#0c0e14", base: i ? [i === 1 ? -18 : 18, i === 1 ? 35.6 : -35.6] : [-3, -5], line: [(i - 1) * 2.3, 0, 0], back: 1 }));
  // allenatori e addetti alla sicurezza rivolti al pubblico
  for (const [i, x] of [-20, 20].entries()) ps.push(mkP(i + 60, { shirt: "#1a2340", shorts: "#1a2340", socks: "#1a2340", boots: "#0c0e14", x: x * 1.15, z: 37.4, head: Math.PI, fixed: true, back: 1 }));
  for (const s of [-1, 1]) for (let i = 0; i < 7; i++) ps.push(mkP(i + 110 + s * 10, { shirt: s < 0 ? "#24408c" : "#5b6478", shorts: "#141a2c", socks: s < 0 ? "#ffd21a" : "#0b1d4f", x: s * 26 - 7.2 + i * 2.4, z: 44.4, head: Math.PI, fixed: true, sit: true, back: 0 }));
  for (let i = 0; i < 9; i++) ps.push(mkP(i + 70, { shirt: "#e8772e", shorts: "#141a2c", socks: "#141a2c", boots: "#0c0e14", x: -48 + i * 12, z: -42.8, head: Math.PI, fixed: true, back: 1 }));
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) ps.push(mkP(i + 90 + s * 5, { shirt: "#e8772e", shorts: "#141a2c", socks: "#141a2c", boots: "#0c0e14", x: s * 60.6, z: -30 + i * 19, head: (s * Math.PI) / 2, fixed: true, back: 1 }));
  const lineZ = () => (st.view === "risultati" ? (near ? 26 : 36.4) : 23);
  ps.forEach((p) => { if (!p.fixed) { p.x = p.line[0]; p.z = 23; } });
  const crew = new People(ps); S.add(crew.group);

  const ballT = canvasTex(128, 64, (g) => { g.fillStyle = "#fff"; g.fillRect(0, 0, 128, 64); g.fillStyle = "#0b1638"; for (const [x, y] of [[12, 16], [44, 16], [76, 16], [108, 16], [28, 44], [60, 44], [92, 44], [124, 44]]) { g.beginPath(); for (let i = 0; i < 5; i++) g.lineTo(x + 6 * Math.cos(i * 1.257), y + 6 * Math.sin(i * 1.257)); g.fill(); } });
  const ball = new T.Mesh(new T.SphereGeometry(.36, 20, 14), new T.MeshStandardMaterial({ map: ballT, roughness: .4 })); ball.castShadow = true; ball.position.set(0, .36, 26.5); S.add(ball);
  const bs = { own: 20, wait: 1, fx: 0, fz: 0, tx: 0, tz: 0, t: 0, dur: 0, to: -1, high: 0 };
  let party: { team: Team; t: number; who: number; shot: number } | null = null, clock = 0;
  const clear = (x: number, z: number) => { for (const o of obst) { const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz) || .01; if (d < o.r) { x = o.x + (dx / d) * o.r; z = o.z + (dz / d) * o.r; } } return [x, z] as const; };
  function kick(tx: number, tz: number, to: number, high: number) { Object.assign(bs, { fx: ball.position.x, fz: ball.position.z, tx, tz, t: 0, to, high, dur: Math.max(.45, Math.hypot(tx - ball.position.x, tz - ball.position.z) / 30) }); }
  function goalFor(team: Team) {
    const who = team === "h" ? 9 : 20 + (st.h + st.a) % 2, s = team === "h" ? 1 : -1; party = { team, t: 0, who, shot: 0 };
    ball.position.set(s * 33, .36, 8); ps[who].x = s * 32; ps[who].z = 8.6; kick(s * 55.4, -3.2, -1, 2.2); bs.dur = .62; jumbo(true);
  }
  function crewMove(dt: number) {
    const play = isOn(), lz = lineZ(), apart = st.view === "risultati";
    if (party) { party.t += dt; if (party.t > 6.5) { party = null; bs.own = 6; bs.to = -1; ball.position.set(0, .36, 0); jumbo(); } }
    // pallone
    if (!play || apart) { if (!party) { ball.position.lerp(V.set(0, .36, lz + 3.2), Math.min(1, dt * 3)); bs.to = -1; bs.dur = 0; } }
    if (bs.dur) {
      bs.t += dt; const q = Math.min(1, bs.t / bs.dur), x = T.MathUtils.lerp(bs.fx, bs.tx, q), z = T.MathUtils.lerp(bs.fz, bs.tz, q); ball.rotation.z -= dt * 14; ball.position.set(x, .36 + Math.sin(q * Math.PI) * bs.high, z);
      if (q >= 1) { bs.dur = 0; if (bs.to >= 0) bs.own = bs.to; bs.wait = .7 + Math.random() * 1.3; if (party) ball.position.y = .36; }
    } else if (play && !party && !apart) {
      const o = ps[bs.own], fx = Math.sin(o.head), fz = Math.cos(o.head); ball.position.lerp(V.set(o.x + fx * 1.2, .36, o.z + fz * 1.2), Math.min(1, dt * 9)); ball.rotation.x += dt * 6 * o.run; bs.wait -= dt;
      if (bs.wait < 0) { const mates = ps.slice(0, 22).map((p, i) => ({ p, i, d: Math.hypot(p.x - o.x, p.z - o.z) })).filter((q) => q.i !== bs.own && q.d > 7 && q.d < 34 && (q.p.team === o.team) !== (Math.random() < .14)).sort((a, b) => a.d - b.d); const c = mates[Math.floor(Math.random() * Math.min(5, mates.length))]; if (c) kick(c.p.x + c.p.vx * .4, c.p.z + c.p.vz * .4, c.i, c.d > 20 ? 3.4 : .3); else bs.wait = .5; }
    }
    const bx = ball.position.x, bz = ball.position.z;
    let chase = -1, cd = 1e9; if (play && !party && !apart) { const mine = ps[bs.to >= 0 && bs.dur ? bs.to : bs.own].team; ps.forEach((p, i) => { if (i < 22 && p.team !== mine && p.num > 1) { const d = Math.hypot(p.x - bx, p.z - bz); if (d < cd) { cd = d; chase = i; } } }); }
    ps.forEach((p, i) => {
      if (p.fixed) { p.wantUp = party && i > 24 && i < 41 && ((party.team === "h") === (p.x < 0)) && party.t > .7 ? 1 : 0; p.up += (p.wantUp - p.up) * Math.min(1, dt * 6); return; }
      let tx: number, tz: number, face: number | null = null, top = 7.5; p.wantUp = 0;
      if (party && party.t > .55 && !apart) {
        if (p.team === party.team && p.num > 1) { const s = p.team === "h" ? 1 : -1, k = i === party.who ? 0 : ((i % 11) - 1) * .66; tx = s * 40 + Math.cos(k) * (i === party.who ? 0 : 4.6); tz = 26 + Math.sin(k) * (i === party.who ? 0 : 3.6); top = 13; if (party.t > 1.1) p.wantUp = 1; face = Math.hypot(tx - p.x, tz - p.z) < 1.5 ? Math.atan2(s * 40 - p.x, 30 - p.z) : null; if (i === party.who) face = 0; }
        else { tx = p.base[0] * .85; tz = p.base[1]; top = 2.4; }
      } else if (!play || apart) { tx = p.line[0]; tz = lz + p.line[1]; top = 9; if (Math.hypot(tx - p.x, tz - p.z) < .5) face = 0; }
      else if (i === bs.own && !bs.dur) { const s = p.team === "h" ? 1 : -1; tx = p.x + s * 5; tz = p.z + Math.sin(clock * .7 + i) * 4; top = 4.6; }
      else if (i === bs.to && bs.dur) { tx = bs.tx; tz = bs.tz; top = 8; }
      else if (i === chase) { tx = bx; tz = bz; top = 6.2; if (cd < 2.4) { tx = p.x; tz = p.z; } }
      else if (p.num === 1) { tx = p.base[0]; tz = T.MathUtils.clamp(bz * .22, -5, 5); face = Math.atan2(bx - p.x, bz - p.z); top = 4; }
      else { const k = p.team ? .42 : .8; tx = p.base[0] + bx * k * (i > 22 ? .6 : 1) + Math.sin(clock * .35 + p.seed * 30) * 3; tz = i > 22 ? p.base[1] : p.base[1] * .86 + bz * .26 + Math.cos(clock * .3 + p.seed * 20) * 3; tx = T.MathUtils.clamp(tx, -49, 49); }
      const okd = party && i === party.who ? [tx, tz] as const : clear(tx, tz); tx = okd[0]; tz = okd[1];
      const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz), v = d < .25 ? 0 : Math.min(top, d * 1.7), k = Math.min(1, dt * 4.5);
      p.vx += ((d ? (dx / d) * v : 0) - p.vx) * k; p.vz += ((d ? (dz / d) * v : 0) - p.vz) * k; p.x += p.vx * dt; p.z += p.vz * dt; const c = clear(p.x, p.z); if (!(!play || apart) || d > 2) { p.x = c[0]; p.z = c[1]; }
      const sp = Math.hypot(p.vx, p.vz), want = sp > .7 ? Math.atan2(p.vx, p.vz) : face ?? Math.atan2(bx - p.x, bz - p.z); let e = want - p.head; e = Math.atan2(Math.sin(e), Math.cos(e)); p.head += e * Math.min(1, dt * 7);
      p.run += (Math.min(1, sp / 6.5) - p.run) * Math.min(1, dt * 7); p.ph += dt * (3 + sp * 1.25); p.up += (p.wantUp - p.up) * Math.min(1, dt * 6); if (sp > 1) p.back *= .9; else if (p.seed > .5 && !play) p.back += (1 - p.back) * dt;
    });
    // non si sovrappongono
    if (play && !apart) for (let i = 0; i < 23; i++) for (let j = i + 1; j < 23; j++) { const a = ps[i], b = ps[j], dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz); if (d < 1.7 && d > .01) { const q = ((1.7 - d) / d) * .5; a.x += dx * q; a.z += dz * q; b.x -= dx * q; b.z -= dz * q; } }
  }

  // ---------- telecamera ----------
  const cam = new T.PerspectiveCamera(30, 1, 2, 900), look = new T.Vector3(0, 13, -8), pos = new T.Vector3(); let W = 1, H = 1, start = true;
  let track = 0; const NEAR = 45, FAR = 30, tan = (f: number) => Math.tan(T.MathUtils.degToRad(f / 2));
  function aim(low: boolean) {
    const wide = Math.max(57 / (tan(FAR) * cam.aspect), 57 / tan(FAR)) * zoom, res = st.view === "risultati";
    const a = low ? { d: 26 * Math.max(.55, zoom), e: .1, t: new T.Vector3(T.MathUtils.clamp(track + yaw * 38, -44, 44), 3.7, 14), y: yaw * .25 } : { d: wide, e: res ? .62 : .4, t: new T.Vector3(0, res ? 11 : 24, res ? -6 : -8), y: yaw };
    return { p: new T.Vector3(a.t.x + Math.sin(a.y) * Math.cos(a.e) * a.d, a.t.y + Math.sin(a.e) * a.d, a.t.z + Math.cos(a.y) * Math.cos(a.e) * a.d), t: a.t, f: low ? NEAR : FAR };
  }
  function camera(dt: number) {
    // da bordo campo segue la palla; dopo un gol, chi esulta
    const tx = party ? (party.team === "h" ? 38 : -38) - yaw * 38 : isOn() && st.view !== "risultati" ? ball.position.x * .9 : 0; track += (tx - track) * (1 - Math.exp(-dt * (party ? 2.6 : 1.3)));
    let s = aim(near), k = still || start ? 1 : 1 - Math.exp(-dt * 4.2);
    // apertura: si parte dalle squadre schierate e si sale a vedere tutto lo stadio
    if (intro < 1) { intro = Math.min(1, intro + dt / 4.6); const q = T.MathUtils.smootherstep(intro, .22, 1), n = aim(true); s = { p: n.p.lerp(s.p, q), t: n.t.lerp(s.t, q), f: T.MathUtils.lerp(n.f, s.f, q) }; k = 1; }
    pos.lerp(s.p, k); look.lerp(s.t, k); cam.fov += (s.f - cam.fov) * k; start = false; cam.position.copy(pos); cam.lookAt(look); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  }

  // ---------- ciclo: solo quando si vede; se il telefono fatica si alleggerisce da solo ----------
  let pr = Math.min(devicePixelRatio, 2), last = 0, seen = true, slow = 0, cnt = 0, tier = 0, dirty = true, touched = 0, raf = 0; const E = { h: 0, a: 0 };
  function size() { const r = box.getBoundingClientRect(); if (!r.width || !r.height) return; W = r.width; H = r.height; R.setPixelRatio(pr); R.setSize(W, H, false); cam.aspect = W / H; cam.updateProjectionMatrix(); dirty = true; }
  function lighter() {
    tier++;
    if (tier === 1) { pr = Math.min(pr, 1.5); C.m.count = Math.round(C.full * .7); }
    else if (tier === 2) { pr = Math.min(pr, 1.15); C.m.count = Math.round(C.full * .5); key.shadow.mapSize.set(1024, 1024); key.shadow.map?.dispose(); key.shadow.map = null; }
    else if (tier === 3) { pr = Math.min(pr, 1); R.shadowMap.enabled = false; S.traverse((o) => { const m = (o as T.Mesh).material as T.Material | undefined; if (m) m.needsUpdate = true; }); }
    size();
  }
  function step(dt: number) {
    clock += dt; C.u.uT.value = clock; for (const k of ["h", "a"] as const) E[k] += ((party && party.team === k && party.t > .5 && party.t < 5.4 ? 1 : 0) - E[k]) * Math.min(1, dt * 5); C.u.uH.value = E.h; C.u.uA.value = E.a;
    B.tex.forEach((t) => { t.offset.x = (clock * .022) % 1; }); crewMove(dt); crew.pose(clock); camera(dt); rise(dt);
  }
  const pts = new Map<number, number[]>(); let gap = 0;
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    if (!seen || document.hidden) { last = 0; return; }
    if (still) { if (dirty) { dirty = false; step(1 / 60); R.render(S, cam); } return; }
    // quando nessuno tocca bastano 30 disegni al secondo: metà batteria
    const rush = intro < 1 || !!party || pts.size > 0 || now - touched < 1600;
    if (!rush && last && now - last < 30) return;
    const raw = last ? (now - last) / 1000 : 1 / 60; last = now; step(Math.min(.05, raw)); R.render(S, cam);
    if (tier < 3 && raw < .5) { slow += raw - (rush ? 0 : .02); if (++cnt === 45) { if (slow / cnt > .03) lighter(); cnt = slow = 0; } }
  }

  // ---------- dita, mouse e tastiera ----------
  const poke = () => { touched = performance.now(); dirty = true; }, stop = new AbortController(), on = { signal: stop.signal };
  const turn = (d: number) => { yaw = T.MathUtils.clamp(yaw + d, -.85, .85); poke(); }, pull = (k: number) => { zoom = T.MathUtils.clamp(zoom * k, .4, 1.15); poke(); };
  cv.addEventListener("pointerdown", (e) => { pts.set(e.pointerId, [e.clientX, e.clientY]); cv.setPointerCapture(e.pointerId); gap = 0; intro = 1; poke(); }, on);
  cv.addEventListener("pointermove", (e) => {
    const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0]; p[0] = e.clientX; p[1] = e.clientY;
    if (pts.size > 1) { const [a, b] = [...pts.values()], g = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap && g) pull(gap / g); gap = g; } else turn(-dx * .006);
  }, on);
  for (const n of ["pointerup", "pointercancel"] as const) cv.addEventListener(n, (e) => { pts.delete(e.pointerId); gap = 0; }, on);
  cv.addEventListener("keydown", (e) => { if (e.key === "ArrowLeft") turn(-.08); else if (e.key === "ArrowRight") turn(.08); else if (e.key === "+") pull(.9); else if (e.key === "-") pull(1.1); else return; e.preventDefault(); }, on);
  // il telefono può togliere la grafica all'app (memoria, app in secondo piano): si avvisa e si riaccende da capo
  cv.addEventListener("webglcontextlost", (e) => { e.preventDefault(); cancelAnimationFrame(raf); host.onLost(); }, on);

  const ro = new ResizeObserver(size), io = new IntersectionObserver((e) => { seen = e[e.length - 1].isIntersecting; });
  /** Senza animazioni le squadre vanno subito al loro posto. */
  const settle = () => { if (still) for (let i = 0; i < 150; i++) crewMove(1 / 30); };
  size(); write(); jumbo(); plan(); settle(); ro.observe(box); io.observe(box); raf = requestAnimationFrame(frame);

  return {
    set(s) {
      const old = st; st = s;
      if (old.view !== s.view) { near = false; intro = 1; }
      if (old.view !== s.view || (s.view === "risultati" && (old.h !== s.h || old.a !== s.a))) write();
      if (!party) jumbo(); plan(); settle(); poke();
    },
    near(v) { near = v; zoom = 1; intro = 1; settle(); poke(); },
    goal(t) { if (!still) goalFor(t); },
    dispose() {
      cancelAnimationFrame(raf); stop.abort(); ro.disconnect(); io.disconnect(); plates.replaceChildren();
      S.traverse((o) => { const m = o as T.Mesh; m.geometry?.dispose(); for (const x of [m.material].flat()) if (x) { (x as T.MeshBasicMaterial).map?.dispose(); x.dispose(); } (o as T.InstancedMesh).dispose?.(); });
      (S.background as T.Texture).dispose(); env.dispose(); key.dispose(); R.dispose();
      if (!R.getContext().isContextLost()) R.forceContextLoss(); // la memoria della scheda grafica si libera subito
    },
  };
}

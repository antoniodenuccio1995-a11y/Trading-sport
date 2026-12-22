// Stadio di notte: erba tagliata a fasce, tribune curve a due anelli, pubblico, bandiere, cartelloni, tabellone e fari.
import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const rnd = (() => { let s = 7; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
export const canvasTex = (w: number, h: number, f: (g: CanvasRenderingContext2D, c: HTMLCanvasElement) => void) => {
  const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d")!; f(g, c);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t;
};

export function grass() {
  const W = 118, H = 81, k = 16, X = (x: number) => (x + W / 2) * k, Y = (y: number) => (y + H / 2) * k;
  const map = canvasTex(W * k, H * k, (g, c) => {
    g.fillStyle = "#286f37"; g.fillRect(0, 0, c.width, c.height);
    for (let i = 0; i < 20; i++) if (i % 2) { g.fillStyle = "#327f41"; g.fillRect(X(-52.5 + i * 5.25), 0, 5.25 * k, c.height); }
    for (let i = 0; i < 14; i++) if (i % 2) { g.fillStyle = "rgba(8,44,20,.12)"; g.fillRect(0, Y(-40.5 + i * 5.8), c.width, 5.8 * k); }
    // macchie larghe e zone consumate davanti alle porte e a centrocampo
    for (let i = 0; i < 110; i++) { const x = rnd() * c.width, y = rnd() * c.height, r = (2 + rnd() * 7) * k, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, rnd() > .5 ? "rgba(120,170,70,.07)" : "rgba(6,40,20,.09)"); q.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
    for (const [x, y, r, a] of [[-49, 0, 7, .22], [49, 0, 7, .22], [-41.5, 0, 3, .06], [41.5, 0, 3, .06], [0, 0, 5, .08]]) for (let i = 0; i < 46; i++) { const an = rnd() * 6.3, d = Math.sqrt(rnd()) * r, px = X(x + Math.cos(an) * d * .6), py = Y(y + Math.sin(an) * d), rr = (.4 + rnd() * 1.1) * k, q = g.createRadialGradient(px, py, 0, px, py, rr); q.addColorStop(0, `rgba(150,128,74,${a * .55})`); q.addColorStop(1, "rgba(150,128,74,0)"); g.fillStyle = q; g.fillRect(px - rr, py - rr, 2 * rr, 2 * rr); }
    g.strokeStyle = "rgba(246,250,246,.93)"; g.fillStyle = g.strokeStyle; g.lineWidth = .24 * k; const box = (x: number, y: number, w: number, h: number) => g.strokeRect(X(x), Y(y), w * k, h * k), arc = (x: number, y: number, r: number, a: number, b: number) => { g.beginPath(); g.arc(X(x), Y(y), r * k, a, b); g.stroke(); }, dot = (x: number, y: number) => { g.beginPath(); g.arc(X(x), Y(y), .34 * k, 0, 7); g.fill(); };
    box(-52.5, -34, 105, 68); g.beginPath(); g.moveTo(X(0), Y(-34)); g.lineTo(X(0), Y(34)); g.stroke(); arc(0, 0, 9.15, 0, 7); dot(0, 0);
    for (const s of [-1, 1]) { box(s < 0 ? -52.5 : 36, -20.16, 16.5, 40.32); box(s < 0 ? -52.5 : 47, -9.16, 5.5, 18.32); dot(s * 41.5, 0); arc(s * 41.5, 0, 9.15, s < 0 ? -.927 : Math.PI - .927, s < 0 ? .927 : Math.PI + .927); for (const t of [-1, 1]) arc(s * 52.5, t * 34, 1, s < 0 ? (t < 0 ? 0 : -Math.PI / 2) : (t < 0 ? Math.PI / 2 : Math.PI), s < 0 ? (t < 0 ? Math.PI / 2 : 0) : (t < 0 ? Math.PI : Math.PI * 1.5)); }
  });
  const blades = canvasTex(256, 256, (g) => { g.fillStyle = "#808080"; g.fillRect(0, 0, 256, 256); g.lineWidth = 1.5; for (let i = 0; i < 2600; i++) { const x = rnd() * 256, y = rnd() * 256, l = Math.floor(60 + rnd() * 140), h = 6 + rnd() * 10, w = (rnd() - .5) * 7; g.strokeStyle = `rgb(${l},${l},${l})`; for (const [a, b] of [[0, 0], [0, -256], [-256, 0]]) { g.beginPath(); g.moveTo(x + a, y + b); g.lineTo(x + a + w, y + b + h); g.stroke(); } } });
  blades.colorSpace = T.NoColorSpace; blades.wrapS = blades.wrapT = T.RepeatWrapping;
  const mat = new T.MeshStandardMaterial({ map, roughness: .95 }); mat.onBeforeCompile = (s) => { s.uniforms.uD = { value: blades }; s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D uD;").replace("#include <map_fragment>", "#include <map_fragment>\n diffuseColor.rgb*=.12+texture2D(uD,vMapUv*vec2(29.5,20.25)).g*1.05+texture2D(uD,vMapUv*vec2(9.1,6.3)).g*.72;"); };
  const m = new T.Mesh(new T.PlaneGeometry(W, H).rotateX(-Math.PI / 2), mat); m.receiveShadow = true; return m;
}

interface Pt { x: number; z: number; nx: number; nz: number }
/** Bordo interno delle tribune: una U aperta verso chi guarda, con gli angoli curvi. */
function rim(): Pt[] {
  const A = 63, B = 46, R = 15, F = 40, o: Pt[] = [];
  for (let i = 0; i <= 8; i++) o.push({ x: -A, z: F - ((F + B - R) * i) / 8, nx: -1, nz: 0 });
  for (let i = 1; i < 10; i++) { const a = Math.PI + (Math.PI / 2) * (i / 10); o.push({ x: -A + R + R * Math.cos(a), z: -B + R + R * Math.sin(a), nx: Math.cos(a), nz: Math.sin(a) }); }
  for (let i = 0; i <= 10; i++) o.push({ x: -A + R + ((2 * A - 2 * R) * i) / 10, z: -B, nx: 0, nz: -1 });
  for (let i = 1; i < 10; i++) { const a = -Math.PI / 2 + (Math.PI / 2) * (i / 10); o.push({ x: A - R + R * Math.cos(a), z: -B + R + R * Math.sin(a), nx: Math.cos(a), nz: Math.sin(a) }); }
  for (let i = 0; i <= 8; i++) o.push({ x: A, z: -B + R + ((F + B - R) * i) / 8, nx: 1, nz: 0 });
  return o;
}
const BAND = { d: 0, y: 0 };
const ROWS: { d: number; y: number; up: boolean }[] = [];
const profile = (() => {
  const p: [number, number, string][] = [[0, 0, ""], [0, 1.9, "#101d42"]]; let d = 0, y = 1.9;
  for (let i = 0; i < 14; i++) { p.push([d, y + .8, "#0b1431"]); y += .8; ROWS.push({ d: d + .7, y, up: false }); d += 1.5; p.push([d, y, "#121d41"]); }
  d += 1.6; p.push([d, y, "#1a2a55"]); BAND.d = d - .06; BAND.y = y + 2.7; y += 3.6; p.push([d, y, "#0d1a3c"]);
  for (let i = 0; i < 11; i++) { p.push([d, y + 1.05, "#0b1431"]); y += 1.05; ROWS.push({ d: d + .65, y, up: true }); d += 1.4; p.push([d, y, "#121d41"]); }
  p.push([d, y + 3, "#0d1a3c"], [d + 1.4, y + 3, "#24386b"], [d + 1.4, 0, "#081026"]);
  return p;
})();
export const TOP = { d: profile[profile.length - 1][0], y: profile[profile.length - 2][1] };

export function stands() {
  const R = rim(), pos: number[] = [], col: number[] = [], c = new T.Color(), at = (p: Pt, d: number, y: number) => [p.x + p.nx * d, y, p.z + p.nz * d];
  for (let j = 1; j < profile.length; j++) { const [d0, y0] = profile[j - 1], [d1, y1, k] = profile[j]; c.set(k);
    for (let i = 1; i < R.length; i++) { const a = at(R[i - 1], d0, y0), b = at(R[i], d0, y0), e = at(R[i], d1, y1), f = at(R[i - 1], d1, y1); pos.push(...a, ...b, ...e, ...a, ...e, ...f); for (let q = 0; q < 6; q++) col.push(c.r, c.g, c.b); } }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new T.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  const mesh = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: T.DoubleSide }));
  const sh = new T.Shape(profile.map(([d, y]) => new T.Vector2(d, y))), ends = new T.Group(); ends.add(mesh);
  // fascia luminosa sotto il secondo anello
  const bp: number[] = []; for (let i = 1; i < R.length; i++) { const a = at(R[i - 1], BAND.d, BAND.y), b = at(R[i], BAND.d, BAND.y), e = at(R[i], BAND.d, BAND.y + .55), f = at(R[i - 1], BAND.d, BAND.y + .55); bp.push(...a, ...b, ...e, ...a, ...e, ...f); }
  const bg = new T.BufferGeometry(); bg.setAttribute("position", new T.Float32BufferAttribute(bp, 3)); ends.add(new T.Mesh(bg, new T.MeshBasicMaterial({ color: "#ffd400", side: T.DoubleSide })));
  for (const s of [-1, 1]) { const e = new T.Mesh(new T.ShapeGeometry(sh), new T.MeshStandardMaterial({ color: "#0e1a3b", roughness: .9, side: T.DoubleSide })); e.scale.x = s; e.position.set(s * 63, 0, 40); ends.add(e); }
  return ends;
}

/** Pubblico: ogni persona è un disegno ripetuto; il movimento lo fa la scheda grafica. */
export function crowd(max: number) {
  const part = (g: T.BufferGeometry, k: number) => { const q = g.index ? g.toNonIndexed() : g; q.setAttribute("aPart", new T.Float32BufferAttribute(new Array(q.attributes.position.count).fill(k), 1)); return q; };
  const geo = mergeGeometries([part(new T.CylinderGeometry(.27, .22, .62, 6, 1).scale(1, 1, .62).translate(0, .42, 0), 0), part(new T.SphereGeometry(.142, 6, 4).scale(.9, 1.22, 1).translate(0, .885, 0), 1), part(new T.SphereGeometry(.156, 6, 2, 0, 6.3, 0, 1.35).rotateX(-.35).translate(0, .925, -.012), 3), part(new T.CylinderGeometry(.065, .055, .56, 3, 1, true).translate(.29, .43, .03), 2), part(new T.CylinderGeometry(.065, .055, .56, 3, 1, true).translate(-.29, .43, .03), 2)])!;
  const u = { uT: { value: 0 }, uH: { value: 0 }, uA: { value: 0 } }, mat = new T.MeshStandardMaterial({ roughness: .9 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aPart; attribute float aTeam; uniform float uT,uH,uA; float hsh(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        float r1=hsh(instanceMatrix[3].xz), ex=clamp(mix(uH,uA,aTeam)*(.65+.7*hsh(instanceMatrix[3].zx)),0.,1.);
        if(aPart>1.5&&aPart<2.5){ vec3 sh=vec3(sign(position.x)*.27,.69,.03), q=position-sh; float a=ex*(2.75+.25*sin(uT*8.+r1*6.3))+r1*.35; transformed=sh+vec3(q.x-q.y*.25*ex*sign(position.x),q.y*cos(a),-q.y*sin(a)); }
        transformed.x+=sin(uT*1.1+r1*6.3)*.035*position.y; transformed.y+=abs(sin(uT*6.5+r1*6.3))*.42*ex;`)
      .replace("#include <color_vertex>", `#include <color_vertex>
        float r2=hsh(instanceMatrix[3].zx+3.1);
        if(aPart>.5&&aPart<1.5) vColor.rgb=mix(vec3(.62,.40,.28),vec3(.16,.08,.05),r2*r2*r2); else if(aPart>2.5) vColor.rgb=mix(vec3(.02,.014,.01),vec3(.16,.09,.04),r2*r2);
        else if(aPart>1.5) vColor.rgb*=.9;`);
  };
  const R = rim(), seats: { x: number; y: number; z: number; r: number; t: number }[] = [];
  ROWS.forEach((row, ri) => {
    const pts = R.map((p) => [p.x + p.nx * row.d, p.z + p.nz * row.d, p.nx, p.nz]); let run = .6 + (ri % 2) * .5, walked = 0;
    for (let i = 1; i < pts.length; i++) {
      const [ax, az, an, am] = pts[i - 1], [bx, bz, bn, bm] = pts[i], L = Math.hypot(bx - ax, bz - az);
      while (run < L) { const t = run / L, x = ax + (bx - ax) * t, z = az + (bz - az) * t, w = walked + run; run += 1.3; const nx = an + (bn - an) * t, nz = am + (bm - am) * t; if (((w / (1 + row.d / 90)) % 19) < 1.5 || rnd() > .965) continue; seats.push({ x: x + (rnd() - .5) * .2, y: row.y, z, r: Math.atan2(-nx, -nz), t: x < 0 ? 0 : 1 }); }
      run -= L; walked += L;
    }
  });
  // prima fila di chi guarda: si vedono di spalle
  for (let r = 0; r < 8; r++) for (let x = -66 + (r % 2) * .6; x < 66; x += 1.3) if (Math.abs((x % 22) + (x < 0 ? 22 : 0) - 11) > .8 && rnd() < .95) seats.push({ x, y: 1.1 + r * .5, z: 49.2 + r * 1.6, r: Math.PI, t: x < 0 ? 0 : 1 });
  for (let i = seats.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [seats[i], seats[j]] = [seats[j], seats[i]]; }
  const n = Math.min(max, seats.length), m = new T.InstancedMesh(geo, mat, n), o = new T.Object3D(), c = new T.Color(), team = new Float32Array(n);
  const H = ["#d9b21a", "#e0bb2a", "#c79f12", "#1c3f97", "#16306f", "#c9cfdd", "#20242e", "#7c2a26"], A = ["#c9d0df", "#dfe4ee", "#aab5cc", "#e8ebf2", "#33539f", "#26334f", "#1d2027", "#2f6b52"];
  seats.slice(0, n).forEach((s, i) => { const t = rnd() < .93 ? s.t : 1 - s.t; team[i] = t; const k = 1.42 + rnd() * .28; o.position.set(s.x, s.y, s.z); o.rotation.y = s.r + (rnd() - .5) * .3; o.scale.set(k * (1.1 + rnd() * .22), k, k); o.updateMatrix(); m.setMatrixAt(i, o.matrix); const p = t ? A : H, q = Math.floor(rnd() ** 1.5 * p.length); m.setColorAt(i, c.set(p[q]).multiplyScalar((.4 + rnd() * .34) * (1 - Math.min(.35, Math.max(0, s.y - 3) * .014)))); });
  geo.setAttribute("aTeam", new T.InstancedBufferAttribute(team, 1)); m.frustumCulled = false; return { m, u, full: n, seats };
}

export function flags(seats: { x: number; y: number; z: number; r: number; t: number }[], u: { uT: { value: number } }) {
  const N = 54, g = new T.PlaneGeometry(3.6, 2.3, 12, 4).translate(1.8, 3.9, 0), mat = new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: .8 });
  mat.map = canvasTex(128, 80, (c) => { c.fillStyle = "#fff"; c.fillRect(0, 0, 128, 80); c.fillStyle = "#24449c"; c.fillRect(0, 27, 128, 26); });
  mat.onBeforeCompile = (s) => { s.uniforms.uT = u.uT; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uT;").replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat q=instanceMatrix[3].x*3.1+instanceMatrix[3].z; float w=position.x/3.6; transformed.z+=sin(uT*5.+q-position.x*2.1)*.5*w; transformed.y+=sin(uT*3.6+q-position.x*1.6)*.22*w-.35*w*w;"); };
  const m = new T.InstancedMesh(g, mat, N), poles = new T.InstancedMesh(new T.CylinderGeometry(.045, .045, 5.2, 5).translate(0, 2.6, 0), new T.MeshStandardMaterial({ color: "#a9b4cc" }), N), o = new T.Object3D(), c = new T.Color();
  const pick = seats.filter((s) => Math.abs(s.x) > 26 && s.y < 13 && s.z < 20).slice(0, N);
  pick.forEach((s, i) => { o.position.set(s.x, s.y + .6, s.z); o.rotation.set(0, s.r + (rnd() - .5) * .9 + (rnd() > .5 ? 0 : Math.PI), (rnd() - .5) * .5); o.scale.setScalar(.8 + rnd() * .5); o.updateMatrix(); m.setMatrixAt(i, o.matrix); poles.setMatrixAt(i, o.matrix); m.setColorAt(i, c.set(s.t ? "#eef1f8" : "#ffd016")); });
  const G = new T.Group(); m.frustumCulled = poles.frustumCulled = false; G.add(m, poles); return G;
}

export function boards() {
  const map = canvasTex(2048, 64, (g) => { g.fillStyle = "#ffd400"; g.fillRect(0, 0, 2048, 64); g.fillStyle = "#040915"; g.font = 'italic 800 50px "Barlow Condensed"'; g.textBaseline = "middle"; for (let i = 0; i < 4; i++) { g.fillText("TRADING ANALYTICS", 40 + i * 512, 34); g.save(); g.transform(1, 0, -.25, 1, 0, 0); g.fillRect(442 + i * 512, 14, 13, 36); g.restore(); } });
  map.wrapS = T.RepeatWrapping; const G = new T.Group();
  const add = (w: number, x: number, z: number, r: number) => { const t = map.clone(); t.repeat.x = w / 72; t.needsUpdate = true; tex.push(t); const b = new T.Mesh(new T.PlaneGeometry(w, 2.25), new T.MeshBasicMaterial({ map: t, color: "#e6e6e6" })); b.position.set(x, 1.2, z); b.rotation.y = r; G.add(b); const k = new T.Mesh(new T.BoxGeometry(w, 2.4, .5), new T.MeshStandardMaterial({ color: "#0a1126" })); k.position.set(x - Math.sin(r) * .3, 1.2, z - Math.cos(r) * .3); k.rotation.y = r; k.castShadow = true; G.add(k); };
  const tex: T.Texture[] = []; add(108, 0, -39.5, 0); add(29, -58, -23, Math.PI / 2); add(29, -58, 23, Math.PI / 2); add(29, 58, -23, -Math.PI / 2); add(29, 58, 23, -Math.PI / 2);
  // parapetto davanti alla prima fila
  const wall = new T.Mesh(new T.BoxGeometry(136, 2, .5), new T.MeshStandardMaterial({ color: "#16254f", roughness: .8 })); wall.position.set(0, 1, 47.6); wall.receiveShadow = true; G.add(wall);
  for (let r = 0; r < 8; r++) { const s = new T.Mesh(new T.BoxGeometry(136, 1 + r * .5, 1.6), new T.MeshStandardMaterial({ color: r % 2 ? "#0c1534" : "#0f1a3d", roughness: 1 })); s.position.set(0, (1 + r * .5) / 2, 49.2 + r * 1.6); G.add(s); }
  return { G, tex };
}

export function goals() {
  const G = new T.Group(), white = new T.MeshStandardMaterial({ color: "#ffffff", roughness: .35 }), w = 8, h = 5.3, dp = 4.8;
  const net = canvasTex(256, 256, (g) => { g.clearRect(0, 0, 256, 256); g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 7; for (let i = 0; i <= 256; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); } }); net.wrapS = net.wrapT = T.RepeatWrapping;
  const bar = (a: T.Vector3, b: T.Vector3, r = .15) => { const l = a.distanceTo(b), m = new T.Mesh(new T.CylinderGeometry(r, r, l, 10), white); m.position.copy(a).lerp(b, .5); m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), b.clone().sub(a).normalize()); m.castShadow = true; return m; };
  for (const s of [-1, 1]) {
    const v = (x: number, y: number, z: number) => new T.Vector3(s * (52.5 + x), y, z);
    G.add(bar(v(0, 0, -w), v(0, h, -w)), bar(v(0, 0, w), v(0, h, w)), bar(v(0, h, -w), v(0, h, w)), bar(v(0, h, -w), v(1.5, h, -w), .06), bar(v(0, h, w), v(1.5, h, w), .06), bar(v(1.5, h, -w), v(dp, 0, -w), .06), bar(v(1.5, h, w), v(dp, 0, w), .06));
    const quad = (p: T.Vector3[], ru: number, rv: number) => { const g = new T.BufferGeometry().setFromPoints([p[0], p[1], p[2], p[0], p[2], p[3]]); g.setAttribute("uv", new T.Float32BufferAttribute([0, 0, ru, 0, ru, rv, 0, 0, ru, rv, 0, rv], 2)); g.computeVertexNormals(); G.add(new T.Mesh(g, new T.MeshBasicMaterial({ map: net, transparent: true, opacity: .5, side: T.DoubleSide, depthWrite: false }))); };
    quad([v(dp, 0, -w), v(dp, 0, w), v(1.5, h, w), v(1.5, h, -w)], 6, 2.4); quad([v(0, h, -w), v(0, h, w), v(1.5, h, w), v(1.5, h, -w)], 6, .7);
    for (const z of [-w, w]) quad([v(0, 0, z), v(dp, 0, z), v(1.5, h, z), v(0, h, z)], 1.6, 2);
    for (const z of [-34, 34]) { G.add(bar(new T.Vector3(s * 52.5, 0, z), new T.Vector3(s * 52.5, 3.4, z), .07)); const f = new T.Mesh(new T.PlaneGeometry(1.5, 1), new T.MeshStandardMaterial({ color: "#ffd400", side: T.DoubleSide })); f.position.set(s * 52.5 - s * .8, 2.85, z); G.add(f); }
  }
  return G;
}

export function lamps() {
  const G = new T.Group(), steel = new T.MeshStandardMaterial({ color: "#2a3a68", roughness: .6, metalness: .4 });
  const flare = canvasTex(128, 128, (g) => { const q = g.createRadialGradient(64, 64, 0, 64, 64, 64); q.addColorStop(0, "rgba(255,250,232,1)"); q.addColorStop(.12, "rgba(255,246,214,.55)"); q.addColorStop(.4, "rgba(190,205,255,.1)"); q.addColorStop(1, "rgba(120,150,255,0)"); g.fillStyle = q; g.fillRect(0, 0, 128, 128); });
  for (const s of [-1, 1]) {
    const M = new T.Group(), H = 57; M.position.set(s * 72, 0, -84);
    const pole = new T.Mesh(new T.CylinderGeometry(.9, 1.7, H, 8), steel); pole.position.y = H / 2; M.add(pole);
    const P = new T.Group(); P.position.y = H; P.add(new T.Mesh(new T.BoxGeometry(18, 11, .8), steel));
    for (let i = 0; i < 15; i++) { const x = -6.4 + (i % 5) * 3.2, y = -3.2 + Math.floor(i / 5) * 3.2, l = new T.Mesh(new T.CircleGeometry(1.18, 16), new T.MeshBasicMaterial({ color: "#fffbee", toneMapped: false })); l.position.set(x, y, .5); P.add(l); }
    const f = new T.Sprite(new T.SpriteMaterial({ map: flare, blending: T.AdditiveBlending, depthWrite: false, opacity: .8 })); f.scale.set(52, 40, 1); f.position.z = 3; P.add(f);
    M.add(P); G.add(M); M.updateMatrixWorld(); P.lookAt(0, 0, 10);
    // fascio di luce nell'aria: si perde ai bordi e prima di arrivare alle torri
    const a = new T.Vector3(s * 72, H, -84), b = new T.Vector3(-s * 4, 0, 6), L = a.distanceTo(b);
    const m = new T.Mesh(new T.CylinderGeometry(6, 34, L, 40, 1, true), new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
      vertexShader: "varying vec3 n,v; varying float k; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); n=normalMatrix*normal; v=-p.xyz; k=uv.y; gl_Position=projectionMatrix*p; }",
      fragmentShader: "varying vec3 n,v; varying float k; void main(){ float e=abs(dot(normalize(n),normalize(v))); gl_FragColor=vec4(vec3(.86,.9,1.)*.11*e*e*e*smoothstep(.42,1.,k),1.); }" }));
    m.position.copy(a).lerp(b, .5); m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), a.clone().sub(b).normalize()); G.add(m);
  }
  return G;
}

/** Panchine: schienale, tettuccio e sedili. */
export function dugouts() {
  const G = new T.Group(), navy = new T.MeshStandardMaterial({ color: "#14234d", roughness: .5 }), clear = new T.MeshStandardMaterial({ color: "#a9bbea", roughness: .15, transparent: true, opacity: .28, side: T.DoubleSide, depthWrite: false }), seat = new T.MeshStandardMaterial({ color: "#ffd400", roughness: .6 });
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: T.Material) => { const b = new T.Mesh(new T.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = m !== clear; b.receiveShadow = true; G.add(b); return b; };
  for (const s of [-1, 1]) { const x = s * 26; box(19, 2.3, .3, x, 1.15, 45.7, navy); box(19, .12, 3.6, x, 5.3, 44.2, clear); box(19, 3, .1, x, 3.8, 45.75, clear); for (const e of [-9.5, 9.5]) { box(.2, 5.3, .2, x + e, 2.65, 45.7, navy); box(.2, 5.3, .2, x + e, 2.65, 42.5, navy); } for (let i = 0; i < 7; i++) box(1.5, .3, 1.3, x - 7.2 + i * 2.4, 1.05, 44.5, seat); }
  return G;
}

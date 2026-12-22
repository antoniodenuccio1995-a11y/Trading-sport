// Persone: uno scheletro solo, copiato per tutti (giocatori, arbitri, addetti). Ogni parte del corpo è un disegno unico ripetuto.
import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type Kit = "h" | "a" | "x";
export interface Person {
  kit: Kit; shirt: string; shorts: string; socks: string; boots: string; skin: string; hair: string | null; num: number; tall: number;
  x: number; z: number; vx: number; vz: number; head: number; ph: number; run: number; up: number; wantUp: number; back: number; seed: number; sit?: boolean;
}
export const SCALE = 2.35;

const cyl = (a: number, b: number, l: number, seg = 10) => new T.CylinderGeometry(a, b, l, seg, 1).translate(0, -l / 2, 0);
const lathe = (p: [number, number][], z: number, seg = 16) => new T.LatheGeometry(p.map(([r, y]) => new T.Vector2(r, y)), seg).scale(1, 1, z);
const merge = (g: T.BufferGeometry[]) => mergeGeometries(g.map((x) => x.index ? x.toNonIndexed() : x))!;

/** Maglia: il davanti è ai bordi del foglio, la schiena (con il numero) al centro. */
export function shirtMap(kind: "h" | "a") {
  const W = 1024, H = 512, c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d")!, home = kind === "h", navy = "#143083";
  const at = (x: number, f: () => void) => { for (const o of [-W, 0, W]) { g.save(); g.translate(x + o, 0); f(); g.restore(); } };
  g.fillStyle = home ? "#ffcf0d" : "#eef1f8"; g.fillRect(0, 0, W, H);
  if (home) for (let k = -2; k <= 2; k++) at(k * 78, () => { g.fillStyle = navy; g.fillRect(-15, 70, 30, H); });
  else { g.fillStyle = navy; g.fillRect(0, 214, W, 34); g.fillStyle = "#5474c8"; g.fillRect(0, 252, W, 14); }
  // fianchi, orlo, spalle, colletto
  g.fillStyle = home ? navy : "#5474c8"; for (const x of [W * .25, W * .75]) g.fillRect(x - 24, 90, 48, H);
  g.fillStyle = navy; g.fillRect(0, H - 14, W, 14); g.fillRect(0, 0, W, 46);
  at(0, () => { g.fillStyle = navy; g.beginPath(); g.moveTo(-62, 40); g.lineTo(0, 118); g.lineTo(62, 40); g.fill(); g.fillStyle = home ? "#ffcf0d" : "#eef1f8"; g.beginPath(); g.moveTo(-34, 40); g.lineTo(0, 84); g.lineTo(34, 40); g.fill(); });
  // stemma sul cuore
  at(92, () => { g.fillStyle = "#fff"; g.beginPath(); g.moveTo(-23, 128); g.lineTo(23, 128); g.lineTo(23, 160); g.quadraticCurveTo(20, 182, 0, 192); g.quadraticCurveTo(-20, 182, -23, 160); g.fill(); g.fillStyle = "#c22b2b"; g.fillRect(-15, 136, 30, 14); g.fillStyle = navy; g.fillRect(-15, 153, 30, 14); });
  // pieghe del tessuto
  for (let i = 0; i < 46; i++) { const x = Math.random() * W, y = 170 + Math.random() * 320, l = 60 + Math.random() * 120; g.strokeStyle = i % 2 ? "rgba(255,255,255,.09)" : "rgba(4,10,30,.12)"; g.lineWidth = 7 + Math.random() * 10; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 24, y + l / 2, x - 12, y + l); g.stroke(); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}

export class People {
  group = new T.Group();
  private parts: Record<string, { m: T.InstancedMesh; at: T.Object3D[]; who?: Kit }> = {};
  private root = new T.Object3D(); private n: Record<string, T.Object3D> = {};
  private numbers: T.Mesh[] = [];

  constructor(public list: Person[]) {
    const mk = (name: string, p: T.Object3D, x = 0, y = 0, z = 0) => { const o = new T.Object3D(); o.position.set(x, y, z); p.add(o); this.n[name] = o; return o; };
    const hip = mk("hip", this.root, 0, .93), chest = mk("chest", hip, 0, .04);
    mk("head", chest, 0, .572, .012);
    for (const s of [-1, 1]) {
      const k = s < 0 ? "R" : "L";
      const th = mk("thigh" + k, hip, s * .085, -.03), sh = mk("shin" + k, th, 0, -.42); mk("boot" + k, sh, 0, -.41);
      const ua = mk("arm" + k, chest, s * .222, .452), fa = mk("fore" + k, ua, 0, -.27); void fa;
    }
    const N = list.length, col = (g: T.BufferGeometry, r = .75) => new T.InstancedMesh(g, new T.MeshStandardMaterial({ roughness: r }), N);
    const torso = lathe([[.168, -.085], [.182, -.08], [.17, .03], [.176, .16], [.198, .3], [.206, .39], [.192, .452], [.145, .492], [.082, .52], [.062, .548]], .62, 24);
    const add = (name: string, m: T.InstancedMesh, at: string[], who?: Kit) => {
      if (at.length > 1) { const mm = new T.InstancedMesh(m.geometry, m.material, N * at.length); m = mm; }
      m.castShadow = true; m.frustumCulled = false; this.parts[name] = { m, at: at.map((a) => this.n[a]), who }; this.group.add(m);
    };
    for (const k of ["h", "a"] as const) add("torso" + k, new T.InstancedMesh(torso, new T.MeshStandardMaterial({ map: shirtMap(k), roughness: .7 }), N), ["chest"], k);
    add("torsox", col(torso), ["chest"], "x");
    add("pelvis", col(lathe([[.001, .02], [.15, .02], [.17, -.06], [.168, -.13], [.001, -.17]], .68)), ["hip"]);
    add("short", col(cyl(.098, .13, .32, 14)), ["thighL", "thighR"]);
    add("thigh", col(lathe([[.001, 0], [.08, 0], [.082, -.12], [.07, -.27], [.052, -.38], [.054, -.43], [.001, -.44]] .reverse() as [number, number][], 1, 12), .6), ["thighL", "thighR"]);
    add("shin", col(lathe([[.001, .05], [.05, .035], [.058, -.02], [.062, -.12], [.054, -.24], [.037, -.36], [.04, -.42], [.001, -.43]] .reverse() as [number, number][], 1.05, 12)), ["shinL", "shinR"]);
    add("boot", col(new T.SphereGeometry(.06, 10, 6).scale(.8, .62, 2.15).translate(0, -.02, .055), .4), ["bootL", "bootR"]);
    add("sleeve", col(merge([cyl(.06, .072, .19, 12), new T.SphereGeometry(.061, 12, 8)])), ["armL", "armR"]);
    add("arm", col(lathe([[.001, .02], [.04, 0], [.046, -.12], [.038, -.24], [.034, -.29], [.001, -.3]] .reverse() as [number, number][], 1, 10), .6), ["armL", "armR"]);
    add("fore", col(merge([cyl(.038, .025, .24), new T.SphereGeometry(.041, 8, 6).scale(.8, 1.35, .7).translate(0, -.275, 0)]), .6), ["foreL", "foreR"]);
    add("headm", col(merge([new T.SphereGeometry(.105, 16, 12).scale(.88, 1.14, 1).translate(0, .1, 0), cyl(.05, .058, .14).translate(0, .06, -.012), new T.SphereGeometry(.017, 6, 5).translate(0, .09, .105), new T.SphereGeometry(.022, 6, 5).translate(.092, .095, 0), new T.SphereGeometry(.022, 6, 5).translate(-.092, .095, 0)]), .55), ["head"]);
    add("hair", col(merge([new T.SphereGeometry(.113, 16, 8, 0, Math.PI * 2, 0, 1.42).scale(.9, 1.12, 1.02).rotateX(-.42).translate(0, .108, -.006)]), .9), ["head"]);
    const face = merge([-1, 1].flatMap((s) => [new T.SphereGeometry(.0125, 6, 5).translate(s * .036, .118, .094), new T.BoxGeometry(.036, .008, .01).translate(s * .037, .142, .097)]).concat(new T.BoxGeometry(.04, .007, .01).translate(0, .045, .096)));
    add("face", new T.InstancedMesh(face, new T.MeshBasicMaterial({ color: "#1c120d" }), N), ["head"]);
    const C = new T.Color(), paint = (name: string, f: (p: Person) => string) => { const { m, at } = this.parts[name]; list.forEach((p, i) => at.forEach((_, j) => m.setColorAt(i * at.length + j, C.set(f(p))))); };
    paint("torsox", (p) => p.shirt); paint("pelvis", (p) => p.shorts); paint("short", (p) => p.shorts); paint("shin", (p) => p.socks); paint("boot", (p) => p.boots); paint("sleeve", (p) => p.shirt);
    for (const k of ["thigh", "arm", "fore", "headm"]) paint(k, (p) => p.skin); paint("hair", (p) => p.hair ?? p.skin);
    // numeri sulla schiena: un foglio solo con tutti i numeri
    const c = document.createElement("canvas"); c.width = 1024; c.height = 512; const g = c.getContext("2d")!; g.font = 'italic 800 150px "Barlow Condensed"'; g.textAlign = "center"; g.textBaseline = "middle";
    list.forEach((p, i) => { if (!p.num) return; g.fillStyle = p.kit === "x" ? "#ffffff" : "#0b1d4f"; g.fillText(String(p.num), (i % 8) * 128 + 64, Math.floor(i / 8) * 170 + 90); });
    const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4;
    const mat = new T.MeshStandardMaterial({ map, transparent: true, alphaTest: .4, roughness: .7 });
    list.forEach((p, i) => {
      const q = new T.PlaneGeometry(.21, .27), uv = q.attributes.uv; const cx = i % 8, cy = Math.floor(i / 8);
      for (let k = 0; k < 4; k++) uv.setXY(k, (cx + uv.getX(k)) / 8, 1 - (cy * 170 + (1 - uv.getY(k)) * 170) / 512);
      const m = new T.Mesh(q.rotateY(Math.PI).translate(0, .29, -.128), mat); m.matrixAutoUpdate = false; m.visible = !!p.num; this.numbers.push(m); this.group.add(m);
    });
    this.feet = this.shade();
  }

  /** Ombre leggere dei quattro fari, più quella vera della luce principale. */
  private feet: T.InstancedMesh;
  private shade() {
    const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d")!;
    for (const [a, l] of [[.5, 1], [2.3, .85], [3.9, .9], [5.5, .8]]) { g.save(); g.translate(64, 64); g.rotate(a); const q = g.createLinearGradient(0, 0, 60 * l, 0); q.addColorStop(0, "rgba(0,0,0,.42)"); q.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = q; g.beginPath(); g.ellipse(28 * l, 0, 32 * l, 6.5, 0, 0, 7); g.fill(); g.restore(); }
    const q = g.createRadialGradient(64, 64, 0, 64, 64, 15); q.addColorStop(0, "rgba(0,0,0,.6)"); q.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = q; g.fillRect(0, 0, 128, 128);
    const m = new T.InstancedMesh(new T.PlaneGeometry(5.6, 5.6).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), this.list.length);
    m.frustumCulled = false; m.renderOrder = 2; this.group.add(m); return m;
  }

  pose(time: number) {
    const n = this.n, hidden = new T.Matrix4().makeScale(0, 0, 0);
    this.list.forEach((p, i) => {
      const a = p.run, s = Math.sin(p.ph), c = Math.cos(p.ph), br = Math.sin(time * 1.6 + p.seed * 9), k = SCALE * p.tall, u = p.up, b = p.back * (1 - u);
      this.root.position.set(p.x, u * Math.abs(Math.sin(time * 7 + p.seed * 6)) * .55, p.z); this.root.rotation.y = p.head; this.root.scale.setScalar(k);
      n.hip.position.y = .93 + Math.abs(s) * .045 * a - .02 * a; n.hip.rotation.set(.1 * a, s * .16 * a + br * .02, 0);
      n.chest.rotation.set(.07 * a + br * .008, -s * .26 * a + br * .03, 0); n.head.rotation.set(-.08 * a, Math.sin(time * .5 + p.seed * 20) * .22 * (1 - a), 0);
      for (const [q, e] of [["L", 1], ["R", -1]] as const) {
        const f = s * e, v = c * e, o = q === "L" ? 1 : -1;
        n["thigh" + q].rotation.set(-f * .82 * a - .12 * a, 0, o * .045 * (1 - a)); n["shin" + q].rotation.x = a * (.22 + 1.25 * Math.max(0, v)) + .03; n["boot" + q].rotation.x = a * .25 * Math.max(0, -f);
        n["arm" + q].rotation.set(T.MathUtils.lerp(f * .75 * a + b * .42, -2.75 + br * .12, u), 0, o * (.13 + .1 * a - b * .1 + u * .22));
        n["fore" + q].rotation.set(T.MathUtils.lerp(-.14 - 1.15 * a + b * .1, -.25, u), 0, -o * b * .75);
      }
      if (p.sit) { this.root.position.y = -.4 * k; for (const q of ["L", "R"]) { n["thigh" + q].rotation.set(-1.45, 0, q === "L" ? .12 : -.12); n["shin" + q].rotation.x = 1.4; n["boot" + q].rotation.x = 0; } n.chest.rotation.x = .16 + br * .02; }
      hidden.makeTranslation(p.x, .06, p.z); this.feet.setMatrixAt(i, hidden); hidden.makeScale(0, 0, 0);
      this.root.updateMatrixWorld(true);
      for (const key in this.parts) { const x = this.parts[key]; x.at.forEach((o, j) => x.m.setMatrixAt(i * x.at.length + j, (x.who && x.who !== p.kit) || (key === "hair" && !p.hair) ? hidden : o.matrixWorld)); }
      this.numbers[i].matrix.copy(n.chest.matrixWorld);
    });
    this.feet.instanceMatrix.needsUpdate = true; for (const k in this.parts) this.parts[k].m.instanceMatrix.needsUpdate = true;
  }
}

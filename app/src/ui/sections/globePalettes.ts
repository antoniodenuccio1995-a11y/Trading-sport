// Colori del globo. Sui temi scuri uno stile "elettrico" a scelta; sui temi chiari uno stile da atlante.
// Il giallo (o il verde) dei paesi accesi è sempre l'accento del tema.
export interface Palette {
  sea: string; sea2: string; land: string; landOn: string; coast: string; coastOn: string; coastW: number; coastGlow: number;
  border: string; borderA: number; river: string; riverA: number; lake: string; ice: string; grid: string;
  atmo: string; atmo2: string; limb: string; limbW: number; limbGlow: number; spec: string; rim: string; stars: boolean; star: string;
  /** Terre fatte di punti (stile Punti). */ dots: string | null;
  /** Luci delle città: colore, e quanto si vedono di giorno (di notte sempre piene). */ city: string | null; cityDay: number;
  /** Punti agli incroci del reticolo. */ gridDots: string | null;
  night: string; hot: string; hotEdge: string; hotEdgeOn: string; dot: string; label: string; font: string;
}
type Base = Omit<Palette, "hot" | "font">;

export const GLOBE_STYLES: Record<string, { label: string; preview: string; p: Base }> = {
  neon: {
    label: "Neon", preview: "radial-gradient(circle at 35% 30%, #0b2a7a, #01030f 70%), #01030f",
    p: {
      sea: "#010414", sea2: "#0a2a7a", land: "#0e2c80", landOn: "#1a42a8", coast: "#19d9ff", coastOn: "#9ffbff", coastW: 0.9, coastGlow: 3.5,
      border: "#3cc4ff", borderA: 0.55, river: "#2fd2ff", riverA: 0.45, lake: "#030c33", ice: "#a9e2f5", grid: "rgba(0,200,255,.12)",
      atmo: "rgba(20,170,255,.85)", atmo2: "rgba(0,110,255,.28)", limb: "#5fd0ff", limbW: 2.2, limbGlow: 9, spec: "rgba(140,220,255,.16)", rim: "rgba(0,0,8,.55)",
      stars: true, star: "#d6f4ff", dots: null, city: "#ffe7a3", cityDay: 0.08, gridDots: null, night: "rgba(0,0,6,.04)", hotEdge: "#fff3a6", hotEdgeOn: "#ffffff", dot: "#ffffff", label: "rgba(170,245,255,.9)",
    },
  },
  elettrico: {
    label: "Blu elettrico", preview: "radial-gradient(circle at 35% 30%, #3b74ff, #0c32a8 55%, #020a2c)",
    p: {
      sea: "#03103a", sea2: "#1240c8", land: "#2560f0", landOn: "#4a86ff", coast: "#a8eeff", coastOn: "#ffffff", coastW: 0.7, coastGlow: 2.5,
      border: "#ffffff", borderA: 0.35, river: "#8fdcff", riverA: 0.55, lake: "#0a2384", ice: "#e8f5ff", grid: "rgba(140,200,255,.13)",
      atmo: "rgba(60,150,255,.9)", atmo2: "rgba(40,100,255,.3)", limb: "#8fc0ff", limbW: 2.4, limbGlow: 10, spec: "rgba(255,255,255,.2)", rim: "rgba(0,0,12,.55)",
      stars: true, star: "#e3ecff", dots: null, city: "#fff1c4", cityDay: 0.08, gridDots: null, night: "rgba(0,0,14,.045)", hotEdge: "#fff3a6", hotEdgeOn: "#ffffff", dot: "#ffffff", label: "rgba(235,242,255,.9)",
    },
  },
  punti: {
    label: "Punti", preview: "radial-gradient(circle at 35% 30%, #0b5a66, #00060c 70%)",
    p: {
      sea: "#00050b", sea2: "#03303c", land: "rgba(0,0,0,0)", landOn: "rgba(80,255,255,.08)", coast: "rgba(90,250,255,.35)", coastOn: "#b8fffa", coastW: 0.6, coastGlow: 2,
      border: "#5ff7ff", borderA: 0, river: "#5ff7ff", riverA: 0, lake: "rgba(0,0,0,0)", ice: "rgba(0,0,0,0)", grid: "rgba(60,240,255,.16)",
      atmo: "rgba(40,240,255,.7)", atmo2: "rgba(0,200,255,.2)", limb: "#59f3ff", limbW: 1.8, limbGlow: 8, spec: "rgba(80,255,255,.08)", rim: "rgba(0,0,0,.5)",
      stars: true, star: "#c9fffb", dots: "#5ff7ff", city: "#ffffff", cityDay: 0.15, gridDots: null,
      hotEdge: "#fff3a6", hotEdgeOn: "#ffffff", dot: "#ffffff", label: "rgba(150,255,248,.9)", night: "rgba(0,0,0,.03)",
    },
  },
  contorni: {
    label: "Contorni", preview: "radial-gradient(circle at 35% 30%, #1a4fb0, #01050f 70%)",
    p: {
      sea: "#01040e", sea2: "#08204a", land: "rgba(40,110,255,.16)", landOn: "rgba(70,140,255,.3)", coast: "#4fa8ff", coastOn: "#cfe6ff", coastW: 1.1, coastGlow: 6,
      border: "#4fa8ff", borderA: 0.3, river: "#4fa8ff", riverA: 0.25, lake: "#01040e", ice: "rgba(120,180,255,.2)", grid: "rgba(80,150,255,.2)",
      atmo: "rgba(50,140,255,.75)", atmo2: "rgba(40,100,255,.22)", limb: "#6fb6ff", limbW: 2, limbGlow: 9, spec: "rgba(120,180,255,.08)", rim: "rgba(0,0,0,.5)",
      stars: true, star: "#e3ecff", dots: null, city: "#f2f6ff", cityDay: 0.2, gridDots: "#a9cbff",
      hotEdge: "#fff3a6", hotEdgeOn: "#ffffff", dot: "#ffffff", label: "rgba(200,225,255,.9)", night: "rgba(0,0,10,.03)",
    },
  },
  ologramma: {
    label: "Ologramma", preview: "radial-gradient(circle at 35% 30%, #00463f, #000710 70%)",
    p: {
      sea: "#000710", sea2: "#00213d", land: "rgba(0,255,236,.08)", landOn: "rgba(0,255,236,.2)", coast: "#00fff0", coastOn: "#b8fffa", coastW: 1.1, coastGlow: 4.5,
      border: "#00fff0", borderA: 0.35, river: "#00c8ff", riverA: 0.4, lake: "#000a18", ice: "rgba(210,255,255,.28)", grid: "rgba(0,255,236,.16)",
      atmo: "rgba(0,255,230,.7)", atmo2: "rgba(0,190,255,.22)", limb: "#3ffff2", limbW: 2, limbGlow: 9, spec: "rgba(0,255,236,.09)", rim: "rgba(0,0,0,.5)",
      stars: true, star: "#c9fffb", dots: null, city: "#e8fffd", cityDay: 0.08, gridDots: null, night: "rgba(0,0,0,.04)", hotEdge: "#fff3a6", hotEdgeOn: "#ffffff", dot: "#ffffff", label: "rgba(150,255,248,.9)",
    },
  },
};

const LIGHT: Base = {
  sea: "#7fbbe6", sea2: "#dff1fc", land: "#f4f1e4", landOn: "#fffbe0", coast: "rgba(20,60,90,.5)", coastOn: "rgba(10,40,70,.9)", coastW: 0.6, coastGlow: 0,
  border: "#53636f", borderA: 0.35, river: "#3b8fd6", riverA: 0.6, lake: "#92c6ec", ice: "#ffffff", grid: "rgba(20,60,100,.13)",
  atmo: "rgba(70,150,230,.38)", atmo2: "rgba(70,150,230,.12)", limb: "rgba(60,130,210,.6)", limbW: 1.2, limbGlow: 0, spec: "rgba(255,255,255,.35)", rim: "rgba(0,30,60,.28)",
  stars: false, star: "#000", dots: null, city: null, cityDay: 0, gridDots: null, night: "rgba(10,30,70,.022)", hotEdge: "#0b3d24", hotEdgeOn: "#000000", dot: "#0b2a1a", label: "rgba(16,36,26,.75)",
};
export const DEFAULT_STYLE = "neon";

/** Stile scelto in Impostazioni (vale sui temi scuri). */
export function getGlobeStyle(): string {
  try { const s = localStorage.getItem("ta.globeStyle"); const v = s ? JSON.parse(s) : null; if (typeof v === "string" && GLOBE_STYLES[v]) return v; } catch { /* memoria non disponibile */ }
  return DEFAULT_STYLE;
}
export const GLOBE_STYLE_EVENT = "ta-globe-style";
export function setGlobeStyle(v: string) {
  try { localStorage.setItem("ta.globeStyle", JSON.stringify(v)); } catch { /* memoria non disponibile */ }
  dispatchEvent(new Event(GLOBE_STYLE_EVENT));
}

export function paletteFor(el: Element): Palette {
  const cs = getComputedStyle(el);
  const theme = document.documentElement.getAttribute("data-theme");
  const light = theme === "diurna" || theme === "classica";
  const base = light ? LIGHT : GLOBE_STYLES[getGlobeStyle()].p;
  return { ...base, hot: cs.getPropertyValue("--accent").trim() || "#ffd400", font: cs.getPropertyValue("--font-display").trim() || "sans-serif" };
}

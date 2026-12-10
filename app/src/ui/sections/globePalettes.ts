// Colori del globo. Sui temi scuri uno stile "elettrico" a scelta; sui temi chiari uno stile da atlante.
// Il giallo (o il verde) dei paesi accesi è sempre l'accento del tema.
export interface Palette {
  sea: string; sea2: string; land: string; landOn: string; coast: string; coastOn: string; coastW: number; coastGlow: number;
  border: string; borderA: number; river: string; riverA: number; lake: string; ice: string; grid: string;
  atmo: string; atmo2: string; limb: string; spec: string; rim: string; stars: boolean; star: string;
  night: string; hot: string; hotEdge: string; hotEdgeOn: string; dot: string; label: string; font: string;
}
type Base = Omit<Palette, "hot" | "font">;

export const GLOBE_STYLES: Record<string, { label: string; preview: string; p: Base }> = {
  neon: {
    label: "Neon", preview: "radial-gradient(circle at 35% 30%, #0b2a7a, #01030f 70%), #01030f",
    p: {
      sea: "#01030f", sea2: "#071750", land: "#0a1d55", landOn: "#10307e", coast: "#00e1ff", coastOn: "#9ffbff", coastW: 0.9, coastGlow: 3.5,
      border: "#22b8ff", borderA: 0.5, river: "#2fd2ff", riverA: 0.45, lake: "#030c33", ice: "#a9e2f5", grid: "rgba(0,200,255,.11)",
      atmo: "rgba(0,215,255,.6)", atmo2: "rgba(0,140,255,.2)", limb: "#55e8ff", spec: "rgba(120,220,255,.12)", rim: "rgba(0,0,8,.6)",
      stars: true, star: "#d6f4ff", night: "rgba(0,0,6,.04)", hotEdge: "#fff3a6", hotEdgeOn: "#ffffff", dot: "#ffffff", label: "rgba(170,245,255,.9)",
    },
  },
  elettrico: {
    label: "Blu elettrico", preview: "radial-gradient(circle at 35% 30%, #3b74ff, #0c32a8 55%, #020a2c)",
    p: {
      sea: "#020a2c", sea2: "#0c32a8", land: "#1f52e0", landOn: "#3b74ff", coast: "#9eeaff", coastOn: "#ffffff", coastW: 0.7, coastGlow: 2,
      border: "#ffffff", borderA: 0.32, river: "#8fdcff", riverA: 0.55, lake: "#0a2384", ice: "#e8f5ff", grid: "rgba(140,200,255,.12)",
      atmo: "rgba(70,150,255,.65)", atmo2: "rgba(40,90,255,.22)", limb: "#9cc2ff", spec: "rgba(255,255,255,.18)", rim: "rgba(0,0,12,.62)",
      stars: true, star: "#e3ecff", night: "rgba(0,0,14,.045)", hotEdge: "#fff3a6", hotEdgeOn: "#ffffff", dot: "#ffffff", label: "rgba(235,242,255,.9)",
    },
  },
  ologramma: {
    label: "Ologramma", preview: "radial-gradient(circle at 35% 30%, #00463f, #000710 70%)",
    p: {
      sea: "#000710", sea2: "#00213d", land: "rgba(0,255,236,.08)", landOn: "rgba(0,255,236,.2)", coast: "#00fff0", coastOn: "#b8fffa", coastW: 1.1, coastGlow: 4.5,
      border: "#00fff0", borderA: 0.35, river: "#00c8ff", riverA: 0.4, lake: "#000a18", ice: "rgba(210,255,255,.28)", grid: "rgba(0,255,236,.16)",
      atmo: "rgba(0,255,230,.5)", atmo2: "rgba(0,180,255,.16)", limb: "#00fff0", spec: "rgba(0,255,236,.07)", rim: "rgba(0,0,0,.55)",
      stars: true, star: "#c9fffb", night: "rgba(0,0,0,.04)", hotEdge: "#fff3a6", hotEdgeOn: "#ffffff", dot: "#ffffff", label: "rgba(150,255,248,.9)",
    },
  },
};

const LIGHT: Base = {
  sea: "#7fbbe6", sea2: "#dff1fc", land: "#f4f1e4", landOn: "#fffbe0", coast: "rgba(20,60,90,.5)", coastOn: "rgba(10,40,70,.9)", coastW: 0.6, coastGlow: 0,
  border: "#53636f", borderA: 0.35, river: "#3b8fd6", riverA: 0.6, lake: "#92c6ec", ice: "#ffffff", grid: "rgba(20,60,100,.13)",
  atmo: "rgba(70,150,230,.38)", atmo2: "rgba(70,150,230,.12)", limb: "rgba(60,130,210,.6)", spec: "rgba(255,255,255,.35)", rim: "rgba(0,30,60,.28)",
  stars: false, star: "#000", night: "rgba(10,30,70,.022)", hotEdge: "#0b3d24", hotEdgeOn: "#000000", dot: "#0b2a1a", label: "rgba(16,36,26,.75)",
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

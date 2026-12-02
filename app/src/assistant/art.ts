// Fulvio, la volpe d'area: immagini e animazioni per abito e azione.
// Oggi ci sono solo le tre figure ferme (una per abito) e i movimenti in CSS; le animazioni vere
// (camminata, corsa, cartellino…) si aggiungono mettendo i file in public/fulvio/ e descrivendoli in
// public/fulvio/manifest.json, senza toccare il codice. Le figure ferme sono importate qui:
// nel sito diventano file in assets/ (in cache per l'uso offline), nel file unico immagini incorporate.
import kit from "./img/kit.webp";
import hoodie from "./img/hoodie.webp";
import coach from "./img/coach.webp";

/** kit = maglia da capitano, hoodie = felpa e occhiali da analista, coach = tuta da allenatore. */
export type Outfit = "kit" | "hoodie" | "coach";
export type Action =
  | "idle" | "walk" | "run" | "stroll" | "think" | "stop" | "talk" | "wave"
  | "flag" | "card" | "cheer" | "fly" | "land" | "change";

export interface ArtClip {
  /** percorso relativo alla pagina (es. "fulvio/kit-walk.webp") */
  src: string;
  /** image = figura ferma (si muove con il CSS), animated = WebP/GIF animata, video = WebM/MP4 */
  kind: "image" | "animated" | "video";
  /** durata di una ripetizione, per le azioni che finiscono (stop, land, change, card) */
  ms?: number;
  loop?: boolean;
}
export type ArtManifest = Partial<Record<Outfit, Partial<Record<Action, ArtClip>>>>;

export const OUTFITS: Outfit[] = ["kit", "hoodie", "coach"];
export const ACTIONS: Action[] = ["idle", "walk", "run", "stroll", "think", "stop", "talk", "wave", "flag", "card", "cheer", "fly", "land", "change"];
/** Figure ferme di ripiego, sempre disponibili (anche offline e nel file unico). */
export const STILL: Record<Outfit, string> = { kit, hoodie, coach };

/** Durata dei movimenti CSS che finiscono da soli (ms); le azioni non elencate si ripetono. */
export const ONCE_MS: Partial<Record<Action, number>> = { stop: 520, land: 480, change: 560, card: 900, wave: 1500 };

/** Animazioni lette da public/fulvio/manifest.json (vuoto finché non ci sono file). */
export let ART: ArtManifest = {};

/** Tiene solo le voci valide: abito e azione noti, percorso relativo senza "..", tipo ammesso. */
export function sanitizeManifest(raw: unknown): ArtManifest {
  const out: ArtManifest = {};
  const art = (raw && typeof raw === "object" && "art" in raw ? (raw as { art: unknown }).art : raw) as Record<string, unknown> | null;
  if (!art || typeof art !== "object") return out;
  for (const o of OUTFITS) {
    const byAction = art[o] as Record<string, unknown> | undefined;
    if (!byAction || typeof byAction !== "object") continue;
    for (const a of ACTIONS) {
      const c = byAction[a] as Partial<ArtClip> | undefined;
      if (!c || typeof c.src !== "string" || !/^[\w./-]+$/.test(c.src) || c.src.includes("..") || c.src.startsWith("/")) continue;
      if (c.kind !== "image" && c.kind !== "animated" && c.kind !== "video") continue;
      (out[o] ??= {})[a] = { src: c.src, kind: c.kind, ms: typeof c.ms === "number" ? c.ms : undefined, loop: c.loop !== false };
    }
  }
  return out;
}

let loading: Promise<ArtManifest> | null = null;
/** Legge il manifest una volta (nel file unico non c'è: restano le figure ferme). */
export function loadArt(): Promise<ArtManifest> {
  if (loading) return loading;
  loading = (async () => {
    if (typeof location === "undefined" || location.protocol === "file:") return ART;
    try {
      const res = await fetch("./fulvio/manifest.json", { cache: "no-cache" });
      if (res.ok) ART = sanitizeManifest(await res.json());
    } catch { /* offline o file assente: figure ferme */ }
    return ART;
  })();
  return loading;
}

/** Cosa mostrare per un abito e un'azione: la clip se esiste, altrimenti la figura ferma con il movimento CSS. */
export function clipFor(o: Outfit, a: Action): { src: string; kind: ArtClip["kind"]; css: boolean; ms?: number; loop: boolean } {
  const c = ART[o]?.[a];
  if (c) return { src: c.src, kind: c.kind, css: c.kind === "image", ms: c.ms, loop: c.loop !== false };
  return { src: STILL[o], kind: "image", css: true, ms: ONCE_MS[a], loop: !(a in ONCE_MS) };
}

// "Cosa vedere": preferenze delle sezioni nascoste, pulizia dei dati salvati, colonne della lista partite,
// e coerenza tra l'elenco delle sezioni e le pagine (ogni cid usato esiste, ogni sezione dell'elenco è usata).
import { afterEach, describe, expect, it, vi } from "vitest";

/** Il testo di tutti i componenti (.tsx) dell'app, letto da Vite. */
const SOURCES = import.meta.glob<string>("../src/**/*.tsx", { query: "?raw", import: "default", eager: true });

/** Memoria del browser finta: niente chiavi "sb-…-auth-token", quindi nessun invio all'account. */
class MemStorage {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  get length() { return this.m.size; }
}

/** Carica il modulo da zero, con la memoria del browser già riempita (stringa grezza o oggetto). */
async function fresh(seed?: unknown) {
  vi.resetModules();
  const ls = new MemStorage();
  if (seed !== undefined) ls.setItem("ta.layout", typeof seed === "string" ? seed : JSON.stringify(seed));
  vi.stubGlobal("localStorage", ls);
  const mod = await import("../src/data/layout");
  return { mod, ls, saved: () => JSON.parse(ls.getItem("ta.layout") ?? "null") as { hidden: string[]; t: number } | null };
}
afterEach(() => { vi.unstubAllGlobals(); });

describe("pulizia dei dati salvati", () => {
  it("scarta tutto ciò che non è un oggetto", async () => {
    const { mod } = await fresh();
    for (const raw of [null, undefined, "x", 5, true, []]) expect(mod.cleanLayout(raw)).toEqual({ hidden: [], t: 0 });
  });
  it("tiene solo identificativi conosciuti, senza doppioni, nell'ordine originale", async () => {
    const { mod } = await fresh();
    const out = mod.cleanLayout({ hidden: [1, "partita.h2h", "partita.poisson", "partita.h2h", "non.esiste", null, { a: 1 }, "squadra.tempi"], t: 42 });
    expect(out).toEqual({ hidden: ["partita.h2h", "partita.poisson", "squadra.tempi"], t: 42 });
  });
  it("hidden non elenco e momento non valido diventano vuoto e 0", async () => {
    const { mod } = await fresh();
    expect(mod.cleanLayout({ hidden: "partita.h2h", t: 5 })).toEqual({ hidden: [], t: 5 });
    for (const t of [-1, Number.NaN, Number.POSITIVE_INFINITY, "10", null]) expect(mod.cleanLayout({ hidden: [], t }).t).toBe(0);
  });
  it("all'avvio legge il browser e ignora dati rovinati", async () => {
    let r = await fresh("{non è json");
    expect(r.mod.getLayout()).toEqual({ hidden: [], t: 0 });
    r = await fresh({ hidden: ["partita.h2h", "zzz", "partita.h2h"], t: 7 });
    expect(r.mod.getLayout()).toEqual({ hidden: ["partita.h2h"], t: 7 });
    expect(r.mod.isHidden("partita.h2h")).toBe(true);
    expect(r.mod.isHidden("partita.poisson")).toBe(false);
  });
});

describe("nascondere e mostrare", () => {
  it("nasconde, salva nel browser e ricorda l'ultima per «Annulla»", async () => {
    const { mod, saved } = await fresh();
    const before = Date.now();
    mod.setHidden("partita.poisson", true);
    expect(mod.isHidden("partita.poisson")).toBe(true);
    expect(saved()?.hidden).toEqual(["partita.poisson"]);
    expect(saved()!.t).toBeGreaterThanOrEqual(before);
    expect(mod.lastHidden()?.cid).toBe("partita.poisson");
    mod.setHidden("partita.poisson", false);
    expect(mod.isHidden("partita.poisson")).toBe(false);
    expect(saved()?.hidden).toEqual([]);
    expect(mod.lastHidden()).toBeNull();
  });
  it("ignora identificativi sconosciuti e cambi che non cambiano niente", async () => {
    const { mod, ls } = await fresh();
    const calls = vi.fn();
    const off = mod.onLayout(calls);
    mod.setHidden("non.esiste", true);
    mod.setHidden("partita.h2h", false);
    expect(calls).not.toHaveBeenCalled();
    expect(ls.getItem("ta.layout")).toBeNull();
    mod.setHidden("partita.h2h", true);
    mod.setHidden("partita.h2h", true);
    expect(calls).toHaveBeenCalledTimes(1);
    expect(mod.getLayout().hidden).toEqual(["partita.h2h"]);
    off();
    mod.setHidden("partita.h2h", false);
    expect(calls).toHaveBeenCalledTimes(1);
  });
  it("«Mostra tutto» per pagina tocca solo quella pagina; in generale svuota tutto", async () => {
    const { mod, saved } = await fresh();
    for (const c of ["partita.poisson", "squadra.tempi", "partita.h2h", "home.col.gg", "lega.minuti"]) mod.setHidden(c, true);
    mod.showAll("partita");
    expect(mod.getLayout().hidden).toEqual(["squadra.tempi", "home.col.gg", "lega.minuti"]);
    expect(mod.lastHidden()).toBeNull();
    const calls = vi.fn();
    mod.onLayout(calls);
    mod.showAll("partita");
    expect(calls).not.toHaveBeenCalled();
    mod.showAll();
    expect(saved()?.hidden).toEqual([]);
    expect(calls).toHaveBeenCalledTimes(1);
  });
  it("le sezioni nascoste di una pagina e di una scheda", async () => {
    const { mod } = await fresh();
    mod.setHidden("partita.h2h", true);
    mod.setHidden("partita.poisson", true);
    mod.setHidden("lega.tempi", true);
    expect(mod.hiddenIn("partita").map((s) => s.cid).sort()).toEqual(["partita.h2h", "partita.poisson"]);
    expect(mod.hiddenIn("partita", "forma").map((s) => s.cid)).toEqual(["partita.h2h"]);
    expect(mod.hiddenIn("partita", "tempi")).toEqual([]);
    expect(mod.hiddenIn("lega", "tempi").map((s) => s.cid)).toEqual(["lega.tempi"]);
    expect(mod.hiddenIn("squadra")).toEqual([]);
  });
  it("una scelta fatta resta al riavvio", async () => {
    const first = await fresh();
    first.mod.setHidden("squadra.esatti", true);
    const raw = first.ls.getItem("ta.layout")!;
    const again = await fresh(raw);
    expect(again.mod.isHidden("squadra.esatti")).toBe(true);
  });
});

describe("colonne della lista partite", () => {
  it("con tutte visibili resta la griglia normale", async () => {
    const { mod } = await fresh();
    expect(mod.listColumns([])).toEqual({ x12: true, ht: true, o25: true, gg: true, desk: null, phone: null });
  });
  it("le colonne della griglia seguono quelle rimaste (computer 6 = 1·X·2 + 1T + O2,5 + GG; telefono 1T, O2,5 e GG)", async () => {
    const { mod } = await fresh();
    const c = (h: string[]) => { const r = mod.listColumns(h); return [r.desk, r.phone]; };
    const w = (n: number, px: string) => Array(n).fill(px).join(" ");
    expect(c(["home.col.1x2"])).toEqual([w(3, "54px"), w(3, "42px")]);
    for (const k of ["home.col.ht", "home.col.o25", "home.col.gg"]) expect(c([k])).toEqual([w(5, "54px"), w(2, "42px")]);
    expect(c(["home.col.o25", "home.col.gg"])).toEqual([w(4, "54px"), "42px"]);
    expect(c(["home.col.1x2", "home.col.ht", "home.col.gg"])).toEqual(["54px", "42px"]);
    expect(c(["home.col.1x2", "home.col.ht", "home.col.o25", "home.col.gg"])).toEqual(["0px", "0px"]);
    expect(mod.listColumns(["home.col.1x2", "partita.h2h"]).x12).toBe(false);
  });
});

describe("elenco delle sezioni", () => {
  it("identificativi unici, pagina e scheda valide, nomi presenti", async () => {
    const { mod } = await fresh();
    const cids = mod.SECTIONS.map((s) => s.cid);
    expect(new Set(cids).size).toBe(cids.length);
    for (const s of mod.SECTIONS) {
      const pg = mod.LAYOUT_PAGES.find((p) => p.key === s.page);
      expect(pg, s.cid).toBeTruthy();
      if (pg!.tabs) expect(pg!.tabs.map(([t]) => t), s.cid).toContain(s.tab);
      else expect(s.tab, s.cid).toBeUndefined();
      expect(s.label.trim().length, s.cid).toBeGreaterThan(2);
      expect(s.cid.startsWith(`${s.page}.`), s.cid).toBe(true);
    }
  });
  it("ogni cid scritto nelle pagine esiste, e ogni sezione dell'elenco è usata da una pagina", async () => {
    const { mod } = await fresh();
    const used = new Set<string>();
    expect(Object.keys(SOURCES).length).toBeGreaterThan(20);
    for (const text of Object.values(SOURCES)) for (const m of text.matchAll(/\bcid="([^"]+)"/g)) used.add(m[1]);
    expect(used.size).toBeGreaterThan(20);
    for (const c of used) expect(mod.sectionDef(c), `cid sconosciuto: ${c}`).not.toBeNull();
    for (const s of mod.SECTIONS) if (!s.cid.startsWith("home.col.")) expect(used.has(s.cid), `sezione mai usata: ${s.cid}`).toBe(true);
  });
});

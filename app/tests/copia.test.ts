// Copia completa e ripristino: il file contiene tutto, il ripristino non cancella e non sovrascrive senza chiederlo.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserRow } from "../src/data/personal";

const db = new Map<string, UserRow>();
let dropWrites = false;
let nights: { day: string; items: number; data: unknown }[] | null = null; // null = tabella che non c'è
const k = (r: UserRow) => `${r.kind}|${r.key}`;
vi.mock("../src/data/personal", async (orig) => ({
  ...(await orig<typeof import("../src/data/personal")>()),
  loadPersonal: async () => [...db.values()].map((r) => structuredClone(r)),
  uploadPersonal: async (rows: UserRow[], on?: (n: number) => void, keep = false) => {
    if (!dropWrites) for (const r of rows) if (!keep || !db.has(k(r))) db.set(k(r), structuredClone(r));
    on?.(rows.length);
  },
  supa: async () => ({ from: () => ({ select: (cols: string) => cols === "data"
    ? { eq: (_c: string, d: string) => ({ single: async () => { const r = nights?.find((x) => x.day === d); return r ? { data: { data: structuredClone(r.data) }, error: null } : { data: null, error: { message: "no rows" } }; } }) }
    : { order: async () => (nights ? { data: nights.map(({ day, items }) => ({ day, items })), error: null } : { data: null, error: { code: "PGRST205", message: "no table" } }) } }) }),
}));
const { autoCopies, buildCopy, comparePlan, makeCopy, mergeLocal, parseCopy, readAutoCopy, restoreCopy } = await import("../src/data/backup");

const mem = new Map<string, string>();
const mine = (id: string, name = "Mia") => ({ id, name, when: "pre", minute: 46, score: "any", favSide: "any", favMin: null, favMax: null, league: "all", side: "back", market: "over", line: 2.5 });
const put = (...rows: UserRow[]) => rows.forEach((r) => db.set(k(r), r));
const trade = (id: number, s = 10): UserRow => ({ kind: "trade", key: String(id), value: { id, s, q: 2.5, m: "A – B" } });

beforeEach(() => {
  db.clear(); mem.clear(); dropWrites = false; nights = null;
  vi.stubGlobal("window", { dispatchEvent: () => true }); vi.stubGlobal("StorageEvent", class {});
  vi.stubGlobal("localStorage", new Proxy({
    getItem: (x: string) => mem.get(x) ?? null, setItem: (x: string, v: string) => { mem.set(x, v); }, removeItem: (x: string) => { mem.delete(x); },
  }, { ownKeys: () => [...mem.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }));
});

describe("copia completa", () => {
  it("contiene tutto l'account e le scelte del browser, mai l'accesso", async () => {
    put(trade(1), trade(2), { kind: "quote", key: "match:9", value: { snaps: [] } }, { kind: "alert", key: "xg", value: { m: {} } }, { kind: "settings", key: "copia", value: { at: "x" } });
    mem.set("ta.strat.mine", JSON.stringify([mine("a")])); mem.set("ta.quotes.9", JSON.stringify({ snaps: [] }));
    mem.set("sb-abc-auth-token", JSON.stringify({ access_token: "segreto" })); mem.set("ta.creator", "1");
    const { text, count } = await makeCopy(), c = parseCopy(text);
    expect(count).toBe(3);
    expect(c.rows.map(k)).toEqual(["trade|1", "trade|2", "quote|match:9"]);
    expect(Object.keys(c.local)).toEqual(["ta.quotes.9", "ta.strat.mine"]);
    expect(text).not.toMatch(/segreto|auth-token|creator/);
  });

  it("account vuoto: dal file torna tutto, identico", async () => {
    put(trade(1), trade(2)); mem.set("ta.strat.mine", JSON.stringify([mine("a")]));
    const before = [...db.values()].map((r) => structuredClone(r)), { text } = await makeCopy();
    db.clear(); mem.clear();
    expect(await restoreCopy(parseCopy(text), false)).toEqual({ added: 2, replaced: 0 });
    expect([...db.values()]).toEqual(before);
    expect(JSON.parse(mem.get("ta.strat.mine")!)).toEqual([mine("a")]);
  });

  it("aggiunge solo quelli che mancano; sostituisce i diversi solo se richiesto; non cancella", async () => {
    put(trade(1, 10), trade(2, 10));
    const c = parseCopy((await makeCopy()).text);
    db.delete("trade|2"); put(trade(1, 99), trade(3));
    expect(await restoreCopy(c, false)).toEqual({ added: 1, replaced: 0 });
    expect((db.get("trade|1")!.value as { s: number }).s).toBe(99);
    expect(db.size).toBe(3);
    expect(await restoreCopy(c, true)).toEqual({ added: 0, replaced: 1 });
    expect((db.get("trade|1")!.value as { s: number }).s).toBe(10);
    expect(db.has("trade|3")).toBe(true);
  });

  it("se il server non ha scritto davvero, lo dice", async () => {
    const c = parseCopy(buildCopy([trade(1)], {}));
    dropWrites = true;
    await expect(restoreCopy(c, false)).rejects.toThrow(/Mancano ancora 1 elementi/);
  });

  it("campi in ordine diverso = stesso contenuto", () => {
    const p = comparePlan([{ kind: "a", key: "1", value: { x: 1, y: { b: 2, a: [1, { d: 1, c: 2 }] } } }], [{ kind: "a", key: "1", value: { y: { a: [1, { c: 2, d: 1 }], b: 2 }, x: 1 } }]);
    expect(p).toEqual({ missing: [], changed: [], same: 1 });
  });
});

describe("file non valido: nessuna scrittura", () => {
  const ok = JSON.parse(buildCopy([trade(1), trade(2)], {})) as Record<string, unknown>;
  const no = (o: unknown, re: RegExp) => expect(() => parseCopy(typeof o === "string" ? o : JSON.stringify(o))).toThrow(re);
  it("troncato, righe mancanti, altra versione, altro file", () => {
    no(JSON.stringify(ok).slice(0, -20), /rovinato/);
    no({ ...ok, rows: (ok.rows as unknown[]).slice(1) }, /rovinato/);
    no({ ...ok, version: 2 }, /più recente/);
    no({ ciao: 1 }, /non è una copia/); no("null", /non è una copia/); no("[]", /non è una copia/);
  });
  it("elementi fuori misura", () => {
    no({ ...ok, count: 1, rows: [{ kind: "trade", key: "x".repeat(301), value: 1 }] }, /non valido/);
    no({ ...ok, count: 1, rows: [{ kind: "trade", key: "1", value: "x".repeat(200001) }] }, /troppo grande/);
  });
  it("nel browser entrano solo le voci previste e ben fatte", () => {
    const c = parseCopy(JSON.stringify({ ...ok, local: { "ta.comm": 5, "sb-x-auth-token": { a: 1 }, "ta.creator": 1, "ta.quotes.x": 1, "ta.quotes.7": { snaps: 3 }, "ta.strat.mine": [{ id: "rotta" }], "ta.favLeagues": "I1", constructor: 1 } }));
    expect(c.local).toEqual({ "ta.comm": 5 });
  });
  it("legge ancora il backup della v0.3", () => {
    const c = parseCopy(JSON.stringify({ format: "TradingAnalyticsBackup", v3: { trades: [{ id: 7, q: 2 }], quotes: { "a|b": { x: 1 }, vuota: null } } }));
    expect(c.rows.map(k)).toEqual(["trade|7", "quote|a|b"]);
  });
});

it("scelte del browser: le tue restano, le strategie si uniscono", () => {
  expect(mergeLocal({ "ta.comm": 2, "ta.favLeagues": ["I1"], "ta.strat.mine": [{ id: "a", n: 1 }, { id: "b" }] }, { "ta.comm": 5, "ta.strat.mine": [{ id: "a", n: 2 }] }))
    .toEqual({ "ta.favLeagues": ["I1"], "ta.strat.mine": [{ id: "a", n: 2 }, { id: "b" }] });
});

describe("copie automatiche", () => {
  it("spente: nessuna copia e nessun errore", async () => { expect(await autoCopies()).toEqual([]); });

  it("un trade cancellato torna dalla copia della notte; il resto non si tocca", async () => {
    nights = [{ day: "2027-01-05", items: 2, data: [trade(1, 10), trade(2, 10)] }, { day: "2027-01-04", items: 1, data: [trade(1, 5)] }];
    put(trade(2, 77), trade(3));
    expect((await autoCopies()).map((a) => a.day)).toEqual(["2027-01-05", "2027-01-04"]);
    const c = await readAutoCopy("2027-01-05");
    expect(c.at).toBe("2027-01-05");
    expect(await restoreCopy(c, false)).toEqual({ added: 1, replaced: 0 });
    expect([...db.keys()].sort()).toEqual(["trade|1", "trade|2", "trade|3"]);
    expect((db.get("trade|2")!.value as { s: number }).s).toBe(77);
  });

  it("copia non più disponibile: lo dice", async () => { nights = []; await expect(readAutoCopy("2020-01-01")).rejects.toThrow(); });
});

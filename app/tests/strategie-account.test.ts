// Le strategie scritte da chi gioca, salvate nell'account: due dispositivi con lo stesso account finto.
// Regola di fondo: nessuna strategia sparisce se non l'ha tolta chi gioca.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Rule } from "../src/stats/strategies";

type Row = { user_id: string; kind: string; key: string; value: unknown };
const db = new Map<string, Row>();
const net = { user: "u1", offline: false, hold: null as Promise<void> | null };
const k = (r: { user_id: string; kind: string; key: string }) => `${r.user_id}|${r.kind}|${r.key}`;

/** Account finto: la stessa tabella ta_user_data, con le righe di ogni utente separate (come fa il database vero). */
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getSession: async () => ({ data: { session: net.user ? { user: { id: net.user } } : null } }) },
    from: () => {
      const eq: Record<string, unknown> = {}; let op = "select", body: Row[] = [], keys: string[] | null = null;
      const run = async () => {
        await net.hold;
        if (net.offline) return { data: null, error: { message: "Failed to fetch" } };
        const hit = [...db.values()].filter((r) => r.user_id === net.user && Object.entries(eq).every(([c, v]) => r[c as keyof Row] === v) && (!keys || keys.includes(r.key)));
        if (op === "upsert") body.forEach((r) => db.set(k(r), structuredClone(r)));
        if (op === "delete") hit.forEach((r) => db.delete(k(r)));
        return { data: op === "select" ? structuredClone(hit).sort((a, b) => (a.key < b.key ? -1 : 1)) : null, error: null };
      };
      const q = {
        select: () => q, order: () => q, range: () => q, eq: (c: string, v: unknown) => { eq[c] = v; return q; },
        in: (_c: string, v: string[]) => { keys = v; return q; }, delete: () => { op = "delete"; return q; },
        upsert: (r: Row | Row[]) => { op = "upsert"; body = [r].flat(); return q; },
        then: (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => run().then(ok, ko),
      };
      return q;
    },
  }),
}));

function device(logged = true): Storage {
  const o: Record<string, string> = logged ? { "sb-x-auth-token": "{}" } : {};
  return Object.defineProperties(o, {
    getItem: { value: (key: string) => (Object.hasOwn(o, key) ? o[key] : null) },
    setItem: { value: (key: string, v: string) => { o[key] = String(v); } },
    removeItem: { value: (key: string) => { delete o[key]; } },
  }) as unknown as Storage;
}
/** Apre l'app su un dispositivo: moduli da zero, memoria di quel dispositivo. */
async function open(ls: Storage) {
  vi.resetModules();
  vi.stubGlobal("localStorage", ls);
  return import("../src/data/myRules");
}
const rule = (id: string, p: Partial<Rule> = {}): Rule => ({ id, name: `Strategia ${id}`, when: "live", minute: 65, score: "level", favSide: "any", favMin: null, favMax: null, league: "all", side: "lay", market: "X", line: 2.5, myP: null, ...p });
const names = (ls: Storage) => (JSON.parse(ls.getItem("ta.strat.mine") ?? "[]") as Rule[]).map((r) => r.name);
const cloud = (u = "u1") => [...db.values()].filter((r) => r.user_id === u && r.kind === "studyRule").map((r) => (r.value as Rule).name);
const seed = (ls: Storage, ...r: Rule[]) => ls.setItem("ta.strat.mine", JSON.stringify(r));

beforeEach(() => { db.clear(); net.user = "u1"; net.offline = false; net.hold = null; });

describe("strategie salvate nell'account", () => {
  it("quelle scritte prima di questa versione salgono da sole, e un telefono nuovo le ritrova", async () => {
    const old = device(), fresh = device();
    seed(old, rule("1"), rule("2"));
    expect(await (await open(old)).syncMyRules()).toBe(true);
    expect(cloud()).toEqual(["Strategia 1", "Strategia 2"]);
    await (await open(fresh)).syncMyRules();
    expect(names(fresh)).toEqual(["Strategia 1", "Strategia 2"]);
  });

  it("due dispositivi con strategie diverse: si uniscono, non si sostituiscono", async () => {
    const a = device(), b = device();
    seed(a, rule("1")); seed(b, rule("2"));
    await (await open(a)).syncMyRules(); await (await open(b)).syncMyRules(); await (await open(a)).syncMyRules();
    expect(names(a)).toEqual(["Strategia 1", "Strategia 2"]);
    expect(names(b).sort()).toEqual(["Strategia 1", "Strategia 2"]);
  });

  it("una modifica arriva all'altro dispositivo; con due modifiche vale la più recente", async () => {
    const a = device(), b = device();
    seed(a, rule("1"));
    await (await open(a)).syncMyRules();
    let m = await open(b); await m.syncMyRules();
    await m.saveMyRule({ ...m.getMyRules()[0]!, name: "Cambiata su B" });
    m = await open(a); await m.syncMyRules();
    expect(names(a)).toEqual(["Cambiata su B"]);
    net.offline = true;
    await m.saveMyRule({ ...m.getMyRules()[0]!, name: "A senza rete" });
    await new Promise((r) => setTimeout(r, 3));
    m = await open(b); await m.saveMyRule({ ...m.getMyRules()[0]!, name: "B più recente" });
    net.offline = false;
    await m.syncMyRules(); await (await open(a)).syncMyRules();
    expect([names(a), names(b), cloud()]).toEqual([["B più recente"], ["B più recente"], ["B più recente"]]);
  });

  it("eliminata qui sparisce dall'account e dall'altro dispositivo, e non torna", async () => {
    const a = device(), b = device();
    seed(a, rule("1"), rule("2"));
    await (await open(a)).syncMyRules(); await (await open(b)).syncMyRules();
    const m = await open(a); await m.deleteMyRule("1");
    expect(cloud()).toEqual(["Strategia 2"]);
    await (await open(b)).syncMyRules(); await (await open(a)).syncMyRules();
    expect([names(a), names(b), cloud()]).toEqual([["Strategia 2"], ["Strategia 2"], ["Strategia 2"]]);
  });

  it("eliminata altrove ma modificata qui nel frattempo: resta la modifica", async () => {
    const a = device(), b = device();
    seed(a, rule("1"));
    await (await open(a)).syncMyRules(); await (await open(b)).syncMyRules();
    net.offline = true; let m = await open(b); await m.saveMyRule({ ...m.getMyRules()[0]!, name: "Modificata su B" }); net.offline = false;
    m = await open(a); await m.deleteMyRule("1");
    await (await open(b)).syncMyRules(); await (await open(a)).syncMyRules();
    expect([names(a), names(b), cloud()]).toEqual([["Modificata su B"], ["Modificata su B"], ["Modificata su B"]]);
  });

  it("eliminata qui senza rete ma cambiata dopo altrove: resta quella cambiata", async () => {
    const a = device(), b = device();
    seed(a, rule("1"));
    await (await open(a)).syncMyRules(); await (await open(b)).syncMyRules();
    net.offline = true; await (await open(a)).deleteMyRule("1"); net.offline = false;
    const m = await open(b); await m.saveMyRule({ ...m.getMyRules()[0]!, name: "Cambiata dopo su B" });
    const last = await open(a);
    expect(await last.syncMyRules()).toBe(true);
    expect([names(a), cloud()]).toEqual([["Cambiata dopo su B"], ["Cambiata dopo su B"]]);
  });

  it("senza rete non si perde niente e lo dice; quando torna, salva ed elimina", async () => {
    const a = device(); seed(a, rule("1"));
    let m = await open(a); await m.syncMyRules();
    net.offline = true;
    expect(await m.saveMyRule(rule("2"))).toBe(false);
    expect(await m.deleteMyRule("1")).toBe(false);
    expect([m.rulesSaved(), names(a), cloud()]).toEqual([false, ["Strategia 2"], ["Strategia 1"]]);
    net.offline = false; m = await open(a);
    expect(await m.syncMyRules()).toBe(true);
    expect([m.rulesSaved(), names(a), cloud()]).toEqual([true, ["Strategia 2"], ["Strategia 2"]]);
  });

  it("memoria del dispositivo persa o rovinata: l'account non si svuota, le strategie tornano", async () => {
    const a = device(); seed(a, rule("1"), rule("2"));
    await (await open(a)).syncMyRules();
    for (const broken of [null, "{rotto"]) {
      if (broken === null) a.removeItem("ta.strat.mine"); else a.setItem("ta.strat.mine", broken);
      await (await open(a)).syncMyRules();
      expect([names(a), cloud()]).toEqual([["Strategia 1", "Strategia 2"], ["Strategia 1", "Strategia 2"]]);
    }
  });

  it("senza accesso restano sul dispositivo e non si prova a salvarle", async () => {
    const a = device(false), m = await open(a);
    expect(await m.saveMyRule(rule("1"))).toBe(false);
    expect([names(a), db.size]).toEqual([["Strategia 1"], 0]);
  });

  it("un altro account sullo stesso dispositivo non riceve le strategie del primo", async () => {
    const a = device(); seed(a, rule("1"));
    await (await open(a)).syncMyRules();
    net.user = "u2"; await (await open(a)).syncMyRules();
    expect([names(a), cloud("u1"), cloud("u2")]).toEqual([[], ["Strategia 1"], []]);
    net.user = "u1"; await (await open(a)).syncMyRules();
    expect(names(a)).toEqual(["Strategia 1"]);
  });

  it("modificata ed eliminata mentre il salvataggio è in corso: vale l'ultima azione", async () => {
    const a = device(), m = await open(a);
    let go = () => {}; net.hold = new Promise((r) => { go = r; });
    const s1 = m.saveMyRule(rule("1")), s2 = m.saveMyRule(rule("2")), s3 = m.saveMyRule({ ...rule("2"), name: "Due bis" }), s4 = m.deleteMyRule("1");
    go(); await Promise.all([s1, s2, s3, s4]);
    expect([names(a), cloud(), m.rulesSaved()]).toEqual([["Due bis"], ["Due bis"], true]);
  });

  it("ripristino da una copia: vale quella scelta, anche se è più vecchia", async () => {
    const a = device(); seed(a, rule("1"));
    let m = await open(a); await m.syncMyRules();
    const copy = structuredClone(db.get("u1|studyRule|1")!);
    await m.saveMyRule({ ...m.getMyRules()[0]!, name: "Nuova" });
    db.set("u1|studyRule|1", copy); // "Sostituisci i diversi"
    m = await open(a); await m.syncMyRules();
    expect([names(a), cloud()]).toEqual([["Strategia 1"], ["Strategia 1"]]);
  });

  it("una riga illeggibile nell'account non blocca le altre e non cancella la copia del dispositivo", async () => {
    const a = device(); seed(a, rule("1"), rule("2"));
    await (await open(a)).syncMyRules();
    db.get("u1|studyRule|1")!.value = { id: "1", market: "novità" };
    await (await open(a)).syncMyRules();
    expect(names(a)).toEqual(["Strategia 1", "Strategia 2"]);
    expect(db.get("u1|studyRule|1")!.value).toEqual({ id: "1", market: "novità" });
    const b = device(); await (await open(b)).syncMyRules();
    expect(names(b)).toEqual(["Strategia 2"]);
  });
});

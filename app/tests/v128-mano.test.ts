import { describe, expect, it } from "vitest";
import { manualCount, manualHalf, manualMinute, manualRow, manualSetMinute, modelMinute, startManual, type LiveRow } from "../src/data/live";

const T0 = Date.UTC(2026, 11, 28, 18, 0);
const min = (n: number) => n * 60000;

describe("1.28 diretta scritta a mano", () => {
  it("senza ESPN il minuto si stima dal fischio d'inizio", () => {
    const ko = T0 / 60000;
    expect(manualMinute(startManual(null, ko, T0 - min(5)), T0 - min(5))).toBe(0);
    expect(manualMinute(startManual(null, ko, T0 + min(20)), T0 + min(20))).toBe(20);
    const ht = startManual(null, ko, T0 + min(55));
    expect(ht.ht).toBe(true); expect(manualMinute(ht, T0 + min(55))).toBe(45);
    const s2 = startManual(null, ko, T0 + min(80));
    expect(s2.p2).toBe(true); expect(manualMinute(s2, T0 + min(80))).toBe(65);
    expect(manualMinute(startManual(null, ko, T0 + min(200)), T0 + min(200))).toBe(90);
  });

  it("il minuto corre da solo e si ferma a 45 e 90", () => {
    const x = startManual(null, T0 / 60000, T0 + min(40));
    expect(manualMinute(x, T0 + min(43))).toBe(43);
    expect(manualMinute(x, T0 + min(60))).toBe(45); // recupero del primo tempo: resta 45
    const y = manualHalf(x, false, T0 + min(62)); // via al secondo tempo
    expect(manualMinute(y, T0 + min(62))).toBe(45);
    expect(manualMinute(y, T0 + min(80))).toBe(63);
    expect(manualMinute(y, T0 + min(200))).toBe(90);
    expect(manualMinute(manualHalf(x, true, T0 + min(46)), T0 + min(70))).toBe(45);
  });

  it("minuto scritto a mano: riparte da lì, oltre il 45 è secondo tempo", () => {
    const x = startManual(null, T0 / 60000, T0);
    const y = manualSetMinute(x, 52, T0 + min(1));
    expect(y.p2).toBe(true); expect(manualMinute(y, T0 + min(4))).toBe(55);
    const z = manualSetMinute(y, 30, T0 + min(5));
    expect(z.p2).toBe(false); expect(manualMinute(z, T0 + min(5))).toBe(30);
    expect(manualMinute(manualSetMinute(x, 140, T0), T0)).toBe(90);
  });

  it("gol ed espulsioni: più e meno, con il minuto dell'evento", () => {
    let x = manualSetMinute(startManual(null, T0 / 60000, T0), 12, T0);
    x = manualCount(x, "g", "h", 1, T0 + min(3));
    x = manualCount(x, "r", "a", 1, T0 + min(5));
    x = manualCount(x, "g", "a", -1, T0); // niente da togliere
    expect([x.h, x.a, x.rh, x.ra]).toEqual([1, 0, 0, 1]);
    expect(x.ev).toEqual([{ k: "g", min: "15'", side: "h", by: "" }, { k: "r", min: "17'", side: "a", by: "" }]);
    x = manualCount(x, "g", "h", -1, T0);
    expect(x.h).toBe(0); expect(x.ev.map((e) => e.k)).toEqual(["r"]);
  });

  it("la riga scritta a mano dà al modello lo stesso minuto", () => {
    const x = manualSetMinute(startManual(null, T0 / 60000, T0), 67, T0);
    const r = manualRow({ ...x, h: 2, a: 1 }, T0 + min(3));
    expect(r.st).toBe("in"); expect(r.period).toBe(2); expect(r.clock).toBe("70'");
    expect(modelMinute(r)).toBe(70); expect([r.h, r.a]).toEqual([2, 1]);
    expect(modelMinute(manualRow(manualHalf(x, true, T0), T0 + min(9)))).toBe(45);
  });

  it("correggere ESPN parte dai suoi dati", () => {
    const espn: LiveRow = { eid: "1", ko: "", st: "in", ht: false, status: "", period: 2, clock: "71'", h: 1, a: 1, rh: 0, ra: 1,
      sh: { sh: 9, sot: 4, co: 5, poss: 58, fo: 7 }, sa: { sh: 6, sot: 2, co: 3, poss: 42, fo: 11 }, ev: [{ k: "g", min: "10'", side: "h", by: "X" }] };
    const x = startManual(espn, null, T0);
    expect(x.p2).toBe(true); expect(manualMinute(x, T0 + min(2))).toBe(73);
    expect([x.h, x.a, x.ra, x.sh.sot, x.sa.poss, x.ev.length]).toEqual([1, 1, 1, 4, 42, 1]);
    x.sh.sot = 5; expect(espn.sh.sot).toBe(4); // copia, non tocca ESPN
    const ht = startManual({ ...espn, ht: true, period: 1, clock: "45'" }, null, T0);
    expect(ht.ht).toBe(true); expect(manualMinute(ht, T0 + min(10))).toBe(45);
  });
});

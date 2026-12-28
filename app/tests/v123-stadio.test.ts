import { describe, expect, it } from "vitest";
import { liveProbabilities, nextGoal, shareLeft, type LiveState } from "../src/stats/live";
import { FULL, notch, towers, twoLines, type StageState, type StageView } from "../src/ui/stadio/towers";

const LH = 1.6, LA = 1.1;
const STATES: LiveState[] = [{ min: 0, h: 0, a: 0 }, { min: 30, h: 0, a: 0 }, { min: 45, h: 1, a: 0 }, { min: 67, h: 1, a: 2 }, { min: 88, h: 3, a: 3 }, { min: 90, h: 0, a: 0 }];
const stage = (view: StageView, st: LiveState): StageState => { const p = liveProbabilities(LH, LA, st); return { view, ...st, p, next: nextGoal(LH, LA, st, p) }; };

describe("prossimo gol", () => {
  it("totale, divisione tra le squadre e andamento tornano", () => {
    for (const st of STATES) {
      const p = liveProbabilities(LH, LA, st), n = nextGoal(LH, LA, st, p), last = n.marks[5];
      expect(last.p).toBeCloseTo(p.more, 12); expect(last.h).toBeCloseTo(p.nextH, 12); expect(last.a).toBeCloseTo(p.nextA, 12);
      expect(n.none + last.p).toBeCloseTo(1, 12);
      n.marks.forEach((m, i) => {
        expect(m.h + m.a).toBeCloseTo(m.p, 12);
        if (m.t <= st.min && m.t < 90) expect(m.p).toBe(0);
        if (i) expect(m.p).toBeGreaterThanOrEqual(n.marks[i - 1].p);
      });
    }
  });
  it("ricalcolo a parte: col punteggio fermo i gol seguono 1 − e^(−ritmo × minuti rimasti)", () => {
    // 1-0 al 45': dopo il primo gol il ritmo sale (× 1,08); la casa rallenta (0,90), l'ospite spinge (1,09)
    const st = { min: 45, h: 1, a: 0 }, r = 1.08 * (LH * 0.9 + LA * 1.09), n = nextGoal(LH, LA, st);
    expect(n.marks[5].p).toBeCloseTo(1 - Math.exp(-r * shareLeft(45)), 2);
    expect(n.marks[3].p).toBeCloseTo(1 - Math.exp(-r * (shareLeft(45) - shareLeft(60))), 2);
  });
  it("il minuto «una volta su due» sta tra i due quarti d'ora giusti", () => {
    for (const st of STATES) {
      const n = nextGoal(LH, LA, st);
      if (n.half === null) { expect(n.marks[5].p).toBeLessThan(0.5); continue; }
      expect(n.half).toBeGreaterThan(st.min);
      for (const m of n.marks) expect(m.p >= 0.5).toBe(m.t >= n.half);
    }
  });
});

describe("torri dello stadio", () => {
  it("nomi lunghi su due righe, quelli corti interi", () => {
    expect(twoLines("Inter")).toEqual(["Inter"]); expect(twoLines("Borussia Mönchengladbach")).toEqual(["Borussia", "Mönchengladbach"]);
    expect(twoLines("Mönchengladbach")).toEqual(["Mönchengladbach"]); expect(twoLines("Paris Saint Germain FC")).toEqual(["Paris Saint", "Germain FC"]);
  });
  it("esito: altezza proporzionale alla probabilità, una tacca ogni 10 punti", () => {
    const s = stage("esito", STATES[1]), t = towers(s);
    expect(t.map((x) => x.v / FULL.esito)).toEqual([s.p.home, s.p.draw, s.p.away]);
    expect(t.reduce((a, x) => a + x.v / notch(s), 0)).toBeCloseTo(10, 8);
    expect(t.map((x) => x.label)).toEqual([s.p.home, s.p.draw, s.p.away].map((v) => `${Math.round(v * 100)}%`));
  });
  it("prossimo gol: le due parti impilate fanno il totale scritto sulla targhetta", () => {
    const s = stage("gol", STATES[2]), t = towers(s);
    s.next.marks.forEach((m, i) => {
      const h = t.find((x) => x.k === `gh${i}`), a = t.find((x) => x.k === `ga${i}`);
      if (!h || !a) { expect(m.p).toBe(0); return; }
      expect(a.on).toBe(h.k); expect((h.v + a.v) / FULL.gol).toBeCloseTo(m.p, 12);
      expect(a.label).toBe(`${Math.round(m.p * 100)}%`);
    });
  });
  it("risultati: si parte dal punteggio attuale e i tre più probabili hanno la targhetta", () => {
    for (const st of STATES) {
      const s = stage("risultati", st), t = towers(s), named = t.filter((x) => x.label);
      expect(t).toHaveLength(25);
      expect(t.reduce((a, x) => a + (x.v / notch(s)) * 5, 0)).toBeGreaterThan(90); // quasi tutto sta nelle 25 torri
      expect(named.length).toBe(3);
      const best = t.reduce((a, b) => (b.v > a.v ? b : a));
      expect(best.label).toContain(s.p.top[0].score.replace("-", "–"));
      const i = Number(best.k[1]), j = Number(best.k[2]);
      expect(best.side).toBe(st.h + i > st.a + j ? "h" : st.h + i === st.a + j ? "x" : "a");
    }
  });
});

// GENERATO da tools/ta-alerts/gen-model.mjs: non modificare a mano (modifica app/src/stats/live.ts o poisson.ts e rigenera).
const fact = [1, 1, 2, 6, 24, 120, 720, 5040, 40320, 362880, 3628800];
const pois = (k: number, l: number) => (Math.exp(-l) * l ** k) / fact[k];
const RHO = -0.1;
/** Probabilità dei risultati esatti (Poisson con correzione di Dixon-Coles), normalizzate a 1. */
export function matrix(lh: number, la: number, max = 10) {
  const m: number[][] = [];
  let tot = 0;
  for (let i = 0; i <= max; i++) {
    m.push([]);
    for (let j = 0; j <= max; j++) {
      let p = pois(i, lh) * pois(j, la);
      if (i === 0 && j === 0) p *= 1 - lh * la * RHO; else if (i === 0 && j === 1) p *= 1 + lh * RHO;
      else if (i === 1 && j === 0) p *= 1 + la * RHO; else if (i === 1 && j === 1) p *= 1 - RHO;
      m[i].push(Math.max(0, p)); tot += Math.max(0, p);
    }
  }
  return m.map((row) => row.map((p) => p / tot));
}

// Minuto per minuto: come cambiano le probabilità dato il minuto e il punteggio.
// Parte dai gol attesi della partita (stesso modello della vigilia) e li distribuisce nei 90 minuti.

/**
 * Quanto pesa ogni tratto di 5 minuti, misurato su 2.307 partite con minuti e intervallo (47 campionati, 2026/27):
 * poco nei primi 5 minuti, poi quasi costante, più alto nel 2° tempo. I recuperi stanno al 45' e al 90'.
 */
const START = 0.63, H1 = 0.82, H2 = 1.02, REC1 = 2.4, REC2 = 6.1;
/** Quota dei gol nel 2° tempo: 55,4% su 11.666 partite di 8 campionati (2022/23–2025/26). */
export const SECOND_HALF = 0.555;
/**
 * Chi è avanti segna un po' meno, chi insegue un po' di più; dopo il primo gol la partita si apre e il ritmo sale dell'8%.
 * 1.36: regolati con i minuti di 11.000 partite 2022/23–2023/24 e provati su 11.000 del 2024/25–2025/26 mai usate:
 * "almeno un altro gol" era basso di 2–3 punti a ogni minuto (al 60' stima 64,0%, reale 67,0%), ora 66,8%.
 * Prima (1.22) LEADER era 0,87 e il ritmo non cambiava dopo il primo gol.
 */
const LEADER = 0.90, CHASER = 1.09, OPEN = 1.08;
/** Moltiplicatore del ritmo con quel punteggio: per chi segna (side) quando la differenza è d (casa − ospite). */
const pace = (h: number, a: number, side: "h" | "a") => {
  const d = side === "h" ? h - a : a - h;
  return (h + a > 0 ? OPEN : 1) * (d > 0 ? LEADER : d < 0 ? CHASER : 1);
};

const raw = Array.from({ length: 90 }, (_, i) => {
  const t = i + 1;
  if (t <= 45) return (t <= 5 ? START : H1) + (t === 45 ? REC1 : 0);
  return H2 + (t === 90 ? REC2 : 0);
});
const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);
const S1 = sum(raw.slice(0, 45)), S2 = sum(raw.slice(45));
/** Parte dei gol della partita attesa in ogni minuto (somma 1); il recupero è nel 45° e nel 90°. */
export const MINUTE_SHARE = raw.map((w, i) => (i < 45 ? (w / S1) * (1 - SECOND_HALF) : (w / S2) * SECOND_HALF));

/** Parte dei gol ancora da giocare dopo il minuto t (0 = fischio d'inizio, 45 = intervallo, 90 = resta il recupero). */
export const shareLeft = (t: number) => {
  const m = Math.max(0, Math.min(90, Math.round(t)));
  return m === 90 ? REC2 / S2 * SECOND_HALF : sum(MINUTE_SHARE.slice(m));
};

const N = 9;                       // al massimo 8 gol in più per squadra
/** Passi di gioco dopo il minuto t: i minuti con il recupero sono divisi, così possono contenere più di un gol. */
function steps(t: number, end = 90): number[] {
  const out: number[] = [];
  const add = (w: number, k: number) => { for (let i = 0; i < k; i++) out.push(w / k); };
  for (let m = t + 1; m <= end; m++) add(MINUTE_SHARE[m - 1], m === 45 ? 4 : m === 90 ? 7 : 1);
  if (t >= 90) add(shareLeft(90), 7);
  return out;
}

interface Run { grid: number[][]; nextH: number; nextA: number }

/** Distribuzione dei gol ancora da segnare (casa, ospite) e chi segna il prossimo. */
function simulate(lh: number, la: number, t: number, sh: number, sa: number, end = 90): Run {
  let p: number[][] = Array.from({ length: N }, () => new Array<number>(N).fill(0));
  p[0][0] = 1;
  let nextH = 0, nextA = 0;
  for (const w of steps(t, end)) {
    const q: number[][] = Array.from({ length: N }, () => new Array<number>(N).fill(0));
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const v = p[i][j];
      if (!v) continue;
      const rh = lh * w * pace(sh + i, sa + j, "h"), ra = la * w * pace(sh + i, sa + j, "a");
      const any = rh + ra > 0 ? 1 - Math.exp(-(rh + ra)) : 0;
      const gh = i < N - 1 && any ? (v * any * rh) / (rh + ra) : 0, ga = j < N - 1 && any ? (v * any * ra) / (rh + ra) : 0;
      q[i][j] += v - gh - ga;
      if (gh) q[i + 1][j] += gh;
      if (ga) q[i][j + 1] += ga;
      if (!i && !j) { nextH += gh; nextA += ga; }
    }
    p = q;
  }
  return { grid: p, nextH, nextA };
}

export interface LiveState { min: number; h: number; a: number }
export interface LiveProb {
  home: number; draw: number; away: number;
  /** Over 0,5 … 5,5 sul totale della partita */
  over: number[];
  btts: number;
  /** almeno un altro gol, prossimo gol della casa / dell'ospite */
  more: number; nextH: number; nextA: number;
  /** gol attesi da qui alla fine */
  left: number;
  /** i cinque finali più probabili */
  top: { score: string; p: number }[];
  /** probabilità di altri i gol della casa e j dell'ospite */
  grid: number[][];
}

/**
 * Probabilità finali dal minuto e dal punteggio. Al fischio d'inizio coincidono con quelle della vigilia:
 * lo scarto tra i due calcoli viene assorbito in proporzione al tempo che resta.
 */
export function liveProbabilities(lh: number, la: number, st: LiveState): LiveProb {
  const run = simulate(lh, la, st.min, st.h, st.a);
  const left = shareLeft(st.min);
  const grid = run.grid.map((r) => [...r]);
  if (st.h === 0 && st.a === 0) {
    const pre = matrix(lh, la, N - 1), at0 = simulate(lh, la, 0, 0, 0).grid;
    let tot = 0;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      if (at0[i][j] > 0) grid[i][j] *= (pre[i][j] / at0[i][j]) ** left;
      tot += grid[i][j];
    }
    for (const r of grid) for (let j = 0; j < N; j++) r[j] /= tot;
  }
  const o: LiveProb = { home: 0, draw: 0, away: 0, over: [0, 0, 0, 0, 0, 0], btts: 0, more: 1 - grid[0][0], nextH: 0, nextA: 0, left: 0, top: [], grid };
  const scores: { score: string; p: number }[] = [];
  grid.forEach((row, i) => row.forEach((p, j) => {
    const h = st.h + i, a = st.a + j;
    if (h > a) o.home += p; else if (h === a) o.draw += p; else o.away += p;
    for (let k = 0; k < 6; k++) if (h + a > k) o.over[k] += p;
    if (h > 0 && a > 0) o.btts += p;
    o.left += p * (i + j);
    scores.push({ score: `${h}-${a}`, p });
  }));
  // il prossimo gol si divide come nel calcolo passo per passo, ma il totale torna con "almeno un altro gol"
  const nx = run.nextH + run.nextA;
  o.nextH = nx > 0 ? (o.more * run.nextH) / nx : 0; o.nextA = nx > 0 ? (o.more * run.nextA) / nx : 0;
  o.top = scores.sort((x, y) => y.p - x.p).slice(0, 5);
  return o;
}

export interface HalfProb {
  /** gol del 1° tempo oltre 0,5 · 1,5 · 2,5 e chi è avanti all'intervallo; null dal 45' in poi */
  ht: { over: number[]; home: number; draw: number; away: number } | null;
  /** almeno un gol nel 2° tempo, recupero compreso; null se non si sa quanti ne sono già arrivati nel 2° tempo */
  h2: number | null;
}
/** I due tempi dal minuto e dal punteggio (1.41), con lo stesso ritmo del conto a fine partita. `second`: gol già segnati nel 2° tempo. */
export function halfProbabilities(lh: number, la: number, st: LiveState, second: number | null = 0): HalfProb {
  const end = (h: number, a: number) => 1 - Math.exp(-(lh * pace(h, a, "h") + la * pace(h, a, "a")) * shareLeft(Math.max(45, st.min)));
  if (st.min >= 45) return { ht: null, h2: second === null ? null : second > 0 ? 1 : end(st.h, st.a) };
  const ht = { over: [0, 0, 0], home: 0, draw: 0, away: 0 };
  let h2 = 0;
  simulate(lh, la, st.min, st.h, st.a, 45).grid.forEach((row, i) => row.forEach((p, j) => {
    const h = st.h + i, a = st.a + j;
    if (h > a) ht.home += p; else if (h === a) ht.draw += p; else ht.away += p;
    for (let k = 0; k < 3; k++) if (h + a > k) ht.over[k] += p;
    h2 += p * end(h, a);
  }));
  return { ht, h2 };
}

/** Le probabilità minuto per minuto se il punteggio restasse quello (punti ogni 5 minuti). */
export function liveCurve(lh: number, la: number, h: number, a: number): { min: number; p: LiveProb }[] {
  return Array.from({ length: 19 }, (_, i) => i * 5).map((min) => ({ min, p: liveProbabilities(lh, la, { min, h, a }) }));
}

/**
 * Probabilità che il prossimo gol sia arrivato entro il minuto t (il 90' comprende il recupero).
 * Finché non si segna il punteggio non cambia, quindi il ritmo dei gol è costante a parte la curva dei minuti;
 * il totale torna con "almeno un altro gol".
 */
export function goalBy(lh: number, la: number, st: LiveState, p = liveProbabilities(lh, la, st)): (t: number) => number {
  const r = lh * pace(st.h, st.a, "h") + la * pace(st.h, st.a, "a");
  const raw = (t: number) => 1 - Math.exp(-r * sum(MINUTE_SHARE.slice(st.min, t)));
  const end = raw(90);
  return (t: number) => (t >= 90 ? p.more : t <= st.min || !end ? 0 : (p.more * raw(t)) / end);
}

export interface NextGoal {
  /** Entro ogni quarto d'ora: probabilità che il prossimo gol sia già arrivato, e di chi è. L'ultimo (90') comprende il recupero. */
  marks: { t: number; p: number; h: number; a: number }[];
  /** Minuto entro cui arriva una volta su due; null se è più probabile che non arrivi. */
  half: number | null;
  none: number;
}
/**
 * Entro quando arriva il prossimo gol. Finché non si segna il punteggio non cambia, quindi il ritmo dei gol è costante
 * a parte la curva dei minuti: la formula è esatta. Il totale torna sempre con "almeno un altro gol".
 */
export function nextGoal(lh: number, la: number, st: LiveState, p = liveProbabilities(lh, la, st)): NextGoal {
  const by = goalBy(lh, la, st, p);
  const share = p.more > 0 ? p.nextH / p.more : 0;
  let half: number | null = null;
  for (let t = st.min + 1; t <= 90 && half === null; t++) if (by(t) >= 0.5) half = t;
  return {
    marks: [15, 30, 45, 60, 75, 90].map((t) => { const v = by(t); return { t, p: v, h: v * share, a: v * (1 - share) }; }),
    half, none: 1 - p.more,
  };
}

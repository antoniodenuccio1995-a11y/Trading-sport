// Commissione dell'exchange sulle vincite, in %: una sola per tutta l'app, scritta da chi gioca (1.38).
export const COMM_KEY = "comm";
export const DEFAULT_COMM = 5;
const read = (k: string): unknown => { try { return JSON.parse(localStorage.getItem(`ta.${k}`) ?? "null"); } catch { return null; } };
const valid = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 20;
export const clampComm = (n: number | null) => (n === null ? DEFAULT_COMM : Math.max(0, Math.min(20, n)));

/** Quella scelta; altrimenti quella che era scritta in Strategie o in Mercati prima della 1.38; altrimenti 5. */
export function getComm(): number {
  const mkt = read("mkt.comm") as { betfair?: number; betflag?: number } | null, ex = read("mkt.ex");
  return [read(COMM_KEY), (read("strat.f") as { commission?: number } | null)?.commission, ex === "betflag" ? mkt?.betflag : mkt?.betfair].find(valid) ?? DEFAULT_COMM;
}
export const commText = (c: number) => `${String(c).replace(".", ",")}%`;

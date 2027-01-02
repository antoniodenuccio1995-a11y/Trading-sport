// Trade → Prova: un metodo con regole scritte prima, seguito su un numero di trade deciso prima. Solo trade veri.
import "../trial.css";
import { useState } from "preact/hooks";
import { getComm } from "../../data/commission";
import { MARKET_GROUPS, currentBalance, marketLabel, risk, type Trade, type TradeSettings } from "../../data/trades";
import { MIN_MARGIN, TARGETS, activeTrial, canJoin, fitsRule, planCheck, ruleBreaks, trialStake, trialStats, type Trial, type TrialStats } from "../../data/trial";
import { useChartWidth } from "../components/charts";
import { Card, DecimalInput, Seg } from "../components/common";
import { useLayer } from "../history";
import { href } from "../router";

const n2 = (v: number) => Math.abs(v).toFixed(2).replace(".", ",");
const eur = (v: number) => `${v >= 0 ? "+" : "−"}${n2(v)} €`;
const pc1 = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1).replace(".", ",")}%`;
const pc0 = (v: number) => `${Math.round(v * 100)}%`;
const pts = (v: number) => (v * 100 < 10 ? (v * 100).toFixed(1).replace(".", ",") : String(Math.round(v * 100)));
const dmy = (d: string) => d.split("-").reverse().join("/");
const month = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("it-IT", { month: "long", year: "numeric", timeZone: "UTC" });

const STATE: Record<TrialStats["state"], string> = { run: "In corso", target: "Finita", loss: "Fermata", end: "Chiusa" };
const VERDICT = { up: "In utile, oltre il margine d'errore", down: "In perdita, oltre il margine d'errore", luck: "Dentro il margine d'errore: può essere fortuna" };

const range = (r: [number | null, number | null] | undefined, f: (x: number) => string) =>
  !r || (r[0] === null && r[1] === null) ? "" : r[0] === null ? `fino a ${f(r[1]!)}` : r[1] === null ? `da ${f(r[0])}` : `${f(r[0])}–${f(r[1])}`;
/** Le regole in una riga: «Back Over 2,5 · in diretta, minuto 55–75 · quota 1,80–2,60 · rischio 5,00 €». */
export function ruleLine(t: Trial): string {
  const r = t.rule, mins = range(r.mins, String), odds = range(r.odds, n2);
  return [`${r.side === "lay" ? "Lay" : "Back"} ${r.mkey ? marketLabel(r.mkey) : "su ogni mercato"}`, r.when === "live" ? `in diretta${mins ? `, minuto ${mins}` : ""}` : "prima del via", odds && `quota ${odds}`, `rischio ${n2(t.risk)} €`].filter(Boolean).join(" · ");
}

export function TrialRoom({ list, trials, set, today, onChange, onTrade }: {
  list: Trade[]; trials: Trial[]; set: TradeSettings; today: string; onChange: (f: (now: Trial[]) => Trial[]) => Promise<void>; onTrade: (t: Trial) => void;
}) {
  const [form, setForm] = useState<Trial | null>(null), [err, setErr] = useState("");
  const now = activeTrial(trials, list), last = now ?? trials[trials.length - 1] ?? null;
  const old = trials.filter((x) => x !== last).reverse(), balance = currentBalance(list, set);
  const act = (f: (x: Trial[]) => Trial[]) => onChange(f).then(() => setErr(""), (e) => setErr((e as Error).message));
  const blank = () => {
    const r = Math.max(0.5, Math.round(balance * set.pct) / 100);
    // dopo una prova finita si riparte dalle stesse regole, da cambiare
    setForm({ ...(last ?? { name: "", rule: { side: "back", when: "live" }, target: 300, maxLoss: lossFor(r, balance), risk: r }), id: Date.now(), from: today, end: undefined, ...(last ? { name: "" } : {}) } as Trial);
  };
  if (form) return <TrialForm value={form} balance={balance} onCancel={() => setForm(null)} onSave={async (t) => { await onChange((x) => [...x.filter((y) => y.id !== t.id), t]); setForm(null); }} />;
  return (
    <>
      {err && <div class="banner err" role="alert">Non salvato: {err}</div>}
      {last ? <Room t={last} list={list} today={today} onTrade={onTrade} onEdit={() => setForm(last)}
          onDelete={() => { if (confirm(`Eliminare la prova «${last.name}»?`)) void act((x) => x.filter((y) => y.id !== last.id)); }}
          onEnd={() => { if (confirm(`Chiudere la prova «${last.name}» prima della fine? Resta nello storico, senza giudizio, e non si riapre.`)) void act((x) => x.map((y) => (y.id === last.id ? { ...y, end: today } : y))); }} />
        : <Card title="Prova del metodo" tour="trial">
            <p style="margin-top:0">Un metodo solo, regole scritte prima, sempre lo stesso rischio. Alla fine i numeri dicono se guadagna o se può essere stata fortuna.</p>
            <button type="button" class="btn primary" onClick={blank}>Prepara la prova</button>
          </Card>}
      {last && !now && <p><button type="button" class="btn primary" onClick={blank}>Prepara una prova nuova</button></p>}
      {old.length > 0 && <Card title="Prove precedenti">
        {old.map((x) => { const s = trialStats(x, list); return (
          <div class="tr-old" key={x.id}><b>{x.name}</b><span class="muted">dal {dmy(x.from)} · {s.n} trade su {x.target}</span>
            <span><b class={s.pl >= 0 ? "pos" : "neg"}>{eur(s.pl)}</b> · {s.verdict ? VERDICT[s.verdict] : STATE[s.state]}</span></div>); })}
      </Card>}
    </>
  );
}

function Room({ t, list, today, onTrade, onEdit, onEnd, onDelete }: { t: Trial; list: Trade[]; today: string; onTrade: (t: Trial) => void; onEdit: () => void; onEnd: () => void; onDelete: () => void }) {
  const s = trialStats(t, list, today), all = s.n + s.open, run = s.state === "run", live = t.rule.when === "live";
  const off = s.off ? list.filter((x) => x.tr === t.id && !x.sim && x.res !== "void").map((x) => ({ x, why: ruleBreaks(t, x) })).filter((x) => x.why.length).sort((a, b) => b.x.d.localeCompare(a.x.d) || b.x.id - a.x.id) : [];
  const farOff = s.est && s.est.n >= MIN_MARGIN ? Math.abs(s.est.real - s.est.exp) > s.est.margin : null;
  return (
    <>
      <Card title={t.name} tour="trial" right={<span class={`goal-state ${s.state === "loss" || s.verdict === "down" ? "bad" : s.verdict === "up" ? "done" : ""}`}>{STATE[s.state]}</span>}>
        <p class="tr-rule">{ruleLine(t)}</p>
        <div class="tr-count"><b>{s.n}</b> trade su {t.target}{s.open > 0 && <span class="muted"> · {s.open} {s.open === 1 ? "aperto" : "aperti"}</span>}</div>
        <div class="goal-bar" role="progressbar" aria-valuemin={0} aria-valuemax={t.target} aria-valuenow={s.n} aria-label="Trade della prova"><i style={`transform:scaleX(${Math.min(1, s.n / t.target)})`} /></div>
        {run ? <p class="note">Il giudizio arriva a {t.target} trade: prima un buon risultato può essere fortuna.{s.eta ? ` A questo ritmo: ${month(s.eta)}.` : ""}</p>
          : s.state === "loss" ? <div class="brake limit" role="status"><b>Prova fermata</b><p>Persi {n2(s.low)} € sui {n2(t.maxLoss)} € decisi all'inizio. Questo metodo, con queste regole, si ferma qui.</p></div>
          : s.verdict ? <div class={`brake tr-end ${s.verdict}`} role="status"><b>{VERDICT[s.verdict]}</b><p>Su {s.n} trade il rendimento è {pc1(s.roi)}, con un margine d'errore di ±{pts(s.margin!)} punti.</p></div>
          : <p class="note">Chiusa il {dmy(t.end ?? today)} prima dei {t.target} trade: nessun giudizio.</p>}
        {run && <div class="row tr-act">
          {all < t.target && <button type="button" class="btn primary" onClick={() => onTrade(t)}>＋ Trade della prova</button>}
          {all ? <button type="button" class="link-btn" onClick={onEnd}>Chiudi la prova</button>
            : <><button type="button" class="btn" onClick={onEdit}>Modifica</button><button type="button" class="link-btn" onClick={onDelete}>Elimina</button></>}
        </div>}
      </Card>
      {s.n > 0 && <div class="tiles kpis-reg">
        <div class="tile"><b class={s.pl >= 0 ? "pos" : "neg"}>{eur(s.pl)}</b><span>risultato netto</span></div>
        <div class="tile"><b class={s.roi >= 0 ? "pos" : "neg"}>{pc1(s.roi)}</b><span>rendimento medio sul rischio{s.margin !== null ? `, margine d'errore ±${pts(s.margin)} punti` : ` (margine d'errore da ${MIN_MARGIN} trade)`}</span></div>
        <div class="tile"><b>{pc0(s.won / s.n)}</b><span>vinti ({s.won} su {s.n}){s.even !== null ? `, per andare in pari ${pc0(s.even)}` : ""}</span></div>
        <div class="tile"><b class={s.low < 0 ? "neg" : ""}>{s.low < 0 ? eur(s.low) : "—"}</b><span>punto più basso, stop a −{n2(t.maxLoss)} €</span></div>
        {!live && <div class="tile"><b class={s.clv ? (s.clv.avg >= 0 ? "pos" : "neg") : ""}>{s.clv ? pc1(s.clv.avg) : "—"}</b><span>CLV medio ({s.clv?.n ?? 0} trade)</span></div>}
      </div>}
      {s.n > 1 && <Card title="Andamento della prova"><TrialChart t={t} s={s} />
        <p class="note">Nella fascia grigia può arrivare anche un metodo alla pari, solo per fortuna o sfortuna.</p></Card>}
      {all > 0 && <Card title="Stima e regole">
        <dl class="tr-rows">
          {s.est && <div><dt>Stima all'ingresso e realtà</dt><dd><b>{pc0(s.est.exp)}</b> stimato, <b>{pc0(s.est.real)}</b> uscito<small>{s.est.n} {s.est.n === 1 ? "partita" : "partite"}{farOff === null ? "" : farOff ? ` · scarto oltre il margine d'errore (±${pts(s.est.margin)})` : ` · scarto nel margine d'errore (±${pts(s.est.margin)})`}</small></dd></div>}
          <div><dt>In regola</dt><dd><b>{all - s.off}</b> trade su {all}{s.late > 0 && <small>{s.late} {s.late === 1 ? "scritto" : "scritti"} a risultato già noto</small>}</dd></div>
          {s.out.n > 0 && <div><dt>Uguali ma lasciati fuori</dt><dd><b>{s.out.n}</b> trade, {eur(s.out.pl)}<small>se sono tanti, la prova racconta solo una parte</small></dd></div>}
        </dl>
        {off.length > 0 && <details class="tr-off"><summary>Fuori regola: {off.length}</summary><ul>{off.slice(0, 10).map(({ x, why }) => <li key={x.id}><b>{dmy(x.d)}</b> {x.m}<small>{why.join(", ")}</small></li>)}</ul></details>}
      </Card>}
      {t.rule.how && <Card title="Quando entro, quando esco"><p class="tr-how">{t.rule.how}</p></Card>}
    </>
  );
}

/** Risultato cumulato trade per trade, con la fascia del margine d'errore intorno allo zero e lo stop. */
function TrialChart({ t, s }: { t: Trial; s: TrialStats }) {
  const [box, W] = useChartWidth(1200);
  // all'inizio la linea sarebbe un puntino su 300: la scala si allunga a passi di 50
  const end = Math.min(t.target, Math.max(50, Math.ceil((s.n * 1.5) / 50) * 50)), N = Math.max(end, s.n);
  const band = (i: number) => 1.96 * s.sd * Math.sqrt(i) * t.risk, H = 230, m = { l: 52, r: 12, t: 12, b: 24 }, iw = W - m.l - m.r, ih = H - m.t - m.b;
  const stop = t.maxLoss <= 3 * band(N); // uno stop lontanissimo schiaccerebbe la linea
  const hi = Math.max(band(N), ...s.pts), lo = Math.min(-band(N), stop ? -t.maxLoss : 0, ...s.pts) * 1.04, span = hi - lo;
  const X = (i: number) => m.l + (iw * i) / N, Y = (v: number) => m.t + ((hi - v) / span) * ih, at = (i: number, v: number) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`;
  const steps = Array.from({ length: 41 }, (_, i) => N * (i / 40) ** 2), last = s.pts[s.n - 1], up = last >= 0;
  const line = s.pts.map((v, i) => at(i + 1, v)).join(" "), every = Math.ceil(s.n / 300);
  return (
    <div ref={box} class="chart-box">
      <svg class="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Risultato dopo ${s.n} trade: ${eur(last)}. Perdita massima ${n2(t.maxLoss)} euro.`}>
        <polygon class="tr-band" points={`${steps.map((i) => at(i, band(i))).join(" ")} ${[...steps].reverse().map((i) => at(i, -band(i))).join(" ")}`} />
        {[...new Set([hi, 0, stop ? -t.maxLoss : lo])].map((v) => <text key={v} x={m.l - 6} y={Y(v) + 4} text-anchor="end" class="tick">{v < 0 ? "−" : ""}{Math.abs(v).toFixed(0)} €</text>)}
        <line x1={m.l} x2={W - m.r} y1={Y(0)} y2={Y(0)} class="axis" />
        {stop && <><line x1={m.l} x2={W - m.r} y1={Y(-t.maxLoss)} y2={Y(-t.maxLoss)} class="tr-stop" /><text x={W - m.r} y={Y(-t.maxLoss) - 5} text-anchor="end" class="val">perdita massima</text></>}
        <text x={W - m.r - 4} y={Y(band(N * 0.97)) + 16} text-anchor="end" class="val tr-soft">margine d'errore</text>
        <polyline points={`${at(0, 0)} ${line}`} class={`line pl-line ${up ? "up" : "down"}`} />
        <circle cx={X(s.n)} cy={Y(last)} r={4} class={`dot pl-line ${up ? "up" : "down"}`} />
        {s.pts.map((v, i) => (i % every === 0 || i === s.n - 1) && <circle key={i} cx={X(i + 1)} cy={Y(v)} r={6} class="hit"><title>{`${dmy(s.dates[i])} · trade ${i + 1} · ${eur(v)}`}</title></circle>)}
        <text x={X(0)} y={H - 6} class="tick">0</text>
        <text x={X(N)} y={H - 6} text-anchor="end" class="tick">{N} trade</text>
      </svg>
    </div>
  );
}

/** Proposta: 25 volte il rischio, senza superare il 30% del saldo. */
const lossFor = (r: number, balance: number) => Math.max(1, Math.round(Math.min(25 * r, Math.max(0, balance) * 0.3)));

function TrialForm({ value, balance, onSave, onCancel }: { value: Trial; balance: number; onSave: (t: Trial) => Promise<void>; onCancel: () => void }) {
  useLayer(true, onCancel);
  const [t, setT] = useState<Trial>(value), [own, setOwn] = useState(!!value.name), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const upd = (p: Partial<Trial>) => setT({ ...t, ...p }), r = t.rule, rule = (p: Partial<Trial["rule"]>) => upd({ rule: { ...r, ...p } });
  const pair = (now: [number | null, number | null] | undefined, i: 0 | 1, v: number | null): [number | null, number | null] | undefined => { const x: [number | null, number | null] = [now?.[0] ?? null, now?.[1] ?? null]; x[i] = v; return x[0] === null && x[1] === null ? undefined : x; };
  const wrong = (x?: [number | null, number | null]) => !!x && x[0] !== null && x[1] !== null && x[0] > x[1];
  const miss = [!t.name.trim() && "nome", !(t.risk > 0) && "rischio", !(t.maxLoss >= t.risk) && "perdita massima più alta del rischio", wrong(r.mins) && "minuti in ordine", wrong(r.odds) && "quote in ordine"].filter(Boolean);
  const c = t.risk > 0 && t.maxLoss >= t.risk ? planCheck(t, getComm()) : null, often = c ? Math.round(c.touch * 100) : 0;
  return (
    <Card title={value.name ? "Modifica la prova" : "Prepara la prova"}>
      <div class="form-grid tr-form">
        <label class="span2">Nome del metodo<input class="input" placeholder="es. Over tardi" maxLength={40} value={t.name} onInput={(e) => upd({ name: (e.target as HTMLInputElement).value })} /></label>
        <label>Mercato<select class="input" value={r.mkey ?? ""} onChange={(e) => rule({ mkey: (e.target as HTMLSelectElement).value || undefined })}>
          <option value="">Qualsiasi</option>{MARKET_GROUPS.map((g) => <optgroup key={g.k} label={g.label}>{g.keys.map((k) => <option key={k} value={k}>{marketLabel(k)}</option>)}</optgroup>)}</select></label>
        <label>Lato<Seg<"back" | "lay"> label="Lato" value={r.side} onChange={(side) => rule({ side })} options={[["back", "Back (punta)"], ["lay", "Lay (banca)"]]} /></label>
        <label>Quando entro<Seg<"live" | "pre"> label="Quando entro" value={r.when} onChange={(when) => rule({ when, mins: when === "pre" ? undefined : r.mins })} options={[["live", "In diretta"], ["pre", "Prima del via"]]} /></label>
        {r.when === "live" && <div class="tr-pair"><span>Minuto di ingresso, da e a</span><DecimalInput class="input" aria-label="Minuto, da" placeholder="da" value={r.mins?.[0]} onValue={(v) => rule({ mins: pair(r.mins, 0, v) })} /><DecimalInput class="input" aria-label="Minuto, a" placeholder="a" value={r.mins?.[1]} onValue={(v) => rule({ mins: pair(r.mins, 1, v) })} /></div>}
        <div class="tr-pair"><span>Quota, da e a</span><DecimalInput class="input" aria-label="Quota, da" placeholder="da" value={r.odds?.[0]} onValue={(v) => rule({ odds: pair(r.odds, 0, v) })} /><DecimalInput class="input" aria-label="Quota, a" placeholder="a" value={r.odds?.[1]} onValue={(v) => rule({ odds: pair(r.odds, 1, v) })} /></div>
        <label class="span2">Quando entro e quando esco, con parole tue<textarea class="input" rows={3} maxLength={600} placeholder="es. Entro se il momento è della favorita. Esco al gol o al minuto 80." value={r.how ?? ""} onInput={(e) => rule({ how: (e.target as HTMLTextAreaElement).value || undefined })} /></label>
        <label>Rischio per trade (€)<DecimalInput class="input" money value={t.risk || null} onValue={(v) => { const x = v ?? 0; upd({ risk: x, ...(own ? {} : { maxLoss: lossFor(x, balance) }) }); }} /></label>
        <label>Perdita massima della prova (€)<DecimalInput class="input" money value={t.maxLoss || null} onValue={(v) => { setOwn(true); upd({ maxLoss: v ?? 0 }); }} /></label>
        <label>Numero di trade<Seg<string> label="Numero di trade" value={String(t.target)} onChange={(v) => upd({ target: Number(v) })} options={TARGETS.map((x) => [String(x), String(x)])} /></label>
      </div>
      {c && <dl class="tr-rows tr-plan">
        <div><dt>Margine d'errore alla fine</dt><dd>circa <b>±{pts(c.margin)}</b> punti<small>un rendimento più piccolo non si distingue dalla fortuna</small></dd></div>
        <div><dt>Perdita massima</dt><dd><b>{c.risks.toFixed(0)}</b> volte il rischio<small>{often < 1 ? "un metodo alla pari quasi mai la tocca prima della fine" : `un metodo alla pari la tocca circa ${often} ${often === 1 ? "volta" : "volte"} su 100 prima della fine`}{often > 25 ? `. Con ${n2(t.risk / 2)} € di rischio scende a circa ${Math.round(planCheck({ ...t, risk: t.risk / 2 }, getComm()).touch * 100)}` : ""}</small></dd></div>
      </dl>}
      <p class="note">Dal primo trade le regole non si cambiano più: per cambiarle si chiude questa prova e se ne apre un'altra.</p>
      <div class="row" style="margin-top:12px">
        <button type="button" class="btn primary" disabled={busy || miss.length > 0} onClick={async () => { setBusy(true); setErr(""); try { await onSave({ ...t, name: t.name.trim() }); } catch (e) { setErr((e as Error).message); setBusy(false); } }}>{value.name ? "Salva" : "Comincia la prova"}</button>
        <button type="button" class="btn" onClick={onCancel}>Annulla</button>
        {miss.length > 0 && <span class="muted">Manca: {miss.join(", ")}.</span>}
      </div>
      {err && <p class="form-err" role="alert">Non salvato: {err}</p>}
    </Card>
  );
}

/** Nel modulo del trade: fa parte della prova? Si decide prima del risultato. */
export function TrialFields({ room, t, on, locked, list, upd, onPick }: { room: Trial; t: Trade; on: boolean; locked: boolean; list: Trade[]; upd: (p: Partial<Trade>) => void; onPick: (v: boolean) => void }) {
  if (locked) return on ? <p class="tr-join muted">Fa parte della prova «{room.name}».</p> : null;
  if (!canJoin(room, list, t)) return null;
  const live = room.rule.when === "live", s = t.q > 1 ? trialStake(room.risk, t.side, Number(t.q)) : null;
  const wrongStake = s !== null && Math.abs(risk(t) / room.risk - 1) > 0.2001, why = on && t.q > 1 ? ruleBreaks(room, t).filter((x) => !x.startsWith("rischio")) : [];
  return (
    <div class="partial tr-join">
      <label class="check"><input type="checkbox" checked={on} onChange={(e) => onPick((e.target as HTMLInputElement).checked)} /> Fa parte della prova «{room.name}»</label>
      {on && live && <label class="tr-min">Minuto di ingresso<DecimalInput class="input" placeholder="es. 62" value={t.em ?? null} onValue={(v) => upd({ em: v === null ? undefined : Math.max(0, Math.min(120, Math.round(v))) })} /></label>}
      {on && wrongStake && <div class="row"><small>Il rischio della prova è {n2(room.risk)} €.</small><button type="button" class="mini-btn" onClick={() => upd({ s: s! })}>Metti stake {n2(s!)} €</button></div>}
      {why.length > 0 && <small class="neg">Fuori regola: {why.join(", ")}.</small>}
      {!on && fitsRule(room, t) && <small class="muted">Ha le stesse regole: se resta fuori, la prova lo conta a parte.</small>}
    </div>
  );
}

/** Una riga in Operazioni: a che punto è la prova. */
export function TrialLine({ trials, list }: { trials: Trial[]; list: Trade[] }) {
  const t = trials[trials.length - 1];
  if (!t || t.end) return null;
  const s = trialStats(t, list);
  return <a class="tr-line" href={href(["registro"], { tab: "prova" })}><b>Prova «{t.name}»</b> <span>{s.state === "run" ? `${s.n} trade su ${t.target}` : s.state === "loss" ? "fermata: perdita massima raggiunta" : "finita: guarda il risultato"}</span><i aria-hidden="true">→</i></a>;
}

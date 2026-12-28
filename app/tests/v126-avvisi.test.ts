import { describe, expect, it } from "vitest";
import { alertText, cleanRule, favSide, ruleMatches, ruleMinute, type AlertRule, type LiveLike } from "../../supabase/functions/ta-alerts/rules";
import { b64u, encryptPayload, unb64u, vapidHeader } from "../../supabase/functions/ta-alerts/webpush";
import { EMPTY_RULE, TEMPLATES } from "../src/data/alerts";

const side = (sh: number | null, sot: number | null, co: number | null) => ({ sh, sot, co });
const live = (o: Partial<LiveLike> = {}): LiveLike => ({
  st: "in", ht: false, period: 2, clock: "62'", h: 0, a: 0, rh: 0, ra: 0, sh: side(9, 4, 5), sa: side(6, 3, 2), ...o,
});
const rule = (o: Partial<AlertRule> = {}): AlertRule => ({ ...EMPTY_RULE, id: "r1", name: "Prova", ...o });
const pre = { lg: "I1", oh: 1.65, oa: 5.2 };

describe("minuto della strategia", () => {
  it("intervallo 45, recuperi fermi a 45 e 90, fuori dai 90 minuti niente", () => {
    expect(ruleMinute(live({ clock: "62'" }))).toBe(62);
    expect(ruleMinute(live({ period: 1, clock: "45'+3'" }))).toBe(45);
    expect(ruleMinute(live({ period: 2, clock: "90'+4'" }))).toBe(90);
    expect(ruleMinute(live({ ht: true, period: 1 }))).toBe(45);
    expect(ruleMinute(live({ period: 3, clock: "95'" }))).toBeNull();
    expect(ruleMinute(live({ st: "pre" }))).toBeNull();
    expect(ruleMinute(live({ st: "post" }))).toBeNull();
  });
});

describe("condizioni", () => {
  it("minuto compreso agli estremi", () => {
    expect(ruleMatches(rule({ from: 62, to: 62 }), live(), pre)).toBe(true);
    expect(ruleMatches(rule({ from: 63, to: 70 }), live(), pre)).toBe(false);
  });
  it("spenta = mai", () => expect(ruleMatches(rule({ on: false }), live(), pre)).toBe(false));
  it("campionati", () => {
    expect(ruleMatches(rule({ leagues: ["E0"] }), live(), pre)).toBe(false);
    expect(ruleMatches(rule({ leagues: ["E0", "I1"] }), live(), pre)).toBe(true);
  });
  it("risultato", () => {
    expect(ruleMatches(rule({ score: "nil" }), live(), pre)).toBe(true);
    expect(ruleMatches(rule({ score: "nil" }), live({ h: 1, a: 1 }), pre)).toBe(false);
    expect(ruleMatches(rule({ score: "draw" }), live({ h: 1, a: 1 }), pre)).toBe(true);
    expect(ruleMatches(rule({ score: "close" }), live({ h: 2, a: 1 }), pre)).toBe(true);
    expect(ruleMatches(rule({ score: "close" }), live({ h: 3, a: 1 }), pre)).toBe(false);
    expect(ruleMatches(rule({ score: "home" }), live({ h: 1 }), pre)).toBe(true);
    expect(ruleMatches(rule({ score: "away" }), live({ h: 1 }), pre)).toBe(false);
  });
  it("favorita: lato dalle quote, in svantaggio / non in vantaggio", () => {
    expect(favSide(pre)).toBe("h");
    expect(favSide({ lg: "I1", oh: 3.1, oa: 2.2 })).toBe("a");
    expect(favSide({ lg: "I1", oh: null, oa: 2.2 })).toBeNull();
    expect(ruleMatches(rule({ score: "favBehind" }), live({ a: 1 }), pre)).toBe(true);
    expect(ruleMatches(rule({ score: "favBehind" }), live({ h: 1 }), pre)).toBe(false);
    // ospite favorita sotto 1-0
    expect(ruleMatches(rule({ score: "favBehind" }), live({ h: 1 }), { lg: "I1", oh: 4, oa: 1.9 })).toBe(true);
    expect(ruleMatches(rule({ score: "favNotAhead" }), live(), pre)).toBe(true);
    expect(ruleMatches(rule({ score: "favNotAhead" }), live({ h: 1 }), pre)).toBe(false);
    expect(ruleMatches(rule({ score: "favAhead" }), live({ h: 1 }), pre)).toBe(true);
    expect(ruleMatches(rule({ score: "favAhead" }), live(), pre)).toBe(false);
    // senza quote le condizioni sulla favorita non scattano
    expect(ruleMatches(rule({ score: "favBehind" }), live({ a: 1 }), { lg: "I1", oh: null, oa: null })).toBe(false);
  });
  it("quota della favorita al massimo", () => {
    expect(ruleMatches(rule({ favMax: 1.8 }), live(), pre)).toBe(true);
    expect(ruleMatches(rule({ favMax: 1.6 }), live(), pre)).toBe(false);
  });
  it("gol, tiri, corner, espulsioni", () => {
    expect(ruleMatches(rule({ gMin: 1 }), live(), pre)).toBe(false);
    expect(ruleMatches(rule({ gMin: 1, gMax: 2 }), live({ h: 1, a: 1 }), pre)).toBe(true);
    expect(ruleMatches(rule({ gMax: 1 }), live({ h: 1, a: 1 }), pre)).toBe(false);
    expect(ruleMatches(rule({ sotMin: 7 }), live(), pre)).toBe(true);
    expect(ruleMatches(rule({ sotMin: 8 }), live(), pre)).toBe(false);
    expect(ruleMatches(rule({ shMin: 15 }), live(), pre)).toBe(true);
    expect(ruleMatches(rule({ coMin: 8 }), live(), pre)).toBe(false);
    // statistica mancante: la condizione non è verificabile, quindi non scatta
    expect(ruleMatches(rule({ sotMin: 1 }), live({ sh: side(9, null, 5) }), pre)).toBe(false);
    expect(ruleMatches(rule({ noRed: true }), live({ ra: 1 }), pre)).toBe(false);
  });
  it("i modelli pronti sono validi e scattano nel loro caso tipico", () => {
    for (const t of TEMPLATES) expect(cleanRule({ ...t.rule, id: t.key })).toEqual({ ...t.rule, id: t.key, on: true });
    const over = rule(TEMPLATES[0].rule);
    expect(ruleMatches(over, live({ clock: "60'" }), pre)).toBe(true);
  });
});

describe("dati letti da fuori", () => {
  it("cleanRule ripulisce campi sbagliati e rifiuta senza id", () => {
    expect(cleanRule(null)).toBeNull();
    expect(cleanRule({ name: "x" })).toBeNull();
    const r = cleanRule({ id: "a", from: 80, to: 20, score: "boh", sotMin: "7", gMax: 99, favMax: 0.5, leagues: ["I1", 3] })!;
    expect([r.from, r.to, r.score, r.sotMin, r.gMax, r.favMax, r.leagues]).toEqual([20, 80, "any", null, 15, 1.01, ["I1"]]);
    expect(r.on).toBe(true);
  });
  it("testo dell'avviso", () => {
    expect(alertText(live(), "Inter", "Milan")).toBe("Inter–Milan 0-0 al 62' · tiri in porta 7 · corner 7");
    expect(alertText(live({ ht: true, rh: 1 }), "A", "B")).toBe("A–B 0-0 all'intervallo · tiri in porta 7 · corner 7 · espulsi 1");
  });
});

// Decifratura scritta a parte (RFC 8291, dal lato del browser), per controllare la cifratura dell'Edge Function.
const te = new TextEncoder();
const join = (...a: Uint8Array[]) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const bs = (b: Uint8Array) => b as unknown as BufferSource;
async function mac(k: Uint8Array, d: Uint8Array) {
  const key = await crypto.subtle.importKey("raw", bs(k), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, bs(d)));
}
async function decrypt(body: Uint8Array, ua: CryptoKeyPair, uaPub: Uint8Array, auth: Uint8Array): Promise<string> {
  const salt = body.slice(0, 16), idlen = body[20], asPub = body.slice(21, 21 + idlen), ct = body.slice(21 + idlen);
  const asKey = await crypto.subtle.importKey("raw", bs(asPub), { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: asKey }, ua.privateKey, 256));
  const ikm = await mac(await mac(auth, shared), join(te.encode("WebPush: info\0"), uaPub, asPub, new Uint8Array([1])));
  const prk = await mac(salt, ikm);
  const cek = (await mac(prk, te.encode("Content-Encoding: aes128gcm\0\x01"))).slice(0, 16);
  const nonce = (await mac(prk, te.encode("Content-Encoding: nonce\0\x01"))).slice(0, 12);
  const k = await crypto.subtle.importKey("raw", bs(cek), "AES-GCM", false, ["decrypt"]);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bs(nonce) }, k, bs(ct)));
  expect(plain[plain.length - 1]).toBe(2);
  return new TextDecoder().decode(plain.slice(0, -1));
}

describe("notifiche Web Push", () => {
  it("il messaggio cifrato si decifra con le chiavi del browser", async () => {
    const ua = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
    const uaPub = new Uint8Array(await crypto.subtle.exportKey("raw", ua.publicKey));
    const auth = crypto.getRandomValues(new Uint8Array(16));
    const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/x", p256dh: b64u(uaPub), auth: b64u(auth) };
    const msg = JSON.stringify({ title: "Favorita sotto", body: "Inter–Milan 0-1 al 55'" });
    const body = await encryptPayload(sub, te.encode(msg));
    expect(new DataView(body.buffer).getUint32(16)).toBe(4096);
    expect(await decrypt(body, ua, uaPub, auth)).toBe(msg);
  });
  it("firma VAPID valida, per il server giusto, con la chiave pubblica", async () => {
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
    const pub = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
    const d = (await crypto.subtle.exportKey("jwk", kp.privateKey)).d!;
    const now = Date.UTC(2026, 11, 28, 12);
    const h = await vapidHeader("https://web.push.apple.com/abc", { publicKey: b64u(pub), privateKey: d, subject: "https://example.org/" }, now);
    const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(h)!;
    expect(k).toBe(b64u(pub));
    const [hd, pl, sig] = jwt.split(".");
    expect(JSON.parse(new TextDecoder().decode(unb64u(pl)))).toEqual({ aud: "https://web.push.apple.com", exp: now / 1000 + 43200, sub: "https://example.org/" });
    expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, kp.publicKey, bs(unb64u(sig)), bs(te.encode(`${hd}.${pl}`)))).toBe(true);
  });
});

// Content-Security-Policy: il browser esegue solo il codice dell'app e parla solo con il suo database.
// Si calcola dopo la compilazione, perché gli script scritti nella pagina si autorizzano con la loro impronta.
import { createHash } from "node:crypto";

const DB = "https://cqfxjvrpspvycocvxghv.supabase.co", LOGOS = "https://thesportsdb.com https://*.thesportsdb.com";

export function withCsp(html, { file = false } = {}) {
  const hashes = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)]
    .map((m) => `'sha256-${createHash("sha256").update(m[1]).digest("base64")}'`);
  const self = file ? "" : "'self' ";
  const csp = [
    "default-src 'none'",
    `script-src ${self}${hashes.join(" ")}`,
    `style-src ${self}'unsafe-inline'`,
    `img-src ${self}data: blob: ${LOGOS}`,
    `font-src ${self}data:`,
    `media-src ${self}data: blob:`,
    `connect-src ${self}${DB}`,
    ...(file ? [] : ["manifest-src 'self'", "worker-src 'self'"]),
    "base-uri 'none'", "form-action 'none'",
  ].join("; ");
  return html.replace(/(<meta charset="utf-8" \/>)/, () => `<meta charset="utf-8" />\n  <meta http-equiv="Content-Security-Policy" content="${csp}" />\n  <meta name="referrer" content="no-referrer" />`);
}

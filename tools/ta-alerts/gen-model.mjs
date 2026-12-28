// Copia il modello minuto per minuto dell'app (app/src/stats/live.ts + matrix di poisson.ts) nella Edge Function ta-alerts,
// che non può importare i file dell'app. Uso: node tools/ta-alerts/gen-model.mjs  (il test v126 controlla che le copie coincidano).
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const poisson = readFileSync(join(root, "app/src/stats/poisson.ts"), "utf8");
const live = readFileSync(join(root, "app/src/stats/live.ts"), "utf8");
const pick = (re, what) => { const m = re.exec(poisson); if (!m) throw new Error(`non trovo ${what} in poisson.ts`); return m[0]; };
const fact = pick(/^const fact = .*$/m, "fact"), pois = pick(/^const pois = .*$/m, "pois");
const rho = /RHO = (-?[\d.]+)/.exec(poisson)?.[1];
if (!rho) throw new Error("non trovo RHO in poisson.ts");
const matrix = pick(/^\/\*\* Probabilità dei risultati esatti[\s\S]*?^export function matrix[\s\S]*?^}\n/m, "matrix");
const body = live.replace(/^import \{ matrix \} from "\.\/poisson";\n/m, "");
if (body === live) throw new Error("import di matrix in live.ts cambiato: aggiorna questo script");
const out = `// GENERATO da tools/ta-alerts/gen-model.mjs: non modificare a mano (modifica app/src/stats/live.ts o poisson.ts e rigenera).
${fact}
${pois}
const RHO = ${rho};
${matrix}
${body}`;
writeFileSync(join(root, "supabase/functions/ta-alerts/model.ts"), out);
console.log("scritto supabase/functions/ta-alerts/model.ts");

# Istruzioni per Claude · Trading Analytics

Leggi anche [`docs/HANDOFF.md`](docs/HANDOFF.md) (stato attuale, decisioni, prossimi passi) prima di iniziare.

## Il proprietario
- Scrive in **italiano** e va risposto in italiano semplice: frasi brevi, niente gergo tecnico non spiegato, prima il risultato e poi i dettagli.
- Non è uno sviluppatore: usa l'app dal telefono (installata dal sito) e dal PC (sito o file unico). Chiede spesso un parere ("secondo te serve?"): dai una raccomandazione chiara, non un elenco di alternative.
- Fa trading sportivo sugli exchange (Betfair, Betflag). Punti deboli dichiarati: uscire dal trade e il revenge trade. Tono misurato: le statistiche sono letture del passato, non certezze; mai promesse di guadagno.
- Non mettere mai nel repository (pubblico) né in servizi esterni: la sua email, il token di sincronizzazione, i suoi trade, le analisi di vendita private.

## Cosa c'è nel repository
| Cartella | Cosa | Si tocca? |
|---|---|---|
| `app/` | Trading Analytics v1 (Vite 7 + Preact + TypeScript) | sì |
| `supabase/functions/ta-sync/` | Edge Function che scarica i dati (Deno) | sì |
| `supabase/migrations/2026…_ta_*.sql` | schema e funzioni `ta_*` | sì (solo `ta_*`) |
| `tools/e2e/`, `tools/sql/` | verifiche nel browser e prove del database con dati inventati | sì |
| `docs/` | architettura, roadmap, vendita, handoff | sì |
| `.claude/agents/`, `.claude/skills/` | agenti fissi (grafico, controllo, commerciale, innovatore) e comando `/coach`; l'innovatore gira anche da solo ogni lunedì | sì (solo istruzioni, mai dati del proprietario) |
| `finanza/`, `scheda-investimento/`, `matrimonio/`, migrazioni `fp_*`, `sc_*`, `nozze_*`, `quadra_*` | **altre app del proprietario**, fatte in altre sessioni, pubblicate sullo stesso sito | **no** |
| `legacy/`, `Trading_Analytics_v0.2*.html`, `ISTRUZIONI.md`, `ta-csv-import.js`, `qa/`, `tests/` (radice) | versioni vecchie, conservate invariate | no |

Sul database Supabase convivono altre app: tocca solo tabelle e funzioni `ta_*`.

Skill esterne in `.claude/skills/`: `ponytail`, `ponytail-review`, `ponytail-audit`, `ponytail-debt` (versione 5.4.0 da npm `@dietrichgebert/ponytail`, licenza MIT, senza hook). Le regole di questo file e le verifiche obbligatorie vengono prima delle loro.

`security-audit` (Cloudflare, licenza MIT, dallo ZIP fornito dal proprietario; senza i file di test): controllo di sicurezza. Di norma si usa in modo guidato o sulla singola modifica (`DIFF-REVIEW.md`); il controllo completo avvia circa 40 agenti, quindi solo se il proprietario lo chiede. I risultati non vanno mai nel repository (è pubblico).

Skill di grafica (dagli ZIP forniti dal proprietario). Lo stile "Telecronaca" e `docs/TONO.md` vengono sempre prima delle loro regole; ogni cambio di stile va approvato dal proprietario.
- `impeccable` 4.13.20 (Apache 2.0): è la guida per rifinire e controllare l'app, telefono prima di tutto. Installata senza hook e senza i suoi agenti: non attivarli. Al primo uso scarica il suo programma da GitHub (con controllo dell'impronta); usa `IMPECCABLE_HOME` nella cartella temporanea. Le barre laterali colorate (`side-tab`) sono volute: non toglierle.
- `hallmark` 2.0.0 (MIT): solo per pagine nuove (es. pagina di vendita), non per l'app. Non attivare il suo hook. Crea una cartella `.hallmark/`: non va nel repository.
- `anatomy` (MIT): illustrazioni tecniche in 3D isometrico. Tolti gli esempi già compilati e la parte che pubblica in una galleria esterna (leggeva anche il registro della sessione): non rimetterla. Lavora su una copia nella cartella temporanea.

## Comandi (dalla cartella `app/`)
```bash
npm ci            # prima volta
npx tsc --noEmit -p .
npm test          # Vitest, test in app/tests
npm run build     # sito in app/dist
npm run build:file  # file unico app/dist-file/TradingAnalytics.html (da mandare al proprietario)
```
Verifiche nel browser (Chromium e Playwright già installati): `bash tools/e2e/run-all.sh <cartella-temporanea>` (vedi `tools/e2e/README.md`).
Se cambi `ta_ingest`, `ta_snapshot` o la diretta (`ta_live_*`): `bash tools/sql/run.sh` (PostgreSQL temporaneo, non tocca il database vero).

## Come si pubblica (flusso usato finora)
1. Lavora sul ramo indicato dal sistema per la sessione; prima di iniziare `git fetch origin main && git merge origin/main` (su `main` arrivano anche le altre app).
2. Aggiorna la versione in `app/package.json` **e** `app/src/config.ts` (`APP_VERSION`), la sezione della versione in `docs/ARCHITETTURA_v1.md` e la tabella "Fatto" in `docs/ROADMAP.md`.
3. `tsc`, test, build, build:file, verifiche nel browser.
4. Commit (messaggio in italiano, righe di attribuzione indicate dal sistema; mai nomi di modelli), push del ramo.
5. Pull request e merge **con `gh api` REST** (GraphQL e `gh pr` non funzionano qui):
   - testi in file scritti con lo strumento di scrittura, poi `gh api -X POST repos/antoniodenuccio1995-a11y/Trading-sport/pulls -f head=<ramo> -f base=main -F title=@<file> -F body=@<file>`;
   - `gh api -X PUT repos/antoniodenuccio1995-a11y/Trading-sport/pulls/<n>/merge -f merge_method=merge`.
   Finora il proprietario ha chiesto di pubblicare ogni modifica finita (PR + merge) dopo i test; se una richiesta è solo una domanda o un dubbio, chiedi prima di pubblicare.
6. Il workflow "Pubblica app" ricompila il sito su GitHub Pages: controlla con `gh api "repos/antoniodenuccio1995-a11y/Trading-sport/actions/workflows/deploy.yml/runs?per_page=1"`.
7. Manda al proprietario il file unico aggiornato (`app/dist-file/TradingAnalytics.html`).

Il sito: https://antoniodenuccio1995-a11y.github.io/Trading-sport/ (l'app installata si aggiorna da sola; con l'app aperta compare "Nuova versione disponibile").

## Supabase (progetto `cqfxjvrpspvycocvxghv`, strumenti MCP Supabase)
- Dal container **non** si raggiungono `*.supabase.co` né `*.github.io`: usa gli strumenti MCP (SQL, migrazioni, Edge Functions) e `gh api`.
- Migrazioni: scrivi il file in `supabase/migrations/` e applicalo con `apply_migration` (stesso contenuto).
- Edge Function `ta-sync`: si pubblica con `deploy_edge_function` passando **il contenuto completo** di `index.ts`, `parse.ts` ed `espn.ts` (`verify_jwt: false`).
- Sincronizzazione manuale (il token è nel Vault, `ta_call_sync` lo legge da solo):
  `select public.ta_call_sync('{"mode":"refresh"}'::jsonb);` oppure `{"mode":"league","league":"D1"}` e poi `{"mode":"publish"}`; risposta in `select status_code, content from net._http_response where id = <numero restituito>;`.
- Aggiornamenti automatici (pg_cron, UTC): un campionato al minuto alle 00:30, 06:30, 17:30; quote :50; pubblicazione :55; stemmi 04:20.
- Dati personali (trade, impostazioni) in `ta_user_data` con RLS per utente: non leggerli senza il permesso del proprietario.

## Regole di qualità imparate
- Ogni percentuale nuova va verificata con un ricalcolo indipendente o un test (vedi `docs/ARCHITETTURA_v1.md`, v1.7.1).
- Il modello di Poisson è tarato (totale gol verso la media del campionato, Dixon-Coles): non cambiarlo senza rifare la verifica di taratura su stagioni non usate per regolarlo.
- In Preact `ref` e `key` sono nomi riservati: non usarli come proprietà dei componenti.
- Numeri con la virgola nei campi: usa `DecimalInput` (`app/src/ui/components/common.tsx`).
- Testi e interfaccia in italiano; segno meno tipografico (−) nei numeri negativi mostrati.
- Telefono prima di tutto: controlla sempre anche la larghezza del telefono (nessuno scorrimento orizzontale).

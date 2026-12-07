# Passaggio di consegne · Trading Analytics

Aggiornato al 3 dicembre 2026, versione **1.11.0**. Da leggere all'inizio di una nuova sessione, insieme a [`CLAUDE.md`](../CLAUDE.md).

## Come ripartire (messaggio da incollare in una nuova sessione)

> Riprendiamo il progetto Trading Analytics (repository Trading-sport). Leggi `CLAUDE.md` e `docs/HANDOFF.md`, allinea il ramo con `main`, lancia i test e le verifiche nel browser (`bash tools/e2e/run-all.sh` su una cartella temporanea) e dimmi in breve a che punto siamo e cosa mi consigli di fare per primo. Rispondimi in italiano semplice.

## Dove sta tutto
- **Sito / app installabile:** https://antoniodenuccio1995-a11y.github.io/Trading-sport/ (si ripubblica da sola a ogni merge su `main`, workflow "Pubblica app").
- **File unico** per il PC: si genera con `npm run build:file` (cartella `app/`) e si manda al proprietario a ogni versione.
- **Dati:** Supabase `cqfxjvrpspvycocvxghv` (tabelle e funzioni `ta_*`, Edge Function `ta-sync`, bucket pubblico `ta-data`, pg_cron tre volte al giorno). Campionati attivi: I1, I2, CL, E0, E1, E2, SP1, SP2, F1, F2, D1, D2, N1, P1, DNK, ROU, CRO.
- **Documenti:** [ARCHITETTURA_v1.md](ARCHITETTURA_v1.md) (com'è fatto, una sezione per versione), [ROADMAP.md](ROADMAP.md) (fatto e prossimi passi), [VENDERE.md](VENDERE.md) (cosa serve per venderlo), [APP_SUL_TELEFONO.md](APP_SUL_TELEFONO.md).
- **Verifiche nel browser:** [tools/e2e](../tools/e2e/README.md), con dati inventati.

## Cosa fa l'app oggi (in breve)
- **Partite:** calendario, modello di Poisson tarato (1X2, Over/Under, GG, tempi), confronto con quote di mercato (Betfair/Betflag/bookmaker inserite a mano o medie da football-data), punti chiave, movimenti di quota, linea dei gol con chi ha segnato (Germania completa), scontri diretti, forma.
- **Statistiche:** tabelle in gruppi (Over fino a 6,5) e vista a barre casa contro ospite con la media del campionato, scala degli Over, segnali (forma relativa, SoTR, PDO, serie in corso); pagine squadra e campionato.
- **Schedina:** scelte dalla partita (tasto +) o a mano; probabilità che entri tutta secondo il modello (stessa partita calcolata insieme), quota equa contro offerta, valore e statistiche di stagione per scelta, punto debole, margini. Solo nel browser.
- **Registro trade** (solo con accesso): a pagine, filtri, tabelle cliccabili, chiusura parziale, CLV, grafico, esportazione CSV, saldo di partenza con data.
- **Area personale → control room:** oggi (semaforo del limite), **obiettivi** (risultato, protezione, qualità, disciplina), andamento giornaliero, disciplina (revenge trade misurato), settimana/mese/anno, saldo.
- **App:** installabile (Android, iPhone, PC), funziona offline, si aggiorna da sola e avvisa delle nuove versioni; dati aggiornati alle 00:30, 06:30 e 17:30 UTC più il pulsante "Aggiorna".

## Ultime versioni
| Versione | Cosa |
|---|---|
| 1.7 | chi ha segnato, forma casa–ospite, scontri diretti; 1.7.1 controllo di tutte le percentuali e taratura del modello; 1.7.2 installazione; 1.7.3 giro notturno e aggiornamenti con l'app aperta; 1.7.4 decimali con la virgola |
| 1.8 | registro a pagine e ordinato, control room |
| 1.9 | statistiche in gruppi, vista a barre, segnali; 1.9.1 media del campionato scritta sulla stanghetta |
| 1.10 | saldo di partenza con data (anche dalla control room), obiettivi, istruzioni per le nuove sessioni, verifiche nel browser nel repository; 1.10.1 quota giusta cambiando back/lay nel trade aperto dall'analisi partita |
| 1.11 | Rigio, il gatto capitano (assistente animato con giri per ogni scheda, parere del capitano, striscia da telecronaca, trascinabile); risultati e calendario completi |
| 1.12 | parere del capitano da solo all'apertura di una scheda (interruttore nel pannello); schedina con conto del modello, valore e statistiche per scelta, punto debole |

## Decisioni già prese dal proprietario
- Il registro trade resta accessibile solo con l'accesso (account Supabase).
- Gli stemmi restano finché l'app è per uso personale (per venderla vanno tolti o licenziati: vedi VENDERE.md).
- Vista a barre: resta l'evidenziazione del lato migliore (barra più chiara per chi va peggio). È stata preparata e **non** pubblicata una versione con un solo colore per squadra: se la chiede, basta togliere la classe `dim` in `app/src/ui/sections/Compare.tsx`. Nota: le voci "Vince con 2+ gol di scarto", "Vince a porta inviolata", "Segna/Subisce almeno 2 gol" non hanno l'evidenziazione (hanno `heat: null` in `metrics.ts`); il proprietario ha detto che va bene così.
- Risultati in diretta, Play Store, quote automatiche: in roadmap, non ancora avviati.
- Valutazione di vendita in abbonamento: fatta (documenti privati, vedi sotto); per ora nessuna decisione di vendere.

## L'assistente (v1.11): cosa sapere
- **Personaggio:** gatto tigrato grigio con occhiali, capitano (maglia blu con il 9 e la fascia), immagine fatta dal proprietario con ChatGPT. Nome provvisorio **Rigio** (si cambia solo in `app/src/assistant/name.ts`; "Tigro" sconsigliato: è il nome italiano della tigre Disney di Winnie the Pooh). Prima c'era una volpe (Fulvio): scartata dal proprietario.
- **Animazioni:** vengono da video **Canva** (connettore Canva, modello gratuito **H3 Max**: quello avanzato è a pagamento e il proprietario non vuole pagare) su sfondo verde uniforme; lo sfondo si toglie fotogramma per fotogramma conservando l'**ombra vera** sotto i piedi; la camminata è accelerata del 40%. File in `app/public/assistente/` (WebM con trasparenza + WebP per iPhone/Safari) descritti in `manifest.json` (vedi il README lì). Per ogni nuovo video serve l'ok del proprietario; per scaricare servono gli host `www.canva.com` e `media.canva.com` (già aggiunti all'ambiente "Trading-sport").
- **Richieste del proprietario sul movimento:** camminata **verso chi guarda**, mai scivolare di lato con una camminata frontale (sembra "volare"); l'ombra deve esserci. Per questo gli spostamenti sullo schermo sono "sparisce e ricompare camminando verso di te" (`moveTo`), e all'apertura (una volta per sessione) entra camminando dal fondo.
- **Prossimi video proposti:** saluto, bandierina per i tutorial, esultanza; secondo abito (tuta con tablet, immagine del proprietario: va tolto il logo della marca sul tablet). Oggi maglia, felpa e tuta usano le stesse clip.
- Immagini di ChatGPT con lo sfondo a scacchi **disegnato** (non trasparente): si ritagliano riconoscendo la scacchiera (quadretti bianchi e grigi alternati), non con una soglia di colore (il pelo grigio somiglia ai quadretti).
- Per le verifiche nel browser: `localStorage` `ta.fulvio.quiet = true` spegne le proposte automatiche e il parere da solo (l'assistente resta visibile); `ta.fulvio.auto = false` spegne solo il parere da solo.

## Prossimi passi consigliati (in ordine)
0. **Richieste aperte del proprietario (dicembre 2026):** sfondo più professionale ("sembra incompleto") e grafica che "non sembri fatta da Claude" (riquadri arrotondati tutti uguali, icone emoji, sfondi sfumati): proporre 2–3 direzioni visive in anteprima prima di toccare l'app. Schedina, passo successivo consigliato: **storico delle schedine** (salvate, esito a partite finite, attese del modello contro uscite); poi eventualmente i sistemi (es. 3 su 4). Niente quote prese dai siti dei bookmaker (vietato dalle loro regole): medie delle fonti, quote scritte a mano, poi The Odds API (punto 2).
1. **Disciplina 7b** in ROADMAP: piano di uscita nel modulo del trade (obiettivo, stop, minuto massimo; "piano rispettato?" alla chiusura) e freno anti-revenge (pausa dopo una perdita, conferma oltre il limite). Va dritto sui punti deboli del proprietario.
2. **Quote automatiche** (The Odds API, piano gratuito; serve la chiave del proprietario salvata come segreto).
3. **Scanner delle occasioni** (dipende dal punto 2).
4. **Backtest delle strategie** sullo storico dal 2021.
5. **Rating π** (verificarlo sullo storico prima di mostrarlo).
6. **Risultati in diretta** (API-Football; gratis solo ogni 10–15 minuti).

## Problemi noti e limiti
- **Classifica:** a parità di punti non usa gli scontri diretti; penalizzazioni in punti non gestite (es. Juventus 2022/23).
- **Modello:** sul GG non fa meglio della media del campionato.
- **Fonti gratuite:** risultati con 1–3 giorni di ritardo; Open Matchday è "uso non commerciale"; minuti dei gol completi solo per la Germania.
- **Sincronizzazione:** a ogni giro football-data aggiorna circa 30 partite per campionato anche senza novità (valori diversi tra le due fonti, es. orari o statistiche): innocuo, ma fa ripubblicare la stagione. Da sistemare scegliendo una fonte prioritaria per ogni campo.
- **Edge Function appena pubblicata:** se due `ta_call_sync` partono insieme, la prima può rispondere 401; basta ripeterla.
- **"Trade dopo una perdita"** (control room, obiettivi): l'ordine nella giornata usa il calcio d'inizio della partita collegata, altrimenti il momento in cui il trade è stato inserito.
- **Ambiente cloud:** il container non raggiunge `*.supabase.co` né `*.github.io`; GitHub solo con `gh api` REST; gli agenti in background possono fermarsi per i limiti di utilizzo.

## Materiale privato (non nel repository, che è pubblico)
- Valutazione di vendita in abbonamento (riassunto `00-VALUTAZIONE.md` e rapporti 01–04: mercato, costi, legale, prodotto): consegnata al proprietario come file zip il 1° dicembre 2026. Se servisse in una nuova sessione, va chiesta a lui.
- Token di sincronizzazione: è nel Vault di Supabase (`ta_sync_token`); non serve conoscerlo, `ta_call_sync` lo legge da solo.

# Trading Analytics v1 · Architettura

## In breve

| Parte | Dove | Cosa fa |
|---|---|---|
| Fonti | football-data.co.uk, Open Matchday | storico dal 2021/22 con quote e statistiche; stagione in corso, calendario, primo tempo |
| Sincronizzazione | Supabase Edge Function `ta-sync` + `pg_cron` | scarica i CSV, riconosce le squadre, aggiorna `ta_matches` |
| Pubblicazione | Supabase Storage, bucket pubblico `ta-data` | un file JSON compatto per stagione + manifest |
| App | `app/` (Vite + Preact + TypeScript), GitHub Pages (ramo `gh-pages`) | legge i file, li tiene in cache nel browser, calcola le statistiche |
| Dati personali | tabella `ta_user_data` (login + RLS) | trade, quote, previsioni, note importati dal backup v0.3 |

## Perché è veloce

La v0.3 ricalcolava a ogni apertura le identità dei club di 28.000 partite (6,7 s, 212 MB). Nella v1:

1. il riconoscimento delle squadre avviene **una sola volta, sul server**, quando arriva il dato;
2. l'app scarica file colonnari già pronti, solo per le stagioni cambiate (il nome del file contiene l'impronta del contenuto, quindi le stagioni concluse restano in cache per sempre);
3. all'apertura legge dalla cache IndexedDB e mostra subito i dati, poi controlla gli aggiornamenti in background;
4. le statistiche si calcolano solo per la pagina aperta.

Misure (Chromium, archivio di 28.383 partite dal backup del 6/11):

| | v0.3-rc4 | v1 |
|---|---|---|
| Apertura con archivio | 6,7 s | 0,18 s (dalla cache), 0,35 s (primo accesso) |
| Memoria | 212 MB | 35 MB |
| Con CPU rallentata 4× | — | 0,75 s / 1,07 s |
| Cambio pagina | — | 15–50 ms |
| JavaScript iniziale | 10,6 MB (HTML unico) | 24 KB compressi (+59 KB solo per l'area personale) |

## Aggiornamento automatico (ora italiana d'inverno)

- 01:30–01:46, 07:30–07:46 e 18:30–18:46 (00:30, 06:30 e 17:30 UTC; il giro di notte dalla v1.7.3, migrazione `20261128120000_ta_cron_night.sql`): un campionato al minuto (`ta-sync-lg-<codice>`), risultati e calendario della stagione corrente. Uno alla volta perché le Edge Functions gratuite non reggono 16 richieste contemporanee.
- 01:50, 07:50 e 18:50: quote pre-partita da `fixtures.csv` di football-data.
- 01:55, 07:55 e 18:55: pubblicazione delle stagioni modificate.

Il registro è nella tabella `ta_sync_runs` e nella pagina **Stato dei dati** dell'app.

### Pausa dopo 7 giorni (piano gratuito Supabase)

Supabase mette in pausa i progetti gratuiti senza attività sul database per 7 giorni. Tre protezioni indipendenti:

1. gli aggiornamenti automatici scrivono nel database tre volte al giorno (`pg_cron` conta come attività);
2. il job `ta-heartbeat` scrive ogni giorno in `ta_meta` alle 13:07 (ora italiana);
3. il workflow GitHub `Supabase attivo` legge dal database ogni giorno dall'esterno.

Se nonostante questo il progetto andasse in pausa, Supabase manda un'email una settimana prima; il ripristino è un clic dal pannello. Nel frattempo l'app continua a funzionare con i dati salvati nel browser.

## Squadre: come vengono riconosciute

Ordine di ricerca in `ta_resolve_team`:

1. alias verificato in `ta_team_aliases`;
2. nome identico nello stesso paese;
3. nome normalizzato identico (senza accenti, punteggiatura e sigle come FC, AC, CF), solo se unico;
4. altrimenti viene creata una squadra nuova, segnalata in **Stato dei dati**.

Non si usano somiglianze approssimate: unirebbero squadre diverse (Paris Saint-Germain e Paris FC, Notts County e Nottingham Forest).

Per correggere un doppione, nell'editor SQL di Supabase:

```sql
select public.ta_merge_team(<id_da_eliminare>, <id_corretto>);
```

La funzione sposta le partite, elimina le copie e salva il vecchio nome come alias.

## Aggiungere un campionato

I campionati sono in `ta_leagues`. Alcuni sono già predisposti e disattivati: Scozia, Belgio, Turchia, Grecia (la 2. Bundesliga è attiva dalla v1.4). Prima di attivarne uno, controllare che i nomi delle squadre di Open Matchday abbiano un alias verso quelli di football-data (vedi la migrazione della 2. Bundesliga), altrimenti nascono squadre doppie.

```sql
update public.ta_leagues set active = true where code = 'B1';
select public.ta_schedule_leagues();
select public.ta_call_sync('{"mode":"league","league":"B1","scope":"all"}'::jsonb);
```

Dopo qualche secondo:

```sql
select public.ta_call_sync('{"mode":"publish"}'::jsonb);
```

## Cartelle

- `app/src/data`: cache, download, dati personali
- `app/src/stats`: statistiche squadra/lega, classifiche, Poisson
- `app/src/ui`: pagine e componenti
- `supabase/migrations`: schema, funzioni, pianificazione (già applicati al progetto)
- `supabase/functions/ta-sync`: Edge Function (`parse.ts` è testato in `app/tests`)

## Analisi disponibili (v1.1)

- **Partita** (schede): panoramica con Poisson e quote; confronto con il mercato (quote Betfair, Betflag o bookmaker inserite a mano, commissione, probabilità senza margine, valore back/lay, soglie, quote salvate per momento); statistiche con media della lega per sede; gol e tempi (profilo 1°/2° tempo, incrocio attacco/difesa, Poisson per tempo, intervallo → finale); classifica nel tempo e posizioni per stagione; forma e precedenti.
- **Squadra:** statistiche con media lega, posizione nella stagione, gol e tempi, posizioni per stagione.
- **Campionato:** classifica, classifica nel tempo (fino a 6 squadre), statistiche gol, gol per tempo squadra per squadra, forma, risultati, calendario.

### v1.2
- Zone di classifica per ogni campionato (Champions, Europa, Conference, promozione, playoff, playout, retrocessione; Champions League: ottavi diretti, spareggi, eliminate) nei grafici e nelle tabelle.
- Storico per stagione e categoria: la nazione come piramide (Serie A sopra, Serie B sotto), con promozioni e retrocessioni (↑ ↓), zone dentro ogni fascia e riepilogo per stagione.
- Periodo di analisi (stagione, stagione precedente, ultime 3, tutto lo storico) nelle statistiche e in Gol e tempi; tabella "questa stagione rispetto allo storico" con frecce ▲▼.

### v1.3
- **Registro trade** (menu "📒 Registro trade", solo dopo l'accesso: i trade stanno nell'account Supabase, tabella `ta_user_data`, tipo `trade`). Nuovo trade, modifica, chiusura con un clic quando la partita è finita (esito proposto dal risultato), capitale e limiti (stake consigliato, perdita massima giornaliera), profitto cumulato, CLV con la quota di chiusura dell'archivio, riepilogo per mercato e campionato, esportazione CSV. Il pulsante "＋ Trade" nella scheda mercato della partita apre il modulo già compilato.
- **Stemmi**: cercati su TheSportsDB (gratuito) dalla funzione `ta-sync` in modalità `logos`, a piccoli blocchi (`ta_logos_tick`, ogni 2–3 minuti finché ci sono squadre da controllare, poi una volta al giorno alle 04:20 UTC). Se manca lo stemma: cerchio con i colori della nazione e le iniziali.
- **Pulsante "↻ Aggiorna"** nella barra in alto: chiama `ta_request_refresh` (al massimo una volta ogni 10 minuti per tutti), che scarica le fonti e ripubblica i dati; l'app controlla il manifest ogni 10 secondi e si aggiorna da sola. Gli aggiornamenti automatici restano due al giorno.
- Grafici che si adattano alla larghezza (leggibili da telefono), nessuno scorrimento orizzontale della pagina su schermi stretti, numeri con la virgola nel registro.
- 1.3.1 · Filtri del registro come nella v0.3, più lato e date a scelta: periodo, esito, tipo (reali/simulati), lato, campionato, strategia, mercato, ricerca, aperti/chiusi con i conteggi. Valgono per riepilogo, grafico, elenco, tabelle ed esportazione CSV e restano salvati sul dispositivo. Curva per strategia, calo massimo, riepilogo per strategia e per lato; strategia e note di nuovo separate. Icone PNG per installare l'app sulla schermata Home (iPhone e Android).

### v1.4
- **Chiusura parziale dei trade** (cash out): esito "Parziale (importo)" con scelta Vincita/Perdita e importo netto; si apre dal menu Esito della tabella, da "Parziale…" nei trade da chiudere o dal modulo. Finché l'importo non è scritto il trade resta aperto. I trade vinti contano anche le chiusure parziali in attivo.
- **Partite**: tra le squadre "vs" (prima c'era la quota 1); nelle colonne 1, X, 2 la probabilità del modello e sotto la quota media dei bookmaker.
- **2. Bundesliga** attivata (storico dal 2021/22, stagione in corso, calendario, quote, zone di classifica, piramide Germania a due fasce). Migrazione `20261121120000_ta_bundesliga2.sql`.

### v1.5
- **Grafica a tema calcio**: temi Notturna, Diurna, Azzurri e Classica (più "automatico" che segue il dispositivo), scelti dalla barra laterale. Sullo sfondo un campo regolamentare disegnato in SVG (`ui/components/Stadium.tsx`), in prospettiva e sfocato, con i riflettori; i colori vengono dalle variabili CSS del tema. Caratteri Barlow e Barlow Condensed inclusi nell'app (`src/fonts.css`, licenza OFL). Su telefono le partite stanno su due righe.
- **Minuti dei gol**: colonna `goal_min` in `ta_matches` (migrazione `20261121130000_ta_goal_minutes.sql`), letta da Open Matchday (`goalMinutes` in `parse.ts`) e pubblicata nelle istantanee (`gm`). Statistiche in `stats/minutes.ts`: si usano solo partite con tutti i minuti; il 1° tempo si assegna con il risultato all'intervallo (i recuperi finiscono nel tempo giusto). Sezione "Minuti dei gol" in partita, squadra e campionato; linea del tempo dei gol nelle partite giocate.
- **Punti chiave** (`stats/insights.ts`): nella panoramica delle partite da giocare, confronto modello/mercato con soglie di quota (commissione 5%), primo e secondo tempo, forma, minuti dei gol, avviso sul campione piccolo.
- Roadmap in `docs/ROADMAP.md`.

### v1.6
- **Grafici**: profilo a esagono (`stats/profile.ts`, `Radar` in `charts.tsx`): sei qualità in percentile rispetto alle squadre dello stesso campionato e stagione; ciambelle (`Donut`) per esiti, gol per tempo e Over/Under in squadra e campionato (`sections/Profiles.tsx`).
- **Movimenti di quota** (`stats/moves.ts`, `sections/OddsMoves.tsx`): apertura → chiusura per 1X2 e Over/Under 2,5 con probabilità senza margine; storico delle rilevazioni per le partite da giocare letto via REST dalla tabella pubblica `ta_odds_hist`, riempita da un trigger su `ta_matches` a ogni cambio di quota (migrazione `20261123120000_ta_odds_history.sql`); scheda "Movimenti quote" nel campionato con lo studio per fasce di movimento.
- Corretto il "vs" nella lista partite (la classe `vs` della testata lo trasformava in una griglia).

### v1.7
- **Chi ha segnato**: dal file `goals_<stagione>.csv` di Open Matchday (punteggio dopo ogni gol e marcatore) `goalsByMatch` e `withGoalSides` in `parse.ts` ricavano la squadra di ogni gol; `goal_min` diventa per esempio `"5a,22h,27h,62h"` (h casa, a ospite) e la nuova colonna `goal_by` tiene i marcatori separati da `|` (migrazione `20261127120000_ta_goal_sides.sql`; `ta_ingest` preferisce i minuti con la squadra, `ta_snapshot` pubblica `gb`). Si usano solo se tornano con il risultato finale; oggi complete per Bundesliga e 2. Bundesliga. Dove la fonte non dà la squadra, `goalTimes` (`stats/minutes.ts`) la ricava solo quando è certa: in un tempo in cui ha segnato una sola squadra (risultato all'intervallo e finale).
- **Linea dei gol** (`GoalTimeline`): gol della casa sopra la linea e dell'ospite sotto, nei colori delle due squadre; tabellino a due colonne con punteggio dopo ogni gol e marcatore; gol senza squadra in grigio, con una nota.
- **Forma**: le ultime 10 partite mostrano il punteggio nell'ordine casa–ospite (prima era dal punto di vista della squadra e sembrava invertito), con la squadra analizzata in grassetto.
- **Scontri diretti** (`stats/h2h.ts`): riepilogo degli ultimi precedenti (vittorie, pareggi, gol medi, Over 2,5, entrambe a segno, gol nel 1° tempo, precedenti con le squadre nello stesso campo) e, con almeno 4–5 precedenti e uno schema netto, un punto chiave.

### v1.7.1 · controllo delle percentuali
- **Ricalcolo indipendente** sui dati reali (Serie A, Premier League, Liga, stagioni 2021/22–2025/26, 5.700 partite): esiti, gol, Over/Under, GG, porta inviolata, primo e secondo tempo, punti in classifica e scontri diretti coincidono con l'app per ogni squadra, in totale, in casa e in trasferta.
- **Corretto**: nella tabella "Gol per tempo, squadra per squadra" del campionato, vista Totale, la riga "Media campionato" mostrava il doppio delle partite.
- **Taratura del modello** (`stats/poisson.ts`), misurata su 4.520 partite (stagioni 2022/23–2025/26, solo dati precedenti a ogni partita): l'1X2 era già ben tarato; Over/Under, GG e gol nel 1° tempo erano troppo estremi (Over 2,5 dato al 74% usciva il 63%, dato al 26% usciva il 37%) e non facevano meglio della media del campionato. Ora il totale dei gol attesi è avvicinato a metà strada verso la media del campionato (anche per i singoli tempi) e i risultati bassi hanno la correzione di Dixon-Coles (rho −0,1). Verifica sulle stagioni 2024/25–2025/26, non usate per regolare: tutte le fasce entro pochi punti dalla realtà e punteggio di Brier migliore della media del campionato su 1X2, Over 1,5/2,5/3,5 e 1° tempo; sul GG il modello resta pari alla media del campionato (nessun vantaggio).
- **Limiti della classifica** (invariati): a parità di punti si usano differenza reti e gol fatti, non gli scontri diretti; le penalizzazioni in punti non sono applicate.

### v1.7.2 · installazione
- **Installa l'app** (`ui/components/Install.tsx`): pulsante nella barra laterale e avviso nella pagina delle partite ("Non ora" lo nasconde per 30 giorni). Su Chrome, Edge e Samsung Internet apre la finestra di installazione del browser (evento `beforeinstallprompt`); su iPhone/iPad e Safari per Mac mostra i passaggi (Condividi → Aggiungi alla schermata Home; File → Aggiungi al Dock). Nascosto se l'app è già installata, se il browser non può installarla o nel file unico.
- Manifest con `id`, descrizione e categorie. Service worker: in cache solo la pagina dell'app, non le altre pagine pubblicate sullo stesso sito (cache `ta-shell-v2`).

### v1.7.3 · aggiornamenti
- **Giro notturno**: terzo aggiornamento automatico alle 00:30 UTC (01:30 italiane d'inverno), dopo le partite serali.
- **Dati con l'app aperta** (`watchFreshness` in `data/store.ts`): il manifest si ricontrolla quando l'app torna in primo piano e ogni 30 minuti mentre è visibile; si scarica solo se è cambiato. `fromNetwork` non ricostruisce più l'archivio se i dati in memoria sono già gli ultimi.
- **Nuova versione** (`ui/components/UpdateNotice.tsx`): con le stesse regole si confronta il file principale della pagina pubblicata con quello in uso; se è diverso compare l'avviso "Nuova versione disponibile · Aggiorna" (ricarica la pagina dopo averne rinfrescato la copia del browser). Non attivo nel file unico.

### v1.7.4 · numeri con la virgola
- Corretto: nei campi numerici del registro (quota, stake, commissione, quota di chiusura), nelle impostazioni del capitale e nella commissione del confronto con il mercato non si riuscivano a scrivere i decimali, perché il testo veniva convertito in numero a ogni tasto ("2," diventava "2"). Nuovo campo `DecimalInput` (`ui/components/common.tsx`): tiene il testo come scritto, accetta virgola o punto, tastiera numerica con separatore sul telefono.

### v1.8 · registro ordinato e control room
- **Registro trade** (`ui/pages/Trades.tsx`), nuovo ordine: azioni; striscia di oggi con semaforo del limite giornaliero (e invito alla pausa se l'ultimo trade è in perdita); trade da chiudere; filtri (periodi a pulsanti, con Oggi e Ieri; campionato, strategia, mercato, esito, lato, tipo e ricerca in un pannello); numeri chiave; elenco a pagine (20/50/100, `Pager` e `usePaged` in `components/common.tsx`) con i filtri attivi come etichette rimovibili; grafico del profitto; tabelle per strategia, mercato, campionato e lato con barra del risultato. Toccando una riga delle tabelle l'elenco mostra solo quei trade. Link `#/registro?giorno=aaaa-mm-gg` (e `lg`, `st`, `mk`) per arrivare già filtrati. Sul telefono ogni trade è una scheda (partita, mercato, quota e puntata; sotto esito, risultato e azioni).
- **Control room** (`sections/ControlRoom.tsx`, calcoli in `data/control.ts`, solo trade reali): oggi (semaforo, risultato, perdita ancora possibile, stake e capitale); andamento giornaliero (barre per giorno, 30/90 giorni o tutto; giorni in attivo, media, giorno migliore e peggiore); giorno per giorno a pagine con i segnali (oltre il limite, trade dopo una perdita, rischio alzato) e link al registro filtrato; disciplina (trade aperti subito dopo una perdita a confronto con gli altri, giorni oltre il limite, giorni con molti trade, serie); settimana/mese/anno; giorni della settimana; capitale (attuale, massimo, distanza dal massimo). L'ordine dei trade nella giornata usa il calcio d'inizio della partita collegata, altrimenti il momento di inserimento.

### v1.9 · statistiche più complete e vista a barre
- **Nuove statistiche** (`stats/team.ts`): Over 4,5, 5,5 e 6,5; segna almeno 2 gol, subisce almeno 2 gol; GG + Over 2,5; vince a porta inviolata; vince con 2+ gol di scarto; finite 0-0; GG nel 1° tempo; segna in entrambi i tempi; tiri totali; corner e gialli totali.
- **Elenco unico in gruppi** (`ui/sections/metrics.ts`: Risultati, Gol, Scala degli Over, Primo e secondo tempo, Gioco), usato da tabelle e vista a barre. Colori a soglia solo sulle voci intorno al 50% (sulle voci rare, come l'Over 5,5, sarebbero fuorvianti).
- **Indicatori** (`stats/indicators.ts`): forma relativa (punti a partita nelle ultime 8 contro tutto il periodo, come SoccerSTATS), quota dei tiri in porta (SoTR), indice di fortuna (PDO: gol sui tiri in porta + parate × 1000), serie in corso (risultati utili, vittorie, senza vincere, Over/Under 2,5, GG, a segno, porta inviolata, senza segnare).
- **Vista a barre** (`ui/sections/Compare.tsx`), scheda Statistiche della partita con "Grafico / Tabella": barre affiancate casa contro ospite per ogni voce, con la media del campionato come tacca e il lato migliore più acceso (nessun lato migliore per Over, GG e totali); scala degli Over a colonne verticali (0,5 → 6,5) con la media del campionato; segnali delle due squadre. Segnali anche nella pagina della squadra.
- v1.9.1: valori delle squadre tutti con lo stesso stile (il lato migliore è indicato solo dalla barra più accesa); la media del campionato è scritta sopra la stanghetta e, nella scala degli Over, sotto ogni soglia.

### v1.10 · saldo di partenza, obiettivi, passaggio di sessione
- **Saldo di partenza** (`components/BalanceForm.tsx`, `balanceTrades`/`currentBalance` in `data/trades.ts`): saldo e data facoltativa "conta i trade dal"; i trade precedenti restano nel registro e nelle statistiche ma non toccano il saldo. Si cambia dal registro ("Saldo e limiti" o il saldo nella striscia di oggi) e dalla control room. Stake consigliato e nuovo trade usano il saldo attuale.
- **Obiettivi** (`data/goals.ts`, `sections/Goals.tsx`, salvati in `ta_user_data` come `settings/goals`): risultato (settimana e mese in € o % del saldo a inizio periodo, con previsione a fine mese; traguardo di saldo), protezione (perdita massima del mese, calo massimo dal punto più alto), qualità del mese (trade vinti, rendimento, CLV; servono almeno 5 trade chiusi), disciplina del mese (massimo trade al giorno, nessun trade subito dopo una perdita, mai oltre il limite giornaliero). Proposta di partenza modificabile.
- **Nuove sessioni:** `CLAUDE.md` (istruzioni lette all'avvio), `docs/HANDOFF.md` (stato e prossimi passi), `tools/e2e/` (verifiche nel browser con dati inventati: `make_data.py`, `run-all.sh`).
- v1.10.1: trade aperto dall'analisi partita, cambiando lato (back/lay) il modulo usa la quota scritta per quel lato nel confronto con il mercato (`prices` di `TradeForm`); se manca lo dice. `DecimalInput` mostra subito i valori cambiati da fuori.

### v1.11 · Rigio, il gatto capitano
- **Assistente** (`app/src/assistant/`, caricato dopo l'apertura come pezzo di codice a parte, ~38 KB): il capitano della squadra, sempre sullo schermo. Nome in `name.ts` (provvisorio "Rigio"). Si trascina con dito o mouse (posizione ricordata sul dispositivo in frazioni dello schermo, `prefs.ts`), "pensa" mentre i dati si aggiornano e ogni tanto quando è fermo, si ferma quando la pagina non è visibile; rispetta "riduci movimento".
- **Movimento senza scivolate:** all'apertura (una volta per sessione) entra camminando dal fondo verso chi guarda (clip `enter` + ingrandimento in prospettiva, 3 s). Per spostarsi (giri, striscia) non scivola di lato: sparisce (0,2 s) e ricompare al nuovo posto camminando verso chi guarda (0,9 s), poi si ferma (`moveTo`, classi `m-enter`/`m-leave`/`m-arrive`).
- **Abiti per contesto:** maglia (partite, giri, benvenuto), felpa da analista (quando dice la sua), tuta da allenatore (registro e control room); oggi le tre usano le stesse clip del gatto in maglia.
- **Arte e animazioni** (`art.ts`, `Figure.tsx`): clip ricavate da un video **Canva** generato con il modello gratuito H3 Max (sfondo verde uniforme, telecamera che arretra con il personaggio): sfondo tolto fotogramma per fotogramma riconoscendo il verde (protetti i bordini verdi della maglia), **ombra vera** conservata come nero semitrasparente (pavimento pulito stimato intorno ai piedi), cornice comune a tutte le clip con normalizzazione graduale della misura (la camminata verso la telecamera si ripete senza scatti: ciclo di 17 fotogrammi), camminata accelerata del 40%. Formati: **WebM VP9 con trasparenza** (Chrome, Edge, Firefox, Android) e **WebP animata** per iPhone/Safari (`webmAlpha()`), circa 0,8 MB e 1,5 MB in tutto, scaricati solo quando servono e messi in cache dal service worker (`/assistente/*.webm|webp`, nomi con versione). Mentre una clip si carica resta la figura ferma della stessa cornice (`assistant/img/*.webp`, incorporata anche nel file unico, dove il manifest non si legge). Elenco in `public/assistente/manifest.json` (abito × azione: `idle`, `talk`, `walk`, `run`, `stop`, `think`, `enter`); le azioni senza clip (saluto, bandierina, cartellino, esultanza, volo) usano la figura ferma con un movimento CSS.
- **Pannello** "Ciao! Sono Rigio, il capitano.": il parere su questa scheda, giro di questa scheda, giro dell'app, rivedi tutti i giri, nascondi. Dal menu: "Mostra/Nascondi" e "Rivedi i tutorial".
- **Striscia da telecronaca** (`Strip.tsx`): etichetta verde "Il parere", gialla "Ultim'ora" (disciplina), blu "Dati nuovi"; resta 15 secondi con la linea dorata che si accorcia (ferma passandoci sopra); l'assistente si mette sul bordo della striscia. Messaggi automatici solo nei momenti chiave: proposta del giro alla prima visita, dati nuovi con l'app aperta, disciplina (una volta per stato al giorno).
- **Giri** (`tours.ts`, `TourRunner.tsx`): uno per ogni pagina e scheda (benvenuto, partite, 5 schede della partita, 8 del campionato, squadra, registro, area personale, stato dei dati), con pagina oscurata e riquadro illuminato, passi saltati se l'elemento non c'è, tastiera (Esc, frecce); l'assistente ricompare vicino all'elemento camminando verso chi guarda, alla fine esulta. Proposti una volta sola (stato nel browser); `data-tour` sugli elementi (`Card` ha la proprietà `tour`).
- **Il parere del capitano** (`notes.ts`, funzioni pure con test in `tests/notes.test.ts` che ricalcolano ogni numero): partite del giorno (differenza più grande tra modello e quote medie ≥ 5 punti, Over combinato più alto), partita per scheda (finita: esito e Over contro il modello di prima del fischio; statistiche: differenze nette dalla media nella stessa sede; tempi; classifica; forma e precedenti), campionato (stagione contro le precedenti, prima e distacco, forma, tempi), squadra (stagione contro storico, serie), disciplina (limite, pausa dopo una perdita, trade da chiudere, uscire come deciso). Il registro arriva da registro e control room tramite `publishTrades` (nessuna richiesta in più). Tono: dà del tu, frasi corte, mai promesse né inviti a puntare.
- **Risultati completi:** "Vedi tutte" sotto le ultime 10 (forma e precedenti) e sotto gli ultimi risultati della squadra; nel campionato "Risultati" e "Calendario" mostrano tutta la stagione a pagine.
- Verifiche nel browser: `tools/e2e/fulvio.js` (benvenuto, giro con riflettore e camminata, proposta del giro, trascinamento, striscia con il tempo, pannello, abiti, nascondi/mostra, risultati completi, telefono e computer).

### v1.12 · parere da solo e schedina
- **Il parere da solo:** se l'assistente non è nascosto, all'apertura di una scheda dice la sua senza essere toccato (dopo 1,9 s, al massimo due cose, "Tutto il parere" per le altre; resta 12 s). Una volta per scheda nella sessione (`sessionStorage` `ta.assistente.detto`, segnata da qualsiasi messaggio su quella scheda); la proposta del giro e il benvenuto hanno la precedenza. Interruttore nel pannello "Parere all'apertura: sì/no" (`prefs.auto`, `localStorage` `ta.fulvio.auto`). Verifica: `tools/e2e/parere.js`.
- **Schedina** (`#/schedina`, voce nel menu con il numero di scelte): le scelte si aggiungono dalla partita (tasto **+** in ogni riga della "Previsione statistica" e, sotto, 1X, X2, 12, Under 2,5, No Goal) con la probabilità del modello e, dove le fonti la danno (1X2 e Over/Under 2,5), la quota media e il margine del mercato; oppure a mano (descrizione, probabilità facoltativa, quota). Restano solo nel browser (`data/schedina.ts`, `localStorage` `ta.schedina`), non vanno sul server.
- **Il conto** (`stats/schedina.ts`, funzioni pure; `tests/schedina.test.ts` ricalcola tutto da zero, compresa la tabella dei risultati esatti): probabilità che entri tutta (prodotto per partite diverse; **scelte sulla stessa partita calcolate insieme** sommando i risultati esatti del modello, es. 1 + Over 2,5; se una è di un tempo solo si moltiplicano e si avvisa), "circa 1 volta su N", quota equa, quota della schedina e probabilità implicita, valore atteso per 1 € secondo il modello, quante partite si sbagliano (tutte giuste / salta per una / due o più), quanto si mangiano i margini dei bookmaker (1 − Π 1/(1+margine), solo se tutti noti), importo con vincita e ritorno medio secondo il modello.
- **Scelta per scelta:** quota equa, valore (p × quota − 1), frequenza in stagione (casa in casa e ospite fuori prima della partita, media delle due come nella lista partite) e **punto debole** (la scelta che, tolta, fa salire di più la probabilità, con il conto senza). Letture del capitano: punto debole, quote sotto l'equa, modello e statistiche in disaccordo (≥ 15 punti con almeno 8 partite), margini, valore atteso. Se la partita è finita: "uscita / non uscita". Tono: lettura del passato, mai un invito a giocare.
- Giro della pagina Schedina e passo "In schedina" nel giro della panoramica partita. Verifica: `tools/e2e/schedina.js` (conto ricalcolato nel browser con una tabella dei risultati esatti indipendente).

### v1.13 · tutti i mercati, schedina da bookmaker, grafica Telecronaca, Personalizza, agenti
- **Tutti i mercati** (`stats/markets.ts`, funzioni pure; `tests/markets.test.ts` ricalcola ogni probabilità in modo indipendente con formule chiuse o tabelle rifatte da zero): circa 150 giocate da bookmaker, **solo puntate a favore** (sui bookmaker non si banca), in quattro gruppi come nei palinsesti: *Principali* (1X2, doppia chance, Under/Over da 0,5 a 5,5, Goal/No Goal), *Gol* (multigol, somma gol, pari/dispari, Under/Over e multigol di casa e ospite), *Risultato* (risultato esatto 0-0…4-4 più "altro", vince a zero, handicap europeo casa −1 e +1), *Tempi* (esito, doppia chance, Under/Over, Goal/No Goal e risultato esatto del 1° tempo; esito, Under/Over e Goal/No Goal del 2° tempo; Parziale/Finale; tempo con più gol; gol in entrambi i tempi). Gli identificativi delle versioni precedenti (`1`, `o25`, `ht05`, `h2goal`…) restano uguali.
- **Da dove vengono i numeri** (il modello tarato non cambia): mercati sul finale dalla tabella dei risultati esatti del modello tarato (Dixon-Coles), la stessa di 1X2/Over/GG; mercati di un tempo dal modello per tempi (`forecastHalves`), lo stesso della sezione Tempi (senza risultati all'intervallo: 45% dei gol attesi nel 1° tempo e 55% nel 2°, come "Gol nel 1° tempo"); tempo con più gol e gol in entrambi i tempi dai due tempi indipendenti (coincidono con la sezione Tempi); Parziale/Finale e combo tra un tempo e il finale da una **tabella unica 1° tempo × 2° tempo** aggiustata con l'adattamento proporzionale iterativo finché dà esattamente il finale del modello tarato e il 1° tempo del modello per tempi (verificato nei test). Il 2° tempo della tabella unica può scostarsi di 1–3 punti dal modello per tempi: per prudenza una combo non supera mai la sua giocata meno probabile.
- **Pagina partita:** nuova sezione "Tutti i mercati" (`ui/sections/SchedinaAdd.tsx`, stile in `ui/markets.css`) con i quattro gruppi (il gruppo scelto resta come preferenza `mk.section`), tasti con probabilità e quota equa; sotto la Previsione statistica la riga della giocata in schedina ("In schedina" o "Combo") e i messaggi.
- **Schedina da bookmaker** (`data/schedina.ts`): **una riga per partita**; due o più giocate sulla stessa partita diventano una **combo** con una sola quota (la scrive chi gioca: la quota combo del bookmaker non è il prodotto); la compatibilità si decide con la logica delle giocate su tutti i risultati possibili, non con le probabilità (`compatible`, `implies` in `stats/markets.ts`): giocate che non possono uscire insieme (es. 1 e X) o già comprese nelle altre (1X quando c'è 1) vengono rifiutate con un messaggio, e una giocata nuova che rende inutile una già presente la sostituisce ("«1» sostituisce «1X»"); il messaggio compare vicino a dove si è toccato (in Tutti i mercati resta in vista in fondo allo schermo; se la Previsione è nascosta, la riga della schedina va in Tutti i mercati); al massimo 30 partite; la riga salva i gol attesi del modello (`mm`) al momento dell'aggiunta. Le schedine salvate con la 1.12 (una riga per giocata) vengono lette e unite per partita senza le giocate già comprese; se due giocate non possono uscire insieme restano due righe e la pagina avvisa (`clean`, `tests/schedina-data.test.ts`). Nella pagina: regola "una riga per partita, solo puntate a favore", giocate della combo togliibili una per una, "Quota combo", vincita fermata a 50.000 € (massimo indicato dai bookmaker italiani per schedina, da controllare nel regolamento di ciascuno; anche il valore atteso e le letture usano la quota che conta davvero per l'importo scritto), avvertenza 18+ e Telefono Verde dell'Istituto Superiore di Sanità 800 55 88 22. Statistiche di stagione anche per i nuovi mercati e per le combo (`legStats` su tutte le giocate insieme).
- **Agenti e comandi** (cartella `.claude/`, nel repository: solo istruzioni, nessun dato del proprietario): `agents/grafico.md`, `agents/controllo.md`, `agents/commerciale.md`, `agents/innovatore.md` si chiamano per nome in qualsiasi sessione ("fai controllare all'agente di controllo"); `skills/coach/SKILL.md` è il comando `/coach` (domande una alla volta per pensare novità, disciplina nel trading, vendita; mai inviti a giocare; Telefono Verde se servisse). L'innovatore gira anche da solo ogni lunedì alle 7:38 (attività programmata di Claude Code, sessione nuova, notifica sul telefono; si cambia o si ferma chiedendolo in una sessione). I rapporti di vendita e di ricerca restano fuori dal repository.
- Verifiche: `tools/e2e/schedina.js` rifatta (combo, giocata rifiutata, Tutti i mercati, conto ricalcolato nel browser da zero, quote con la virgola, togli una giocata dalla combo).
- **Grafica "Telecronaca"** (tema predefinito, `styles.css`): notte blu (#040915 come colore della barra del telefono), un solo accento giallo #ffd400, titoli in Barlow Condensed corsivo con etichetta inclinata, pannelli piatti con raggio ≤ 4 px, nessuna sfumatura; campo da calcio visto dall'alto disegnato a linee sottili sullo sfondo (`Stadium.tsx`); icone a linea in `ui/icons.tsx` al posto delle emoji. Gli altri temi restano; "Automatico" con il telefono scuro usa Telecronaca e una volta sola (`localStorage` `ta.look`) chi aveva Automatico o Notturna passa a Telecronaca. Testi delle barre: "la stanghetta è la media del campionato".
- **Personalizza** (`data/layout.ts`, `ui/components/layout.tsx`, `ui/pages/Settings.tsx`; `tests/layout.test.ts`): ogni sezione delle pagine partita (tutte le schede), campionato e squadra ha un identificativo fisso (`cid` sulla `Card`, elenco in `SECTIONS`; un test controlla che ogni `cid` sia usato davvero) e si nasconde con l'occhio barrato nell'intestazione (area di tocco 44 px), con "Annulla" per 6 secondi; in fondo alla pagina una riga "N sezioni nascoste · Mostra / Personalizza" (conta solo la scheda aperta), così nulla si perde. Pagina **Impostazioni** (`#/impostazioni`, voce nel menu): "Cosa vedere" con interruttori pagina per pagina e scheda per scheda, "Mostra tutto"; colonne della lista partite (1·X·2 solo computer, O2,5, GG); collegamenti a tema, preferiti e pannello del capitano. Si salva nel browser (`ta.layout`) e, con l'accesso, nell'account (`ta_user_data`, kind `settings`, key `layout`; vince la modifica più recente). I giri del capitano saltano i passi su sezioni nascoste; nuovo passo "Su misura" e giro della pagina Impostazioni. Nascondere non cambia numeri né calcoli. Verifica: `tools/e2e/personalizza.js` (app servita da un server locale, così la memoria del browser è quella vera).
- **Controllo prima di pubblicare** (agente di controllo): ricalcolo indipendente in Python di multigol, somma gol, pari, Over di squadra, handicap, vince a zero, 1° tempo, Parziale/Finale e combo su 8 casi di gol attesi (scarto massimo 0,003 punti). Corretti: testo della barra "Dove cadono i gol" illeggibile su Telecronaca, riquadri "Gol per tempo delle due squadre" che non si nascondevano, tasti + della Previsione tagliati a 360 px (intestazioni e nomi vanno a capo), messaggi di Tutti i mercati, giocate già comprese accettate in un ordine, "1 volta su Infinity" con probabilità 0, contrasto dei pallini della forma su Telecronaca, tasti da dito portati ad almeno 40 px; le verifiche di schedina e Personalizza ora girano sul tema predefinito.
- **Netlify (prova):** `netlify.toml` nella radice compila solo `app/` (test e build, pubblica `app/dist`); l'app non dipende dall'indirizzo, quindi gira uguale su GitHub Pages e su Netlify.

### v1.13.1 · quote che iniziano per 1
- **Correzione:** nei campi numerici (`DecimalInput`, `ui/components/common.tsx`) le quote che iniziano per 1 non si potevano scrivere una cifra alla volta: "1" da solo non è una quota valida (serve almeno 1,01), la schedina lo scartava e il campo si svuotava prima della virgola (da "1,45" restava "5"). Ora, mentre il campo è attivo, si vede sempre quello che si scrive; il valore si controlla e si mostra pulito quando si esce dal campo. Vale per tutti i campi con la virgola (schedina, registro, quote del mercato).
- Verifica: `tools/e2e/schedina.js` scrive le quote cifra per cifra come la tastiera del telefono (prima le incollava tutte insieme, per questo non se n'era accorta).

### v1.14 · le quote sono quelle inserite, l'app parla sportivo
- **Quote:** contano solo quelle che inserisce chi gioca. La schedina non riempie più la quota con la media delle fonti (prima succedeva per 1X2 e Over/Under 2,5): ogni giocata nuova, combo cambiata o giocata tolta dalla combo lascia il campo vuoto, con il segnaposto "inserisci". Alla lettura dei dati salvati (`clean`) le quote messe in automatico dalle versioni vecchie (riconoscibili perché hanno il margine del mercato) si tolgono; quelle scritte a mano restano. Tolta la funzione `marketOdds`, non più usata.
- **Riepilogo** (era "Il conto"): probabilità di vincita (con "circa 1 volta su N"), quota totale, quota equa, value colorato; puntata e vincita potenziale (fermata a 50.000 €); legenda "Vincente / Persa per 1 / Persa per 2+". Tolti "In media" e "Margini dei bookmaker". Un'avvertenza sola e corta in fondo: stime sul passato, 18+, Telefono Verde ISS 800 55 88 22.
- **Letture della schedina** (`readings`, `legReadings` in `stats/schedina.ts`): al massimo tre, con il numero davanti: value ("Value −8%: le tue quote pagano meno di quanto stimano i dati"), quote o probabilità mancanti, la partita più a rischio ("Più a rischio: … (40%). Senza, la probabilità di vincita sale dal 19% al 48%"). Tolte le letture per singola giocata: value e statistiche di stagione restano nei numeri della riga ("Quota equa", "Value", "Stagione").
- **Come parla l'app:** regole in [`docs/TONO.md`](TONO.md) (sportivo e professionale, pochi commenti, prima il numero, niente doppi sensi, "secondo i dati" invece di "secondo il modello", termini come value, stake, combo, multipla, trend). Messaggi della partita ("Combo: 1 + Over 2,5. Inserisci la quota della combo."), giro guidato della schedina e test aggiornati.
- Verifica: `tools/e2e/schedina.js` controlla che l'app non metta quote da sola, che una combo cambiata chieda di nuovo la quota e che sulla pagina non restino le frasi vecchie.
- **Testi del resto dell'app** riscritti con le stesse regole: Punti chiave ("1 (Burnley): stima 77%, mercato 61% (quota media 1,55). Back con value da quota 1,31 in su."), parere del capitano ("Probabilità 1X2: 1 77%, X 16%, 2 7%. Gol attesi 2,4–0,6."), avvisi della control room ("Limite di perdita raggiunto (−11,00 €)."), giri guidati e note delle pagine. Il riquadro "Previsione statistica (Poisson)" si chiama **"Probabilità stimate"** (stesso `cid`, le preferenze salvate restano valide); colonne del mercato Stima / Scarto / Value back / Value lay. Nuova funzione `pp` (`stats/insights.ts`) per le preposizioni davanti alle percentuali ("nell'80%", "dell'11%", "nello 0%") e singolari/plurali corretti, con test. Non toccati: etichette delle metriche (`metrics.ts`, altro codice le usa), pagina Stato dei dati, importazione, note dei trade già salvati; le quote nelle tabelle restano con il punto.

### v1.15 · Area creatore
- **Cos'è:** una pagina `#/creatore` per chi ha creato l'app, con abbonati, incassi, nuovi e persi, pagamenti falliti, prove in scadenza, conti del mese, pacchetti, canali e clienti. Oggi mostra **dati di prova** (scritto in cima alla pagina): i pagamenti veri arriveranno con il collegamento a un sistema di pagamento (Stripe), in tabelle `ta_*` da preparare.
- **Accesso:** tabella `ta_admins` (un utente per riga, RLS: ognuno vede solo la propria riga) e funzione `ta_is_admin()` (security definer, eseguibile solo da utenti con accesso). Migrazione `20261210120000_ta_admins.sql`. L'utente del proprietario è stato aggiunto a mano dal database: il suo identificativo non sta nel repository. Nell'app (`admin/access.ts`) la risposta si ricorda in `localStorage` (`ta.creator`); la voce di menu "Area creatore" compare solo se la risposta è sì. Senza accesso la pagina chiede di accedere; con un account qualsiasi dice "Pagina riservata al creatore dell'app.". La pagina vera (`ui/pages/Creator.tsx`, `ui/creator.css`) si carica a parte solo quando serve.
- **Definizioni** (`admin/metrics.ts`, con test in `tests/creator.test.ts`):
  - pagante nel giorno d: ha pagato almeno una volta (`paidFrom ≤ d`) e l'abbonamento non è finito (`d < endedAt`); in pausa e "da recuperare" contano come paganti;
  - nuovi del mese: primo pagamento nel mese; persi: erano paganti e l'abbonamento finisce nel mese. Vale sempre: inizio + nuovi − persi = fine;
  - incasso mensile ricorrente: somma dei prezzi mensili dei paganti (annuale ÷ 12), senza quelli in pausa;
  - disdette del mese: persi ÷ paganti a inizio mese;
  - prove: quelle finite nel mese e quante sono diventate paganti;
  - da gratuito a pagante: iscritti tra 14 e 103 giorni prima (circa gli ultimi 3 mesi, lasciando 2 settimane per decidere) che oggi pagano;
  - conti del mese: incassato, rimborsi, commissioni dei pagamenti, costi fissi, netto; contributi e tasse **stimati** con il regime forfettario (imponibile = coefficiente × incassi netti; contributi = aliquota × imponibile; imposta = aliquota × (imponibile − contributi)). Aliquota 5% o 15% e contributi (nessuno, Gestione Separata 24% o 26,07%) si scelgono nella pagina; i conti esatti li fa il commercialista;
  - pareggio: abbonati necessari per pagare i costi del mese = costi ÷ guadagno medio di un abbonato (incasso medio meno commissioni degli ultimi 90 giorni e tasse stimate), arrotondato per eccesso;
  - clienti: ogni cliente con il suo stato nel giorno scelto (pagante, in pausa, da recuperare, in prova, prova scaduta, disdetto, gratuito); in un mese passato non compaiono abbonamenti presi dopo.
- **Dati di prova** (`admin/demo.ts`): sempre uguali (generatore con seme fisso), 15 mesi fino a oggi, pacchetti generici "Base" e "Completo", email `@example.com`. Simulano estate più debole, ripresa a settembre, prove di 14 giorni, disdette, pause, pagamenti falliti e recuperati, qualche rimborso per recesso. I test controllano che i conti tornino (inizio + nuovi − persi = fine per ogni mese) e ricontano paganti e incasso ricorrente in modo indipendente.
- Verifica: `tools/e2e/creator.js` (telefono, `DESKTOP=1` computer, `ADMIN=0` account non autorizzato).

### v1.16 · Mappa dei campionati
- **Cos'è:** in fondo alla pagina Partite, la sezione **"Campionati sulla mappa"** (`ui/sections/LeagueMap.tsx`, `cid` `home.mappa`, nascondibile come le altre): i continenti con i paesi che hanno un campionato nell'app colorati. Si tocca un paese sulla mappa o il suo nome sotto (bottoni grandi, utili per i paesi piccoli sul telefono) e compaiono i suoi campionati come link; un secondo tocco chiude. Interruttore **Europa / Mondo** (ricordato in `localStorage`, `ta.mapView`); nella vista Mondo ci sono i nomi dei continenti.
- **Forme:** `app/src/data/geo/mappa.ts`, **generato** da `tools/geo-gen/gen.mjs` (`cd tools/geo-gen && npm install && node gen.mjs`), da non modificare a mano. Fonte Natural Earth v5.1.2, 1:50m "admin 0 map units" (dominio pubblico; le unità separano Inghilterra e Scozia). Lo script unisce i paesi per continente (Russia divisa agli Urali, 60° E), toglie l'Antartide, proietta con **Equal Earth** (larghezza del mondo 1000), semplifica con Douglas-Peucker, scarta le isole minuscole e scrive percorsi SVG con coordinate relative a un decimale. A parte la forma dei 20 paesi che hanno (o possono avere) un campionato, con i codici dell'app (ITA, ENG, GER…; solo la parte europea, niente territori d'oltremare). Peso: circa 56 KB (20 KB compressi), in un file a parte che si scarica solo quando si apre la pagina Partite; nel file unico è incorporato. La Champions League (UEFA) non ha un paese e non compare sulla mappa.
- Verifica: `tools/e2e/mappa.js <dist>` (sito e file unico, telefono e computer).

### v1.17 · Globo 3D dei campionati
- La mappa piatta della 1.16 diventa un **globo 3D** (richiesta del proprietario: "interattivo e accattivante"). Sezione "Campionati nel mondo" (stesso `cid` `home.mappa`, le preferenze restano valide).
- **Dettagli** (richiesta del proprietario: "realistico, non una mappa arrotondata"): confini di tutti i paesi (1:50m), laghi, fiumi principali, Groenlandia e Antartide come ghiaccio, stelle attorno, atmosfera con bordo luminoso, reticolo ogni 15°. Colori in `ui/sections/globePalettes.ts`: sui temi scuri tre stili (Neon, predefinito; Blu elettrico; Ologramma; si sceglie in Impostazioni), sui temi chiari uno stile da atlante.
- **Filtri per continente** sopra il globo, come etichette inclinate della telecronaca in una striscia che scorre: Tutti, Europa (con il numero di campionati), Asia, Africa, Nord e Sud America, Oceania. I continenti senza campionati hanno il lucchetto ("da sbloccare"): scelti, il globo ci gira sopra e un riquadro spiega che si accenderanno quando ci sarà un campionato. Turchia e Azerbaigian contano come Europa (UEFA).
- **Partite del giorno:** i paesi che giocano nel giorno scelto in Partite hanno una luce più forte e un'onda che si allarga; sui nomi e sui campionati c'è l'etichetta "N oggi" (o "domani", "ieri", "partite"). Conteggio in `todayCounts`.
- **Notte e giorno:** la parte della Terra senza Sole adesso è più scura, con il crepuscolo sfumato (15 calotte attorno al punto opposto al Sole, un grado di differenza). Posizione del Sole calcolata dall'ora (`subsolar` in `globe.ts`: declinazione ed equazione del tempo, verificata con equinozio e solstizi nei test), aggiornata una volta al minuto. `clipCap` chiude le calotte lungo il bordo del globo dalla parte giusta.
- **Stile del globo** in Impostazioni → Altre impostazioni (Neon, Blu elettrico, Ologramma; `ta.globeStyle`), cambia subito il globo aperto.
- **Zoom:** rotellina del mouse sul globo (al limite dello zoom la pagina torna a scorrere), due dita sul telefono, + e −, tastiera.
- **Come si usa:** il globo gira piano da solo (circa 6° al secondo; fermo con "riduci movimento" del telefono), col dito si gira a destra e sinistra (il trascinamento in verticale resta lo scorrimento della pagina: `touch-action: pan-y`), col mouse in tutte le direzioni, con le frecce da tastiera. Pulsanti + e − (44 px) per avvicinarsi, e un pulsante per tornare sull'Europa. Tocco su un paese colorato, sul globo o sul suo nome: il globo si gira verso di lui, si avvicina, si ferma e mostra i campionati. Sui paesi c'è una luce che pulsa piano.
- **Disegno** (`ui/sections/globe.ts` per i conti, `LeagueMap.tsx` per il canvas): proiezione ortografica senza librerie; gli anelli dietro il globo si tagliano sul bordo con archi (`clipRing`); il tocco usa `isPointInPath` sulle forme dell'ultimo fotogramma. Alone, mare con luce da in alto a sinistra, reticolo ogni 20°, ombra sul bordo. Colori dal tema (`--globe-*` in `styles.css`, versioni per i temi chiari). Il disegno si ferma quando il globo non è sullo schermo o l'app è in secondo piano.
- **Forme:** `tools/geo-gen/gen.mjs` ora scrive gradi (lon, lat) invece di coordinate già proiettate, aggiunge l'Antartide (più grezza), il centro e il continente di ogni paese, confini, laghi, fiumi e ghiacci. Circa 97 KB, 30 KB compressi, sempre in un file a parte.
- Test: `tests/mappa.test.ts` (forme, centri dei paesi, proiezione e suo inverso, taglio sul bordo). Verifica nel browser: `tools/e2e/mappa.js`.

### v1.18 · Globo: luci, stili nuovi, prima il continente
- Generatore (`tools/geo-gen/gen.mjs`): `LAND_DOTS` (maschera di bit in base64, un punto per grado di latitudine e circa uno per grado di longitudine all'equatore, `n = round(360·cos lat)` punti per riga, da −84° a 84°; decodifica in `decodeDots`) e `CITIES` (città di Natural Earth 50m con `scalerank ≤ 4`). `mappa.ts` passa a circa 115 KB, sempre in un file a parte sul sito.
- Disegno: luce dal punto in cui il Sole è allo zenit (`subsolar`), riflesso sul mare quando il Sole è sul lato visibile, bordo scurito, alone dell'atmosfera a più passate, bagliore (`shadowBlur`) sui paesi con campionati, luci delle città piene di notte e deboli di giorno (`cityDay`), punti agli incroci del reticolo (`gridDots`).
- Stili (`globePalettes.ts`): Neon, Blu elettrico, Ologramma più luminosi; nuovi Punti (terre fatte di punti) e Contorni (solo coste luminose, città, reticolo a punti).
- Prima il continente: senza continente scelto non c'è l'elenco dei paesi ma l'invito a sceglierlo; un tocco su un paese o su una terra apre il suo continente; i pulsanti dei paesi entrano con un'animazione a cascata (`lmap-pop`, spenta con "riduci movimento") e sul globo partono anelli dai paesi del continente (1,4 s). Il filtro "Tutti" non c'è più: un secondo tocco sul continente o "Torna sull'Europa" lo chiudono.
- Lucchetti al neon giallo fluo (`neonLock`) sul punto dell'etichetta di ogni continente senza campionati (Antartide esclusa), con sfarfallio leggero; toccarli apre il messaggio "da sbloccare".
- Verifiche: `tests/mappa.test.ts` (punti su terra e non in mare, decodifica, città), `tools/e2e/mappa.js` aggiornato al nuovo percorso.

### v1.19 · Globo in prospettiva
- `perspective(lon0, lat0, D)` in `globe.ts`: macchina fotografica a distanza D (raggi terrestri), normalizzata perché l'orizzonte (z = 1/D) sia il cerchio di raggio 1; stesso formato di `rotator`, quindi `clipRing`, i tocchi e il disegno non cambiano. `clipCap` usa il punto 3D dell'orizzonte (`rot.raw`, `rot.h`) per chiudere la notte dalla parte giusta.
- Zoom: il raggio del bordo sullo schermo cresce solo fino a 1,12 volte (`RMAX`), oltre ci si avvicina con la distanza (`camDist`, da 4,2 a circa 1,05): il centro cresce esattamente come lo zoom (test), i bordi restano curvi e l'atmosfera si vede negli angoli.
- Inerzia: rilasciato il trascinamento, il globo continua con la velocità del dito (massimo 0,4°/ms) e rallenta (tempo 420 ms); spenta con "riduci movimento".
- Paesi con campionato: riempimento al 20% (42% quello scelto) e contorno luminoso, al posto del giallo pieno con bagliore.
- Nomi dei paesi del continente aperto sul globo da zoom 1,5, senza sovrapposizioni (prima il paese scelto, poi chi gioca di più) e solo dentro il bordo.
- Meno puntini: città con `scalerank ≤ 2` (circa 190), luci di giorno all'8%, 70 stelle più tenui.

### v1.20 · Minuti dei gol da ESPN, tipi di competizione, Austria e Belgio
- **Perché:** Open Matchday perde spesso un gol nei minuti (Serie A: 78 partite complete su 141; leghe minori quasi nessuna) e l'app scarta le partite incomplete. Nuova fonte: API pubblica del sito ESPN (`site.api.espn.com/.../soccer/<slug>/scoreboard?dates=yyyymm`, senza chiave, uso personale: da rivedere prima di vendere), un file per mese con ogni gol (minuto, squadra anche per autogol, rigore, marcatore).
- `supabase/functions/ta-sync/espn.ts` (funzioni pure, test in `tests/espn.test.ts`): solo partite finite nei 90' (supplementari e rigori scartati), gol = risultato, recupero "45'+3'" = 48; abbinamento alle partite in archivio per data ±1 giorno, stesso risultato e nome simile (parole in comune o prefisso di 4+ lettere), mai in caso di parità.
- Edge Function: passo `espn` dopo Open Matchday a ogni giro (ultimi due mesi; tutta la stagione con `scope:'all'` o `{mode:'espn', league}`); scrittura con `ta_set_goals` (non tocca minuti già completi con squadra e marcatore, es. Bundesliga). `ta_ingest`: minuti completi non più sostituiti da minuti incompleti (`ta_goal_complete`).
- Copertura dopo la 1.20 (stagione 2026/27): 100% in Serie A, B, Premier, Championship, League One, Liga, Segunda, Ligue 1 e 2, Bundesliga 1 e 2, Eredivisie, Primeira, Champions, Austria; Danimarca 90%; Romania e Croazia senza (ESPN non le copre).
- `ta_leagues.kind` (`league`/`cup`/`europe`) e `espn_slug`; il tipo arriva all'app in `ta_reference_snapshot`. App: `data/competitions.ts` (`compKind`, `isLeague`, nomi brevi; ripiego sul codice per i dati vecchi) al posto dei controlli `!== "CL"`.
- Preparate e spente (`active = false`): Europa League, Conference League, Coppa Italia, FA Cup, Carabao Cup, Copa del Rey, Coupe de France, DFB-Pokal, KNVB Beker, Taça. Per accenderle servono: classifica e modello solo sui campionati (`isLeague`), pagina della coppa a turni, nomi delle squadre di serie minori.
- Accesi Belgio (`B1`) e Austria (`AUT`, football-data "new", Open Matchday, ESPN): storico dal 2021/22; nomi doppi del Belgio uniti con `ta_merge_team` (migrazione `ta_belgio_nomi`).
- Interfaccia: etichetta della competizione (grigio campionato, arancione coppa nazionale, blu coppa europea) e "Casa"/"Fuori" nelle ultime 10 e nei precedenti, con legenda; Minuti dei gol con filtro Tutte/In casa/In trasferta (solo colonne squadra), "N su M" partite e "Controlla le partite" (minuti tutti, alcuni o nessuno per ogni partita). Verifica: `tools/e2e/minuti.js`.

### v1.21 · Controllo generale
Revisione completa (calcoli, modello, registro, dati, sicurezza, privacy, grafica, testi). Test: `tests/v121.test.ts`.
- **Obiettivi e control room:** base = saldo alla data d'inizio del periodo; confronti ai centesimi; il limite raggiunto esattamente vale come limite; CLV sui soli trade con quota di chiusura; due trade alla stessa ora non sono "dopo una perdita".
- **Registro:** lettura a pagine (oltre 1000 trade), avviso se lo stesso trade è stato cambiato su un altro dispositivo (`TradeConflict`), errori accanto a Salva senza perdere quanto scritto, mercati non gestiti mai collegati in automatico, CSV protetto dalle formule.
- **Uscita dall'account:** solo da questo dispositivo, con scelta "Esci e cancella i dati da qui".
- **Scarto fra stima e mercato:** non si chiama più "value". Verifica con due conti indipendenti su circa 12.300 partite passate (stagioni non usate per tarare il modello): nell'1X2 il modello è molto meglio della media del campionato ma peggio delle quote di mercato (log loss 1,006 contro 0,972). Dove lo scarto era di almeno 5 punti, il modello stimava 41%, il mercato 31%, è successo il 30%: puntando alla quota media il risultato era −9,8% (Over/Under −7,8%). Lo scarto si mostra in grigio con la nota `GAP_NOTE`. **Il modello non è cambiato.**
- **Limiti noti del modello:** GG e "2° tempo con più gol" poco informativi; Serie B e Championship senza vantaggio dimostrato sulla media; squadre favorite un po' sottostimate; neopromosse in trasferta: Over sottostimato di circa 8 punti. Passare da 19 a 38 gare di memoria migliora 1X2 e gol: da fare solo con una taratura nuova.
- **Zone classifica** 2026/27 aggiornate (Olanda, Belgio, Austria).
- **Dati** (migrazione `ta_ingest_protezioni`): blocco per lega contro i doppioni, calendario con meno della metà delle partite rifiutato, rinvii di Open Matchday non riportati indietro, partite finite non riscritte dal file delle quote. `ta-sync`: errore se un file cambia formato; i file pubblicati sostituiti restano 24 ore. Provate su Postgres locale.
- **App:** se i file non sono cambiati l'archivio non si ricostruisce; d'estate resta la stagione finita finché la nuova non ha una partita giocata (`seasonFor`); globo a 30 disegni al secondo, fermo con "riduci movimento".
- **Sicurezza:** CSP con impronte (`scripts/csp.mjs`, anche nel file unico), stemmi solo da TheSportsDB, limite alle richieste di aggiornamento (migrazione `ta_limiti`), workflow con permessi minimi e azioni bloccate su una versione esatta, Vite aggiornato.
- **Uso dal telefono:** barra in basso (`.bnav` in `App.tsx`: Partite, Trade, Schedina, Personale, Altro = menu), nascosta mentre si scrive; ricompare con 0,4 s di ritardo, altrimenti copre il tasto Salva sotto il dito. `SectionJump` ("Vai a…") in Squadra e in Partita (Panoramica, Statistiche), costruito dalle sezioni presenti nella pagina. "Annulla" per 10 secondi dopo un esito cambiato dall'elenco. Verifica: `tools/e2e/uso.js`.
- **Grafici nuovi:** mappa dei risultati esatti (`ScoreMap.tsx`, stessa `matrix` del modello, 0…5+) e calendario mensile (`MonthCalendar.tsx`: risultato del giorno, limite superato, trade dopo una perdita). `ChartTips`: valori al tocco in tutti i grafici.
- **Salvataggi del trade:** in coda per ogni trade; le versioni scritte da questo dispositivo non sono un conflitto (rete lenta, risposta persa).
- **Su Supabase:** le migrazioni `ta_limiti` e `ta_ingest_protezioni` sono applicate dal 22 dicembre 2026; la Edge Function con le stesse protezioni è ancora da pubblicare (vedi HANDOFF).

### v1.22 · Capire la partita
- **Schede della partita** (`data/matchTabs.ts`, unico elenco): Sintesi, Mercati, Minuto per minuto, Statistiche, Gol e tempi, Forma e classifica. I vecchi indirizzi `?tab=panoramica` e `?tab=classifica` aprono la scheda giusta.
- **Minuto per minuto** (`stats/live.ts`): i gol attesi della vigilia sono distribuiti nei 90 minuti (curva da 2.307 partite di Open Matchday 2026/27; ripresa 55,5%, da 11.666 partite 2022/23–2025/26) e simulati minuto per minuto dal punteggio scelto. Al fischio d'inizio i numeri coincidono con quelli della vigilia (Dixon-Coles compreso): lo scarto si assorbe in proporzione al tempo che resta.
- **Effetto del punteggio:** chi è avanti segna × 0,87, chi insegue × 1,09. Regolato su 2022/23 e 2023/24, provato su 2024/25 e 2025/26 (5.803 partite, dall'intervallo al finale): senza, chi era dato al 75% vinceva il 69%; con la correzione, stima 75% e reale 72%. Log loss 1X2 da 0,832 a 0,829; Over 2,5 vicino al reale in quasi tutte le fasce, con scarti fino a 7 punti dove le partite sono centinaia. Agli altri minuti (15', 30', 60', 75', 85') lo stesso codice è provato su 6.013 partite 2026/27 di 48 campionati: 1X2 di solito entro 3–4 punti; "almeno un altro gol" e Over 2,5 più bassi del vero di 3–6 punti (in parte perché in quel campione i gol crescono durante la stagione e i recuperi del 1° tempo sono segnati dal 46'). Da rivedere con il modello 2.0. Chi va avanti da sfavorito nel 1° tempo vince più di quanto stimato (stima 51–54%, reale 57–60%).
- **Onda della partita:** altezza = gol attesi, forma = curva generale. Le squadre **non** hanno minuti propri: su 12.511 gol, pesare lo storico dei minuti di una squadra peggiora sempre la previsione rispetto alla curva generale. Le tacche dei gol segnati sono solo descrittive. (Tolta nella 1.23, al suo posto lo stadio.)
- **Come reagiscono** (`stats/reaction.ts`): esito dopo il primo gol fatto o subito e dall'intervallo al finale. Contano solo le partite in cui la fonte indica la squadra di ogni gol: ricavarla dal risultato falserebbe il conto. Ricalcolo indipendente in Python: 967 squadre su 967 uguali.

### v1.23 · Stadio 3D e piano di uscita
- **Stadio** (`ui/stadio/`, three.js 0.180.0, licenza MIT): sta in cima a Minuto per minuto al posto dell'onda. `towers.ts` calcola altezze e targhette (solo conti, provati nei test: gli stessi numeri della tabella); `scene.ts` è la scena; `stadium.ts` l'impianto; `people.ts` giocatori, arbitri, panchine; `Stadio.tsx` il componente. Tre viste: Esito (una tacca = 10 punti), Primo/Prossimo gol (parti impilate casa e ospite), Risultati (25 finali possibili dal punteggio scelto, una tacca = 5 punti).
- **Peso:** la scena è un file a parte (circa 150 KB compressi) caricato solo aprendo la scheda, poi in cache. Nel file unico è incorporata (`inlineDynamicImports`).
- **Batteria e memoria:** disegna solo quando si vede; 30 disegni al secondo quando nessuno tocca; se il telefono fatica riduce da sola nitidezza, pubblico e ombre; uscendo dalla scheda libera la scheda grafica. Con "riduci movimento" si ridisegna solo quando cambia qualcosa. "Spegni" la toglie e resta ricordato (`ta.stadio.on`). Senza WebGL c'è un messaggio e i numeri restano completi; se il telefono toglie la grafica compare "Riaccendi".
- **Prossimo gol** (`nextGoal` in `stats/live.ts`): finché il punteggio non cambia, la probabilità entro il minuto t è 1 − e^(−ritmo × minuti), riportata al totale di "almeno un altro gol". Provato prima di metterlo nell'app, stimato → successo. Su 6.013 partite 2026/27 di 48 campionati, dal via: entro 15' 28,6 → 29,9%; 30' 50,1 → 51,5%; 45' 67,0 → 66,4%; 60' 77,5 → 79,1%; 90' 90,3 → 92,0%; il minuto "una volta su due" è giusto nel 52,2%. Dall'intervallo: entro 60' 33,8 → 40,5%, 75' 55,7 → 61,4%, 90' 74,2 → 79,5% (in parte perché in quei dati i recuperi del 1° tempo sono segnati dal 46'). Dal 75': 43,6 → 48,1%. Su 5.803 partite 2024/25–2025/26 mai usate per regolare: entro 45' 69,8 → 71,5%, entro 90' 92,3 → 93,9%, dall'intervallo 76,9 → 79,8%. La divisione tra le due squadre è troppo netta agli estremi (82,6 → 71,3%). Il modello **non** è stato cambiato: lo scarto è scritto nella nota.
- **Piano di uscita** (`data/plan.ts`, campi `plan` e `kept` del trade, nessuna migrazione): quota obiettivo, quota stop, minuto massimo (0 = prima del via). `exitPL` dà il netto chiudendo tutto a quella quota: back s·(q/uscita − 1), lay s·(1 − q/uscita), commissione sul guadagno. Avvisa se una quota è dalla parte sbagliata. A trade chiuso (rimborsi esclusi) il registro chiede "Hai seguito il piano?"; se l'esito cambia o si annulla, la risposta si azzera. Nella Disciplina: rendimento con piano seguito, non seguito, senza piano. CSV: quattro colonne in fondo.
- **Leggibilità:** nei temi chiari verde, rosso e arancione dei testi più scuri (contrasto almeno 4,5 anche sulle etichette colorate); barre di "Come reagiscono" più scure sotto il testo bianco. Le barre di Confronto e Obiettivi si animano con `transform`.
- **`ta-sync`:** nel repository è tornato il codice già attivo su Supabase (risultato all'intervallo ricavato dai minuti ESPN, migrazione `ta_espn_intervallo`), riunito con le protezioni della 1.21.
- Verifiche: `tests/v123-stadio.test.ts`, `tests/v123-piano.test.ts`, `tools/e2e/capire.js`, `tools/e2e/piano.js`, `tools/e2e/run.js` (stadio sul sito con la CSP attiva).

### v1.24 · In diretta: entrare e uscire
- **Fonte:** tabellone pubblico di ESPN (`site.api.espn.com/.../soccer/<campionato>/scoreboard?dates=yyyymmdd`, senza chiave; uso personale, da rivedere prima di vendere). Dà stato, tempo e minuto (`displayClock`), punteggio, gol ed espulsioni con minuto e giocatore, tiri, tiri in porta, angoli, possesso, falli. Romania e Croazia non ci sono. Il tabellone ha anche le quote DraftKings (bookmaker americano): **non** usate.
- **Server:** modalità `live` di `ta-sync` (`syncLive`): partite con calcio d'inizio tra 4 ore fa e 15 minuti da ora, un tabellone per campionato e giorno (anche il giorno prima se il via è prima delle 8 UTC), abbinamento con orario entro 3 ore e nomi (`matchLive` in `espn.ts`), file `v1/live.json` con cache di 20 secondi. pg_cron `ta-live` ogni minuto chiama `ta_live_tick()`, che lavora solo se `ta_live_due()` trova una partita tra 150 minuti fa e 10 minuti da ora (migrazione `ta_live`, con indice su `kickoff`). Prima prova (27/12/2026): 6 partite su 6 riconosciute, 3 richieste, 1,7 secondi.
- **App:** `data/live.ts` legge il file ogni minuto, solo con la pagina in vista e la partita nella finestra (da 15 minuti prima a 4 ore dopo il via). In testa alla partita punteggio e minuto; la scheda "Minuto per minuto" diventa "In diretta" e apre la sezione `partita.diretta` (`ui/sections/LiveSignals.tsx`): eventi, avviso espulsione, statistiche, **Entrare adesso?** e **Uscire adesso?**. Il minuto per minuto segue la diretta finché non si cambia a mano ("Torna alla diretta").
- **Minuto per il modello** (`modelMinute`): recupero del 1° tempo e intervallo = 45, recupero del 2° = 90, supplementari = 90.
- **Conti** (`stats/signals.ts`, nessun parametro nuovo del modello): resa attesa per 1 € con commissione c, back p·(q − 1)·(1 − c) − (1 − p), lay (1 − p)·(1 − c) − p·(q − 1); quota di pareggio dove la resa è zero; per chiudere si punta s·q/quota di adesso dalla parte opposta (stesso netto di `exitPL`). Allarmi del piano: obiettivo e stop alla quota scritta, minuto massimo, gol ed espulsioni dopo l'ingresso (minuto d'ingresso = ora d'inserimento meno il via, con 15 minuti di intervallo tolti). Se scatta una regola del piano, l'app dice di seguire il piano anche se il modello dice altro.
- **Limiti scritti nell'app:** il modello non sa di espulsioni, tiri e cambi; sui gol può stare 3-6 punti sotto il vero (v1.22). Con un rosso compare un avviso. Le stime sono letture dei numeri, non previsioni certe.
- Verifiche: `tests/v124-diretta.test.ts` (lettura del tabellone, abbinamento, minuto, conti ricalcolati a mano, allarmi), `tools/e2e/diretta.js` (telefono e computer, con `live.json` simulato).

### v1.24.1 · Diretta più facile da trovare
- Nella lista partite, per le partite in corso, al posto dell'ora c'è il minuto (verde) e al posto di "vs" il punteggio (giallo); a fine partita "Fine" e il risultato. Una sola lettura del file per tutta l'app (`useLiveFile` in `data/live.ts`).
- Nella scheda "Minuto per minuto" di una partita da giocare, una riga spiega che la diretta compare lì dal fischio d'inizio (o che manca per Romania e Croazia).

### v1.25 · Strategie
- Pagina **Strategie** (`#/strategie`, voce nel menu): per ogni strategia cosa fai, quando è vincente o perdente, come si esce di solito e a cosa stare attenti, poi i numeri del passato. Glossario: back, lay, ROI, edge, hedge, quota di pareggio, pattern, commissione.
- Calcolo in `app/src/stats/strategies.ts` (test `app/tests/strategie.test.ts`). Ogni trade vale 1 di rischio (back: puntata 1; lay: responsabilità 1) ed è tenuto fino alla fine.
- **Prima del via** (Over 2,5, Under 2,5, lay X su Betfair, favorita in casa fino a 1,80, X nelle partite equilibrate): quote di chiusura dell'archivio; rendimento con margine d'errore (circa 95%), metà e metà, stagione per stagione, serie peggiore. Etichetta "Pochi dati" sotto 150 trade, "Può essere caso" se il rendimento sta dentro il margine.
- **In diretta** (lay X in parità al minuto scelto, Over 0,5 sullo 0-0, nessun altro gol): l'archivio non ha le quote live, quindi si mostra la percentuale vincente, la **quota di pareggio** (lay: 1 + p(1−c)/(1−p); back: 1 + (1−p)/(p(1−c))) con la forchetta, e il rendimento alla quota scritta da chi gioca. Minuti dei gol: circa 4.500 partite (stagione in corso, più Austria e Danimarca dal 2021).
- Filtri ricordati sul dispositivo: campionato, quota della favorita (chiusura 1 e 2), commissione dell'exchange.
- Ricalcolo indipendente in SQL sul database (27/12/2026, tutti i campionati): Over 2,5 −4,7% su 28.853 partite; Under 2,5 −7,1%; lay X Betfair −0,8% su 14.197 (con il 5%, a prezzo back: il lay reale è un po' peggio); favorita in casa −1,8% su 8.664; X equilibrate −3,0% su 8.476. Parità al 65': 1.375 partite su 4.485, finite non pari nel 50,5% (quota di pareggio del lay circa 1,97 con il 5%), almeno un gol dopo il 65' nel 60%.

### v1.25 · Partite simili (pagina partita)
- Scheda **Partite simili** (`?tab=simili`), tre sezioni nascondibili:
  - **Campionato, casa e trasferta:** 1, X, 2, segna l'una e l'altra, GG, Over 2,5, porta inviolata, sempre dal punto di vista della partita (1 = vince la casa). Colonne: il campionato con la stessa favorita (casa o ospite) e la stessa fascia di quota (fino a 1,49; 1,50–1,99; 2,00–2,49; da 2,50), la squadra di casa in casa, l'ospite in trasferta. Dal 2021 o solo la stagione. Solo partite giocate prima di questa.
  - **Gol fatti e subiti per fascia di minuti:** casa in casa e ospite in trasferta, partite con tutti i minuti e la squadra di ogni gol.
  - **Back e lay nelle partite simili** (`app/src/stats/similar.ts`): per 1, X, 2, Over e Under 2,5 percentuale uscita con margine, rendimento ripetendo il back (media bookmaker in chiusura) e il lay (Betfair in chiusura, dal 2024/25, con commissione), quota di pareggio e quota di oggi in verde se sta dalla parte giusta. Questo campionato o tutti.
- Fascia di quota dalle quote di chiusura, altrimenti dalle ultime medie (partite da giocare).
### v1.26 · Avvisi sulle partite
- Pagina `#/avvisi` (menu): strategie con condizioni sulla diretta (minuti, risultato anche rispetto alla favorita, gol, tiri, tiri in porta, corner, espulsioni, quota pre-partita della favorita, campionati), quattro modelli pronti, "Adesso in diretta" con le partite che le rispettano, ultimi avvisi mandati. Niente condizioni sulle quote in diretta: non le abbiamo.
- Il controllo è uno solo, `supabase/functions/ta-alerts/rules.ts`, usato dall'app e dal server. Statistica mancante = condizione non verificabile = niente avviso; partite senza quota non entrano nelle condizioni sulla favorita.
- Strategie salvate sul telefono e in `ta_user_data` (kind `alert`, key `rules`, al massimo 20); se il salvataggio sull'account non riesce resta il segno `ta.alerts.dirty` e alla prossima apertura va su la versione del telefono.
- Notifiche Web Push (anche con l'app chiusa; su iPhone solo con l'app sulla schermata Home): abbonamenti in `ta_push_subs` (RLS per utente), Edge Function `ta-alerts` chiamata da `ta_live_tick` ogni minuto di diretta (aspetta 25 secondi che ta-sync scriva `v1/live.json`), un avviso per strategia e partita (`ta_alerts_sent`, pulizia dopo 60 giorni). Cifratura aes128gcm e firma VAPID scritte con WebCrypto (`webpush.ts`), provate con una decifratura indipendente nei test. Chiave pubblica in `config.ts`, privata solo nel Vault (`ta_vapid_private`, letta dalla funzione `ta_vapid_private()` riservata a service_role; in alternativa il segreto `VAPID_PRIVATE`). `{mode:"test"}` con l'accesso manda una notifica di prova.

### v1.27 · Strategie tue
- Nella pagina Strategie, "Le tue strategie": **+ Nuova** o **Copia e modifica** sotto una strategia pronta. Regola (`Rule` in `app/src/stats/strategies.ts`): prima del via o in diretta al minuto 46–89, punteggio a quel minuto (qualsiasi, parità, 0-0, favorita avanti o sotto, casa o ospite avanti), favorita in casa/trasferta e quota da–a (chiusura), campionato, back o lay su 1, X, 2, favorita, sfavorita, Over/Under 0,5–4,5, almeno un altro gol, nessun altro gol.
- Rendimento con le quote di chiusura solo dove l'archivio le ha (1X2 back bookmaker, lay Betfair; Over/Under 2,5 back); per il resto percentuale vincente e quota di pareggio, come in diretta.
- "La tua stima (%)": probabilità scritta da chi gioca, mostrata accanto al passato con la sua quota di pareggio; non cambia i numeri misurati.
- Le 8 strategie pronte riscritte come regole danno gli stessi numeri (test `strategie.test.ts`).
- Salvate sul dispositivo (`ta.strat.mine`, massimo 30). In diretta, "Crea un avviso" apre `#/avvisi?nuova=…` con minuto, punteggio, quota massima della favorita e campionato.

## Cosa manca (prossime fasi)

- Scanner dei mercati, strategie e backtest, validazione cronologica.
- Sezione Temi con scelta dei colori: i colori sono già variabili CSS e ora si possono scegliere chiaro, scuro o automatico.
- Scanner dei mercati, giudizi 0–100, diario di prova, registro automatico delle previsioni, comparatore libero tra due squadre, forza degli avversari affrontati.
- Minuti dei gol: chi ha segnato c'è solo per Bundesliga e 2. Bundesliga (stagione in corso); la tabella `ta_goal_events` resta predisposta ma non usata.
- Champions League e HNL hanno solo la stagione in corso: Open Matchday non ha lo storico e football-data non le copre.

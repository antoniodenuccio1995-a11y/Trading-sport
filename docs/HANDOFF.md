# Passaggio di consegne · Trading Analytics

Aggiornato al 1° gennaio 2027, versione **1.42**. Da leggere all'inizio di una nuova sessione, insieme a [`CLAUDE.md`](../CLAUDE.md).

## Come ripartire (messaggio da incollare in una nuova sessione)

> Riprendiamo il progetto Trading Analytics (repository Trading-sport). Leggi `CLAUDE.md` e `docs/HANDOFF.md`, allinea il ramo con `main`, lancia i test e le verifiche nel browser (`bash tools/e2e/run-all.sh` su una cartella temporanea) e dimmi in breve a che punto siamo e cosa mi consigli di fare per primo. Rispondimi in italiano semplice.

## Dove sta tutto
- **Sito / app installabile:** https://antoniodenuccio1995-a11y.github.io/Trading-sport/ (si ripubblica da sola a ogni merge su `main`, workflow "Pubblica app").
- **Netlify (prova, dicembre 2026):** `netlify.toml` nella radice dice a Netlify di compilare solo `app/` (test e build, pubblica `app/dist`); collegando il repository in Netlify si ripubblica a ogni merge su `main`. L'app non dipende dall'indirizzo (percorsi relativi, rotte con `#/`, accesso con email e password), quindi funziona uguale su GitHub Pages e su Netlify; i dati locali (schedina, preferenze) sono per indirizzo e non passano da uno all'altro.
- **File unico** per il PC: si genera con `npm run build:file` (cartella `app/`) e si manda al proprietario a ogni versione.
- **Dati:** Supabase `cqfxjvrpspvycocvxghv` (tabelle e funzioni `ta_*`, Edge Function `ta-sync`, bucket pubblico `ta-data`, pg_cron tre volte al giorno). Campionati attivi: I1, I2, CL, E0, E1, E2, SP1, SP2, F1, F2, D1, D2, N1, P1, DNK, ROU, CRO, B1, AUT (1.20). Coppe preparate e spente in `ta_leagues` (kind `cup`/`europe`).
- **Documenti:** [ARCHITETTURA_v1.md](ARCHITETTURA_v1.md) (com'è fatto, una sezione per versione), [ROADMAP.md](ROADMAP.md) (fatto e prossimi passi), [VENDERE.md](VENDERE.md) (cosa serve per venderlo), [APP_SUL_TELEFONO.md](APP_SUL_TELEFONO.md).
- **Verifiche nel browser:** [tools/e2e](../tools/e2e/README.md), con dati inventati.

## Cosa fa l'app oggi (in breve)
- **Partite:** calendario, modello di Poisson tarato (1X2, Over/Under, GG, tempi), confronto con quote di mercato (Betfair/Betflag/bookmaker inserite a mano o medie da football-data), punti chiave, movimenti di quota, linea dei gol con chi ha segnato (Germania completa), scontri diretti, forma.
- **Statistiche:** tabelle in gruppi (Over fino a 6,5) e vista a barre casa contro ospite con la media del campionato, scala degli Over, segnali (forma relativa, SoTR, PDO, serie in corso); pagine squadra e campionato.
- **Tutti i mercati** (pagina partita): circa 150 giocate da bookmaker in quattro gruppi (principali, gol, risultato, tempi con Parziale/Finale) con probabilità del modello e quota equa; solo puntate a favore.
- **Schedina come sui bookmaker:** una riga per partita, più giocate sulla stessa partita = combo con una sola quota (scritta da chi gioca), giocate incompatibili rifiutate, massimo 30 partite e vincita fermata a 50.000 €; probabilità che entri tutta, quota equa contro offerta, valore e statistiche di stagione per riga, punto debole, margini; 18+ e Telefono Verde. Solo nel browser.
- **Trade → Operazioni** (ex Registro, solo con accesso): a pagine, filtri, tabelle cliccabili, chiusura parziale, CLV, grafico, esportazione CSV, saldo di partenza con data.
- **Trade → Andamento** (ex Area personale, 1.40): calendario, disciplina (revenge trade misurato), **obiettivi** (risultato, protezione, qualità, disciplina), saldo, giorno per giorno, settimana/mese/anno.
- **Vista semplice** (1.40): ogni pagina parte con i riquadri principali; gli altri stanno in fondo, in "Altri numeri", e "Vedi tutti i numeri" li accende ovunque (`data/layout.ts`, `SIMPLE_OFF`). Un riquadro nuovo va deciso: in partenza acceso o spento.
- **Grafica "Telecronaca"** (1.13, tema predefinito): notte blu, un solo accento giallo, etichette inclinate, pannelli piatti, campo disegnato a linee sullo sfondo, icone a linea; gli altri temi restano sceglibili.
- **Area creatore** (1.15): collegamento in Impostazioni → Account, visibile solo al proprietario dopo l'accesso (tabella `ta_admins`, funzione `ta_is_admin`). Numeri del mese, pareggio, cose da fare (pagamenti da recuperare, prove in scadenza), andamento, conti con tasse stimate, pacchetti, canali, clienti. Oggi con **dati di prova**; il passo dopo è collegare i pagamenti veri (Stripe) in tabelle `ta_*`.
- **Personalizza** (1.13): ogni sezione si nasconde dal suo occhio; pagina **Impostazioni → Cosa vedere** per rimetterle; riga in fondo alla pagina con le sezioni nascoste.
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
| 1.13 | (1.13.1: quote che iniziano per 1 di nuovo scrivibili) tutti i mercati da bookmaker; schedina una riga per partita con combo; grafica Telecronaca; sezioni nascondibili e pagina Impostazioni; agenti fissi e comando /coach |
| 1.14 | schedina con le sole quote inserite e riepilogo da bookmaker; testi di tutta l'app riscritti secondo `docs/TONO.md` |
| 1.15 | Area creatore (`#/creatore`) solo per il proprietario (tabella `ta_admins`): abbonati, incassi, nuovi e persi, pagamenti da recuperare, conti con tasse stimate, clienti; per ora con dati di prova |
| 1.16 | Mappa dei campionati in fondo alla pagina Partite (forme Natural Earth generate da `tools/geo-gen/gen.mjs`), vista Europa o Mondo, tocco su un paese per i suoi campionati |
| 1.17 | Globo 3D dei campionati al posto della mappa piatta: gira da solo, si gira col dito, zoom con rotellina e due dita, filtri per continente (quelli senza campionati da sbloccare), confini, laghi, fiumi, notte e giorno, paesi che giocano oggi in evidenza, tre stili di colore scelti in Impostazioni |
| 1.18 | Globo più "wow": luci e ombre col Sole vero, riflesso sul mare, bagliore sui paesi, luci delle città di notte, alone più luminoso; due stili nuovi (Punti, Contorni); prima si sceglie il continente e i suoi paesi si aprono con un'esplosione di luce; lucchetti al neon giallo sul globo per i continenti da sbloccare |
| 1.19 | Globo come una palla vera: vista in prospettiva (avvicinandosi il bordo resta curvo, non più una lente piatta), inerzia quando lo giri col dito, paesi accesi con contorno luminoso e riempimento leggero, nomi delle nazioni sul globo da vicino, meno puntini luminosi (solo le città più grandi, più tenui di giorno, meno stelle) |
| 1.20 | Minuti dei gol da ESPN (quasi tutti i campionati al 100%), Austria e Belgio, etichette campionato/coppa/Champions e Casa/Fuori, filtro casa/trasferta e controllo partita per partita nei minuti; coppe preparate nel database |
| 1.21 | Controllo generale: corretti obiettivi, registro, testi sulle quote (lo scarto dal mercato non è più chiamato value), dati e sicurezza; grafica rivista; barra in basso sul telefono, "Vai a…", "Annulla" dopo un esito; mappa dei risultati esatti e calendario mensile; uscita dall'account con cancellazione dei dati dal dispositivo |
| 1.22 | Capire la partita: scheda Sintesi e schede riordinate; probabilità minuto per minuto con quota equa; onda della partita; come reagiscono le squadre (primo gol, intervallo). Calcolo provato su 5.803 partite mai usate per regolarlo |
| 1.24 | In diretta: dati ESPN ogni minuto (`v1/live.json`, cron `ta-live`), quota equa adesso, "Entrare adesso?" e "Uscire adesso?" con il piano di uscita |
| 1.25 | Strategie: come funzionano 8 strategie e cosa è successo nel passato (rendimento con le quote di chiusura prima del via, quota di pareggio in diretta) |
| 1.26 | Avvisi (`#/avvisi`): strategie con condizioni sulla diretta e notifica sul telefono anche con l'app chiusa (Edge Function `ta-alerts`) |
| 1.28 | Diretta scritta a mano ("Segui a mano" / "Correggi a mano") per i campionati senza ESPN o quando ESPN è in ritardo; solo sul dispositivo, non arriva agli avvisi del server |
| 1.29 | Strategie tue nella pagina Strategie: nuove o copiate, con la tua stima e "Crea un avviso" |
| 1.30 | Strategie su questa partita (scheda "Partite simili"): quali si applicano, vincita/perdita con 10 € alla quota di oggi, passato nelle simili e con le due squadre (`stats/matchStrategies.ts`) |
| 1.31 | Quote di oggi: la più recente tra scaricata e scritta a mano, quota per quota (`data/currentOdds.ts`), in Sintesi e Partite simili |
| 1.32 | Value su stima e partite simili nella scheda Mercati; partite simili con più mercati (gol, tempi) |
| 1.33 | Filtri in percentuale sugli avvisi (probabilità del modello; il server le calcola con i gol attesi caricati dall'app, `ta-alerts` v2 con `model.ts`); strategie degli avvisi in Impostazioni, Avvisi solo partite segnalate; filtro sui numeri del passato di una strategia (`matchStrategies`, calcolato dall'app, elenco partite nella riga `xg`) |
| 1.34 | Quote Pinnacle come riferimento (`ps_*`, `pc_*`, `stats/pinnacle.ts`); football-data non le pubblica più da gennaio 2026, quindi solo storico |
| 1.35 | Riordino: barra in basso con Strategie, menu ☰, partite in corso in cima, Impostazioni in tre schede |
| 1.36 | "Entrare adesso?" con giudizio a tre livelli (margine 3 punti), barra delle quote e tabella di tutti i mercati; partite come questa nell'archivio (`stats/situation.ts`); distribuzione dei gol con periodo e fatti/subiti; minuti dei gol dal 2021/22; stima in diretta ritarata (`OPEN` 1,08, `LEADER` 0,90; script di taratura non nel repository, metodo in ARCHITETTURA) |
| 1.36.1 | Quote scritte in Mercati subito valide in Simili (evento `ta-quotes`), fascia anche dalla sola lay |
| 1.37 | Avvisi "Prima del via" (`stats/prematch.ts`): regole pre-partita con massimo al giorno e controllo sul passato salvato con la regola; strategie in diretta collegabili a una lista (`AlertRule.pre`, riga `xg` con `p`); `forecastFrom` + `preIndex` (stessa stima, 15 volte più veloce); `ta-alerts` v4 |
| 1.38 | Stima dalle quote di prima del via (`stats/implied.ts`), percentuali alte e basse (`stats/highlights.ts`), colore rispetto alla media (`tone`), uscita prima dell'entrata con apertura e chiusura del trade dalla diretta (`sections/LiveTrades.tsx`), freno (`brake`), commissione unica (`data/commission.ts`), storico della diretta (`ta_live_log`, cron `ta-live-log`) |
| 1.39 | Pro e contro per strategia (`stats/factors.ts`, `sections/ProCons.tsx`): statistiche provate su 26.678 partite, quota in pari e quando entrare sullo 0-0 |
| 1.40 | Vista semplice (`data/layout.ts`, `components/layout.tsx`), partita a 5 schede (`data/matchTabs.ts`), Sintesi con quota in pari e quota scritta (`stats/verdict.ts`), Trade unico, menu a 5 voci, Account in Impostazioni (`sections/Account.tsx`), campionato a 4 schede |
| 1.41 | "Entrare adesso?" per gruppi di mercati come sull'exchange (`sections/LiveMarket.tsx`, `stats/liveMarkets.ts`, tabelle `stats/liveTables.ts`), mercati del 1° tempo, modulo breve del trade; "Le tue strategie" in tre parti (`?tipo=passato|prima|diretta`) con creazione a tasti e risultato sul passato in tempo reale |
| 1.42 | Momentum in diretta (`sections/Momentum.tsx`, `stats/momentum.ts`, funzione `ta_live_series`), ultima quota scritta valida in entrata e in uscita (`data/liveOdds.ts`), quote scritte dopo il via fuori dalle analisi di prima (`data/currentOdds.ts`) |
| 1.43 | football-data fonte di riferimento per le partite finite (`ta_ingest`), orari invernali corretti, Pinnacle solo nel database, service worker che toglie i file delle versioni vecchie, prove del database in `tools/sql/run.sh` |
| 1.23 | Stadio 3D nella scheda Minuto per minuto al posto dell'onda: le torri sul campo sono le probabilità (esito, prossimo gol, risultati), con squadre che giocano, pubblico e tabellone; tabella "entro quando arriva il gol" provata su circa 11.800 partite. Piano di uscita dal trade: obiettivo, stop e minuto massimo con gli euro accanto, domanda "Hai seguito il piano?" a trade chiuso e confronto dei rendimenti nella control room. Etichette più leggibili nei temi chiari |

## Decisioni già prese dal proprietario
- **Verde = percentuale buona** (29 dicembre 2026): vuole vedere a colpo d'occhio, su tutte le statistiche, se un numero è alto o basso; e per ogni strategia (esempio: lay the draw) le statistiche che c'entrano, divise in pro e contro. La prima parte è nella 1.38, la seconda nella 1.39 ("Pro e contro", scheda Strategie della partita, con una riga nella Sintesi). Il 1° tempo era solo un esempio: vale per tutte le statistiche. Un verde va acceso solo se la prova sull'archivio lo giustifica.
- **Back azzurro, lay rosa** in tutta l'app (1° gennaio 2027, approvato): sono i colori degli exchange. Verde e rosso solo per buono e cattivo, vinto e perso.
- **Vista semplice** (29 dicembre 2026): ha chiesto un'app con meno passaggi e meno numeri nella prima schermata, senza perdere statistiche. Verde solo su percentuali alte: mai su una quota "migliore della stima". Il parere automatico di Rigio all'apertura delle schede resta, perché l'ha chiesto lui.
- **Stadio 3D** (dicembre 2026): approvato al posto dell'onda, che non gli diceva nulla. Sta **solo** nella scheda Stadio (minuto per minuto): quote, schedina e registro restano semplici. Non è ancora stato provato su un telefono vero: chiedere com'è andata.
- **Come parla l'app** (dicembre 2026): sportivo o professionale, pochi commenti, prima il numero ("La probabilità dell'Over 2,5 è del 58%"), niente frasi come "entra tutta", linguaggio anche per i più giovani. Regole e parole in [`docs/TONO.md`](TONO.md): ogni testo nuovo le segue.
- **Quote della schedina:** contano quelle inserite da chi gioca; l'app non le riempie mai da sola.
- Il registro trade resta accessibile solo con l'accesso (account Supabase).
- Gli stemmi restano finché l'app è per uso personale (per venderla vanno tolti o licenziati: vedi VENDERE.md).
- Vista a barre: resta l'evidenziazione del lato migliore (barra più chiara per chi va peggio). È stata preparata e **non** pubblicata una versione con un solo colore per squadra: se la chiede, basta togliere la classe `dim` in `app/src/ui/sections/Compare.tsx`. Nota: le voci "Vince con 2+ gol di scarto", "Vince a porta inviolata", "Segna/Subisce almeno 2 gol" non hanno l'evidenziazione (hanno `heat: null` in `metrics.ts`); il proprietario ha detto che va bene così.
- **Diretta (1.24):** fonte ESPN gratuita scelta come punto di partenza; le quote restano scritte a mano. Le fonti con chiave o a pagamento (The Odds API, API-Football) restano una decisione del proprietario. Le quote DraftKings che ESPN mette nel tabellone non sono usate.
- Play Store, quote automatiche: in roadmap, non ancora avviati.
- Valutazione di vendita in abbonamento: fatta (documenti privati, vedi sotto); per ora nessuna decisione di vendere.

## L'assistente (v1.11): cosa sapere
- **Personaggio:** gatto tigrato grigio con occhiali, capitano (maglia blu con il 9 e la fascia), immagine fatta dal proprietario con ChatGPT. Nome provvisorio **Rigio** (si cambia solo in `app/src/assistant/name.ts`; "Tigro" sconsigliato: è il nome italiano della tigre Disney di Winnie the Pooh). Prima c'era una volpe (Fulvio): scartata dal proprietario.
- **Animazioni:** vengono da video **Canva** (connettore Canva, modello gratuito **H3 Max**: quello avanzato è a pagamento e il proprietario non vuole pagare) su sfondo verde uniforme; lo sfondo si toglie fotogramma per fotogramma conservando l'**ombra vera** sotto i piedi; la camminata è accelerata del 40%. File in `app/public/assistente/` (WebM con trasparenza + WebP per iPhone/Safari) descritti in `manifest.json` (vedi il README lì). Per ogni nuovo video serve l'ok del proprietario; per scaricare servono gli host `www.canva.com` e `media.canva.com` (già aggiunti all'ambiente "Trading-sport").
- **Richieste del proprietario sul movimento:** camminata **verso chi guarda**, mai scivolare di lato con una camminata frontale (sembra "volare"); l'ombra deve esserci. Per questo gli spostamenti sullo schermo sono "sparisce e ricompare camminando verso di te" (`moveTo`), e all'apertura (una volta per sessione) entra camminando dal fondo.
- **Prossimi video proposti:** saluto, bandierina per i tutorial, esultanza; secondo abito (tuta con tablet, immagine del proprietario: va tolto il logo della marca sul tablet). Oggi maglia, felpa e tuta usano le stesse clip.
- Immagini di ChatGPT con lo sfondo a scacchi **disegnato** (non trasparente): si ritagliano riconoscendo la scacchiera (quadretti bianchi e grigi alternati), non con una soglia di colore (il pelo grigio somiglia ai quadretti).
- Per le verifiche nel browser: `localStorage` `ta.fulvio.quiet = true` spegne le proposte automatiche e il parere da solo (l'assistente resta visibile); `ta.fulvio.auto = false` spegne solo il parere da solo.

## Agenti e comandi (v1.13)
- In `.claude/agents/`: **grafico** (stile Telecronaca, regole), **controllo** (ricalcolo indipendente, revisione, verifiche nel browser; non scrive nel repository), **commerciale** (ricerche di mercato e regole dei bookmaker; i rapporti restano privati, mai nel repository), **innovatore** (nuove API, strumenti per analisti, personalizzazione; proposte con priorità). Si chiamano per nome in una sessione.
- `/coach` (`.claude/skills/coach/SKILL.md`): domande una alla volta per pensare novità, disciplina nel trading, vendita. Mai inviti a giocare; Telefono Verde se servisse; i trade del proprietario solo con il suo permesso.
- **Innovatore settimanale:** attività programmata di Claude Code ogni lunedì alle 7:38 (ora italiana), sessione nuova, notifica sul telefono. Gira nell'ambiente **"Ricerche innovatore Trading-sport"**: niente chiavi né connettori, solo il repository in lettura e una ventina di siti aperti (API del calcio, Betfair per sviluppatori, fbref, understat, Club Elo, GitHub, programmi di trading…); il resto arriva dalla ricerca web. Si cambia o si ferma chiedendolo in una sessione.
- **Figma:** il proprietario deve ancora collegarlo (claude.ai → Personalizza → Connettori, poi una sessione nuova); l'host `mcp.figma.com` è già permesso nell'ambiente "Trading-sport".

## Supabase
**Da applicare con l'ok del proprietario:** migrazione `20270101230000_ta_nomi_cambiati.sql`. Dal 20 dicembre 2026 Danimarca e Austria avevano 184 partite doppie (e 8 in Champions) perché Open Matchday ha cambiato i nomi delle squadre a stagione in corso. La migrazione unisce le 17 squadre, conserva una copia di prima in `ta_backup_nomi` e cambia `ta_ingest`: a campionato iniziato un nome mai visto da Open Matchday non crea più copie, ma una riga rossa in "Stato dei dati" con il nome da unire (`select public.ta_merge_team(<id nuova>, <id giusta>)`). Dopo averla applicata: `ta_call_sync` con `{"mode":"league","league":"DNK"}`, `AUT` e `CL`, poi `{"mode":"publish"}`.
Il 1° gennaio 2027 è stata applicata la migrazione `ta_live_series` (momentum, 1.42) e provata con le partite in corso: l'app riceve i numeri della partita, la tabella `ta_live_log` resta chiusa. L'avviso di Supabase "Public Can Execute SECURITY DEFINER Function" su `ta_live_series` è voluto.
**Da applicare con l'ok del proprietario (1.43):** migrazione `20270102100000_ta_fonte_riferimento.sql`, **dopo** `20270101230000_ta_nomi_cambiati.sql`. Poi un giro completo (`{"mode":"league","league":"…"}` per ogni campionato, o quello automatico) e `select public.ta_call_sync('{"mode":"publish","force":true}'::jsonb);`. Controllo: al giro successivo `updated` in `ta_sync_runs` deve essere vicino a zero.
Il 27 dicembre 2026 è stata pubblicata la Edge Function `ta-sync` versione 9 (codice del repository, con la modalità `live`) e applicata la migrazione `ta_live`. Il 28 dicembre 2026 è uscita la versione 10 (quote Pinnacle in `parse.ts`) con la migrazione `ta_pinnacle`. Prima di ripubblicarla controllare che la versione attiva sia ancora la 10 (`get_edge_function`).
Il 28 dicembre 2026 è stata pubblicata la Edge Function `ta-alerts` (versione 1, `verify_jwt: false`, file `index.ts`, `rules.ts`, `webpush.ts`) e applicata la migrazione `ta_alerts`: `ta_live_tick` ora chiama anche gli avvisi. Con la 1.41 `ta-alerts/model.ts` è stato rigenerato ma **non ripubblicato**: le funzioni che il server usa danno gli stessi numeri; andrà online con la prossima pubblicazione. Il 28 dicembre 2026 (1.36) è uscita `ta-alerts` versione 3: stessi file più `model.ts` rigenerato con la stima in diretta ritarata (va ripubblicata con tutti e quattro i file ogni volta che cambia `app/src/stats/live.ts`). Il 29 dicembre 2026 (1.37) è uscita la versione 4: `rules.ts` e `index.ts` con il collegamento alle liste "Prima del via" (`pre`, partite in `xg.p`). La chiave privata delle notifiche è nel Vault (`ta_vapid_private`); se si perde, generare una coppia nuova, aggiornare `VAPID_PUBLIC` in `config.ts` e in `ta-alerts`, e chi ha le notifiche attive deve riattivarle.

## Prossimi passi consigliati (in ordine)
0. **Dopo la 1.13:** **storico delle schedine** (salvate, esito a partite finite, attese del modello contro uscite); le prime tre idee dell'innovatore: **calcolatore di uscita** (quanto bancare per chiudere in pari o in verde; il conto c'è già in `app/src/data/plan.ts`, funzione `exitPL`), **orologio della quota** (come si muove la quota verso il calcio d'inizio), **filtri salvati** nella lista partite. Niente quote prese dai siti dei bookmaker (vietato dalle loro regole): medie delle fonti, quote scritte a mano, poi The Odds API (punto 2). Bonus multipla dei bookmaker: escluso finché non c'è un parere legale. Non usare il nome "Testa a testa" per i mercati (indicazione dell'agente commerciale).
1. **Freno al revenge trade** (7b in ROADMAP, proposto per la 1.24): pausa dopo una perdita e conferma oltre il limite. Il piano di uscita è fatto (1.23).
2. **Quote automatiche** (The Odds API, piano gratuito; serve la chiave del proprietario salvata come segreto).
3. **Scanner delle occasioni** (dipende dal punto 2).
4. **Backtest delle strategie** sullo storico dal 2021.
5. **Rating π** (verificarlo sullo storico prima di mostrarlo).
6. **Diretta, passi successivi:** avviso a ogni gol, diretta nella lista partite, espulsioni nel modello (prima verificarle sullo storico).

## Problemi noti e limiti
- **Classifica:** a parità di punti non usa gli scontri diretti; penalizzazioni in punti non gestite (es. Juventus 2022/23).
- **Modello:** sul GG non fa meglio della media del campionato; nell'1X2 il mercato è più preciso del modello, quindi lo scarto non è un vantaggio (numeri in ARCHITETTURA, v1.21).
- **Minuto per minuto (1.22, ritarato nella 1.36):** non conosce espulsioni e andamento della partita; sui gol ora sbaglia di solito di meno di un punto, ma nel 2026/27 (si segna di più) è basso di 1–3 punti (vedi ARCHITETTURA, v1.36).
- **Rinvii oltre 10 giorni** nei campionati dove le squadre si incontrano più volte: la partita prende un numero nuovo e un trade collegato perde il collegamento.
- **Fonti gratuite:** risultati con 1–3 giorni di ritardo; Open Matchday è "uso non commerciale"; minuti dei gol da ESPN (1.20, stagioni passate dalla 1.36) completi quasi ovunque dal 2021/22, tranne Romania e Croazia; ESPN è un'API pubblica non ufficiale: va bene per uso personale, da rivedere prima di vendere.
- **Orari di Open Matchday:** il calendario è sempre in UTC+1, i risultati di molti campionati sono in ora inglese. Dalla 1.43 `ta_ingest` lo corregge; per un campionato nuovo confrontare prima i due file. Gli orari delle partite lontane sono spesso provvisori (anche 00:00).
- **Edge Function appena pubblicata:** se due `ta_call_sync` partono insieme, la prima può rispondere 401; basta ripeterla.
- **"Trade dopo una perdita"** (control room, obiettivi): l'ordine nella giornata usa il calcio d'inizio della partita collegata, altrimenti il momento in cui il trade è stato inserito.
- **Ambiente cloud:** il container non raggiunge `*.supabase.co` né `*.github.io`; GitHub solo con `gh api` REST; gli agenti in background possono fermarsi per i limiti di utilizzo.

## Materiale privato (non nel repository, che è pubblico)
- Valutazione di vendita in abbonamento (riassunto `00-VALUTAZIONE.md` e rapporti 01–04: mercato, costi, legale, prodotto): consegnata al proprietario come file zip il 1° dicembre 2026. Se servisse in una nuova sessione, va chiesta a lui.
- Business plan (costi, Partita IVA, INPS, pareggio, proiezione a 24 mesi, calcolatore): consegnato al proprietario come file HTML il 10 dicembre 2026. Se servisse in una nuova sessione, va chiesto a lui. La "room del creatore" chiesta dopo è diventata l'Area creatore della 1.15.
- Piano di marcia (fasi fino al lancio, regole sulla pubblicità, sponsorizzate, campionati e novità): consegnato al proprietario come file HTML il 10 dicembre 2026. Anche questo resta privato: se servisse, va chiesto a lui.
- Token di sincronizzazione: è nel Vault di Supabase (`ta_sync_token`); non serve conoscerlo, `ta_call_sync` lo legge da solo.

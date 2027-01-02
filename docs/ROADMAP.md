# Roadmap · Trading Analytics

Aggiornata al 2 gennaio 2027 (versione 1.51). Ordine = priorità proposta; si cambia in qualsiasi momento.

## Fatto

| Versione | Cosa |
|---|---|
| 1.0 | Dati su Supabase con aggiornamento automatico due volte al giorno, app veloce (apertura in meno di mezzo secondo), funziona anche offline |
| 1.1 | Classifica nel tempo, gol per tempo, Poisson anche per tempo, confronto con la media della lega, confronto quote di mercato e modello |
| 1.2 | Zone di classifica, storico a piramide con promozioni e retrocessioni, confronti con lo storico |
| 1.3 | Registro trade (con accesso), stemmi, pulsante "Aggiorna", grafici leggibili da telefono |
| 1.3.1 | Filtri del registro ricordati sul dispositivo, curva per strategia, calo massimo |
| 1.4 | Chiusura parziale dei trade, righe partite "Casa vs Ospite", 2. Bundesliga |
| 1.5 | Temi a tema calcio (Notturna, Diurna, Azzurri, Classica) con il campo sullo sfondo, minuti dei gol, punti chiave della partita |
| 1.6 | Profilo a esagono delle squadre, grafici a ciambella, movimenti di quota (apertura → chiusura, storico delle rilevazioni, studio "quando la quota si muove") |
| 1.7 | Chi ha segnato e punteggio dopo ogni gol nella linea dei gol (Germania completa, altri campionati quando è certo), forma con punteggi casa–ospite, riepilogo degli scontri diretti |
| 1.7.1 | Controllo di tutte le percentuali sui dati reali; modello tarato per Over/Under, GG e 1° tempo |
| 1.7.2 | Pulsante "Installa l'app" (Android, computer, iPhone con i passaggi) |
| 1.7.3 | Terzo aggiornamento automatico di notte; dati nuovi e avviso di nuova versione anche con l'app aperta |
| 1.7.4 | Corretti i decimali (virgola) nei campi del registro trade e delle impostazioni |
| 1.8 | Registro a pagine con filtri sempre visibili e tabelle cliccabili; control room nell'Area personale (oggi, andamento giornaliero, disciplina, capitale) |
| 1.9 | Statistiche in gruppi con Over fino a 6,5 e nuove voci; vista a barre casa contro ospite, scala degli Over, segnali (forma relativa, SoTR, PDO, serie in corso) |
| 1.10 | Saldo di partenza con data; obiettivi nella control room (risultato, protezione, qualità, disciplina); istruzioni e verifiche per le nuove sessioni |
| 1.11 | Rigio, il gatto capitano: assistente animato (camminata vera con ombra, ricavata da video di Canva), entra in campo all'apertura, si trascina, propone il giro di ogni scheda e dice la sua con la striscia da telecronaca; risultati e calendario completi |
| 1.12 | Il capitano dice la sua da solo all'apertura di una scheda (si può spegnere); calcolatore di schedine: probabilità che entri tutta secondo il modello, quota equa contro quota offerta, valore e statistiche di stagione per scelta, punto debole, peso dei margini |
| 1.13 | Tutti i mercati da bookmaker sulla pagina partita (circa 150 giocate: principali, gol, risultato, tempi, Parziale/Finale) con probabilità e quota equa; schedina come sui bookmaker (una riga per partita, combo con una quota, solo puntate a favore, limiti usuali); nuova grafica "Telecronaca" (notte blu, accento giallo, pannelli piatti, campo a linee, icone a linea); sezioni nascondibili e pagina Impostazioni "Cosa vedere"; agenti fissi (grafico, controllo, commerciale, innovatore settimanale) e comando /coach |
| 1.13.1 | Le quote che iniziano per 1 (1,37, 1,45…) si scrivono di nuovo cifra per cifra: prima il campo si svuotava |
| 1.14 | Nella schedina contano le quote inserite (l'app non le riempie più da sola); riepilogo da bookmaker (probabilità di vincita, quota totale, value, vincita potenziale); testi di tutta l'app più corti, sportivi e professionali (docs/TONO.md) |
| 1.15 | Area creatore, visibile solo al proprietario: abbonati, incasso ricorrente, nuovi e persi, disdette, prove, pareggio, pagamenti da recuperare, conti del mese con tasse stimate, pacchetti, canali, clienti con scheda. Per ora con dati di prova |
| 1.16 | Mappa dei campionati nella pagina Partite: continenti disegnati dai dati pubblici Natural Earth, paesi con campionato colorati, tocco su un paese per aprire i suoi campionati, vista Europa o Mondo |
| 1.17 | Globo 3D dei campionati al posto della mappa piatta: gira da solo, si gira col dito, zoom con rotellina e due dita, filtri per continente (quelli senza campionati da sbloccare), confini, laghi, fiumi, notte e giorno, paesi che giocano oggi in evidenza, tre stili di colore scelti in Impostazioni |
| 1.18 | Globo più "wow": luci e ombre col Sole vero, riflesso sul mare, bagliore sui paesi, luci delle città di notte, alone più luminoso; due stili nuovi (Punti, Contorni); prima si sceglie il continente e i suoi paesi si aprono con un'esplosione di luce; lucchetti al neon giallo sul globo per i continenti da sbloccare |
| 1.19 | Globo come una palla vera: vista in prospettiva (avvicinandosi il bordo resta curvo, non più una lente piatta), inerzia quando lo giri col dito, paesi accesi con contorno luminoso e riempimento leggero, nomi delle nazioni sul globo da vicino, meno puntini luminosi (solo le città più grandi, più tenui di giorno, meno stelle) |
| 1.20 | Minuti dei gol completi da ESPN (Serie A da 78 a 141 partite su 141, quasi tutti i campionati al 100%), Austria e Belgio, etichette campionato / coppa nazionale / coppa europea e casa/trasferta nella forma, filtro casa/trasferta e controllo partita per partita nei minuti dei gol; coppe nazionali ed europee preparate nel database |
| 1.21 | Controllo generale: corretti obiettivi, registro, testi sulle quote (lo scarto dal mercato non è più chiamato value), dati e sicurezza; grafica rivista; barra in basso sul telefono, "Vai a…", "Annulla" dopo un esito; mappa dei risultati esatti e calendario mensile; uscita dall'account con cancellazione dei dati dal dispositivo |
| 1.22 | Capire la partita: scheda Sintesi e schede riordinate; probabilità minuto per minuto con quota equa; onda della partita; come reagiscono le squadre (primo gol, intervallo). Calcolo provato su 5.803 partite mai usate per regolarlo |
| 1.23 | Stadio 3D nella scheda Minuto per minuto al posto dell'onda: le torri sul campo sono le probabilità (esito, prossimo gol, risultati), con squadre che giocano, pubblico e tabellone; tabella "entro quando arriva il gol" provata su circa 11.800 partite. Piano di uscita dal trade: obiettivo, stop e minuto massimo con gli euro accanto, domanda "Hai seguito il piano?" a trade chiuso e confronto dei rendimenti nella control room. Etichette più leggibili nei temi chiari |
| 1.24 | In diretta: punteggio, minuto, gol, espulsioni e statistiche da ESPN ogni minuto (gratis, solo quando si gioca); quota equa adesso, "Entrare adesso?" con la quota dell'exchange e la commissione, "Uscire adesso?" per i trade aperti con quanto bancare, euro su tutti gli esiti e avvisi del piano (obiettivo, stop, minuto, gol o rosso dopo l'ingresso) |
| 1.24.1 | Diretta nella lista partite (minuto e punteggio al posto di ora e "vs") e riga che spiega dove compare la diretta prima del via |
| 1.25 | Pagina Strategie: spiegazione semplice di 8 strategie (prima del via e in diretta, compreso il lay del pareggio al 65'), rendimento storico con le quote di chiusura, quota di pareggio per quelle in diretta, filtri per campionato e quota della favorita, etichette "Pochi dati" e "Può essere caso"; nella pagina partita la scheda Partite simili (campionato nella stessa fascia di quota, casa in casa, ospite in trasferta; gol per fascia di minuti; back e lay con quota di pareggio) |
| 1.26 | Avvisi: strategie con condizioni sulla diretta (minuti, risultato, favorita, gol, tiri, corner, espulsioni, campionati), modelli pronti, partite che le rispettano adesso e notifica sul telefono anche con l'app chiusa, una volta per strategia e partita |
| 1.28 | Diretta scritta a mano: "Segui a mano" dove ESPN non arriva (Romania, Croazia) e "Correggi a mano" quando è in ritardo; minuto che corre da solo, gol ed espulsioni con + e −, statistiche facoltative; le stime e il minuto per minuto seguono i dati scritti, salvati solo sul dispositivo |
| 1.29 | Strategie tue: nuove o copiate da quelle pronte, con minuto, punteggio, quota della favorita, campionato e giocata; la tua stima accanto ai numeri del passato; "Crea un avviso" verso la pagina Avvisi |
| 1.30 | Strategie su questa partita: nella scheda "Partite simili", quali strategie (pronte e tue) si applicano, vincita e perdita con 10 € alla quota di oggi, rendimento atteso con margine, e rendimento passato nelle partite simili, con la squadra di casa in casa e con l'ospite in trasferta |
| 1.31 | Quote di oggi: quota per quota vale la più recente tra scaricata e scritta da te; la usano Sintesi, Partite simili e Strategie su questa partita, con fonte e ora; tabella back e lay con parole più semplici |
| 1.32 | Mercati: value anche con le partite simili e segno "d'accordo"; quota più recente anche nella scheda Mercati; partite simili con Over/Under 0,5–3,5, Goal/No goal, 1° e 2° tempo, raggruppati |
| 1.33 | Avvisi con filtri in percentuale sulle probabilità del modello in diretta (altro gol, Over, entrambe segnano, 1X2, favorita, prossimo gol) e sui numeri del passato di una strategia (% vincenti, rendimento, partite simili o squadre), anche nelle notifiche; strategie degli avvisi spostate in Impostazioni, pagina Avvisi solo con le partite segnalate |
| 1.34 | Quote Pinnacle salvate come prezzo di riferimento (apertura e chiusura, 1X2 e Over/Under 2,5) e probabilità senza margine per l'app; storico dal 2021/22 fino a quando la fonte le ha pubblicate (fine 2025 – gennaio 2026) |
| 1.34.1 | Scheda Mercati sul computer stretto (circa 800 px): le due caselle back e lay di nuovo allineate quando sotto c'è la quota più recente |
| 1.35 | Riordino: Strategie nella barra in basso e menu ☰ in alto; partite in corso in cima alla pagina Partite; partita in corso che si apre su "In diretta"; Impostazioni in tre schede con le tue strategie (da provare sul passato e con avviso); meno scritte e spiegazioni più semplici |
| 1.36 | "Entrare adesso?" più chiaro sul telefono (di valore / al limite / non di valore, barra delle quote, da che quota conviene per tutti i mercati); "Partite come questa, adesso": come sono finite le partite dell'archivio con lo stesso punteggio allo stesso minuto; distribuzione dei gol fatti e subiti per quarto d'ora con periodo a scelta; minuti dei gol dal 2021/22; stima in diretta ritarata su 30.000 partite ("almeno un altro gol" non è più bassa di 2–3 punti) |
| 1.36.1 | Le quote 1 e 2 scritte in Mercati valgono subito anche in "Partite simili" (prima serviva ricaricare la pagina); basta anche la sola quota lay; collegamento "Scrivile in Mercati" quando mancano |
| 1.37 | Avvisi "Prima del via": le partite di oggi e domani che rispettano le tue soglie sui numeri della vigilia (es. gol nel 1° tempo almeno 75%), con un massimo di partite al giorno e il controllo sul passato (quante volte è uscito davvero); una strategia in diretta può guardare solo le partite di una lista |
| 1.38 | Percentuali alte in verde e basse in rosso (lista partite, "Da seguire", In breve, Mercati, Gol e tempi) con la stima presa dalle quote di prima del via; tabelle colorate rispetto alla media del campionato; in diretta prima "Uscire adesso?", "Apri il trade" e chiusura registrata da lì, trade aperti in cima a Partite; "Meglio della stima" non è più un segnale verde per entrare; freno dopo una perdita; commissione unica; statistiche della diretta salvate ogni 5 minuti |
| 1.39 | "Pro e contro" nella pagina partita (scheda "Strategie", ex "Partite simili", con una riga nella Sintesi): scegli la strategia (lay the draw, Over, Under, Goal, gol nel 1° tempo, favorita in casa, pareggio, tre in diretta) e vedi solo le statistiche che c'entrano, divise in pro, contro, nella media e contano poco, con quante volte è riuscita con un dato così; quota in pari, quota di oggi e "Quando entrare" minuto per minuto sullo 0-0 |
| 1.40 | Vista semplice: pochi numeri nella prima schermata e "Vedi tutti i numeri"; partita da 7 a 5 schede; Sintesi con tre numeri, quota per andare in pari e campo per la quota dell'exchange; Registro e Area personale riuniti in "Trade" (Operazioni e Andamento); menu a 5 voci, Avvisi dentro Strategie, Account in Impostazioni; campionati richiudibili nella pagina Partite |
| 1.41 | In diretta: mercati divisi come sull'exchange (esito, gol, GG / NG, 1° tempo, 2° tempo) e per quello scelto come è cambiata la stima dal via, pro e contro con il punteggio di adesso, cosa succede da qui in poi, quota in pari e trade da aprire con un modulo breve; "Le tue strategie" un tipo per volta, creazione con i tasti e risultato sul passato mentre si sceglie |
| 1.41.1 | Registro: etichette back e lay azzurre e rosa, come in diretta e sugli exchange |
| 1.42 | Momentum in diretta: chi sta spingendo, con tiri, tiri in porta e angoli ogni 5 minuti (grafico, fuori dalla stima); in diretta vale l'ultima quota scritta, in entrata e in uscita; le quote scritte dopo il via non toccano più le analisi di prima |
| 1.43 | Orari giusti nelle partite finite (erano un'ora indietro d'inverno in 11 campionati); i dati si riscaricano solo quando c'è una novità e pesano un quarto in meno; il telefono non conserva più i file delle versioni vecchie |
| 1.44 | Copia dei tuoi dati: un file con tutto (trade, quote, strategie, impostazioni) e il ripristino, che mostra cosa cambia prima di scrivere e non cancella niente; database: a ogni ruolo solo i permessi che servono, tetto a dispositivi e dati per account |
| server, 2 gennaio 2027 | Notifica sul telefono del proprietario quando i dati si rompono (fonte ferma, nomi cambiati, partite doppie, risultati, quote, diretta, spazio) |
| 1.45 | CLV giusto: niente confronto con la quota di prima del via per i trade in diretta, chiusura senza il margine del bookmaker; ora vera delle quote scaricate (una vecchia non sostituisce più quella che hai scritto tu) |
| 1.45 | Prova del metodo (Trade → Prova): un metodo con regole scritte prima, rischio fisso, numero di trade e perdita massima; margine d'errore, stima contro realtà, disciplina; il giudizio arriva solo alla fine |
| 1.46 | Dal telefono: Indietro riporta alla lista nello stesso punto e chiude menu e moduli invece di cambiare pagina; il trade che stai scrivendo resta per la giornata finché non lo salvi o lo annulli; Rigio non propone più il giro di una pagina che hai già lasciato; niente più scritte spezzate o tagliate sui telefoni stretti |
| 1.47 | Momentum al minuto: una barra al minuto, con gli attacchi pericolosi (9 campionati) e il possesso palla oltre a tiri, tiri in porta e angoli; pesi scelti con una prova su 508 partite. Resta un grafico: non entra nella stima |
| 1.48 | Le strategie scritte da te si salvano nel tuo account: le ritrovi su ogni telefono e computer dove accedi, anche dopo averle scritte senza rete |
| 1.49 | I risultati non spariscono più qualche ora dopo la partita: restano finché non arriva quello ufficiale. Un campionato con tutte le partite in corso non sparisce più dalla lista |
| 1.50 | "In diretta ora": le partite sono divise per campionato, con bandiera e nome |
| 1.51 | Momentum: una barra sola al minuto, dalla parte di chi spinge di più. Prima le barre erano due quasi ogni minuto e non si capiva chi prevaleva. Conto e pesi invariati |

## Prossimi passi

### 0. Decisi (dicembre 2026), in quest'ordine
1. **Momentum nella stima: per ora no.** Nella prova della 1.47 (508 partite, `docs/ARCHITETTURA_v1.md`) chi spinge segna il prossimo gol il 57% delle volte, la favorita delle quote il 61%, e a parità di quote il momentum aggiunge pochissimo. Da rifare solo con molte più partite, su stagioni non usate per i pesi.
2. **Strategie, seconda parte**: i pro e contro anche dentro le strategie scritte da chi gioca (la prova su due metà del passato c'è dalla 1.41).
3. **Taratura fine della stima** (trovata con la 1.39): le favorite in casa fino a 1,80 vincono 3 punti più spesso di quanto dice la stima (66,0% contro 63,0%), e sullo 0-0 al 60' la probabilità di altri due gol è alta di 2–4 punti; con la casa avanti presto il GG è alto di circa 3 punti (1.41). Da correggere in tutta l'app con la solita prova su stagioni non usate.

### 1. Quote Betfair in diretta e allarmi sui movimenti
> **In pausa (dicembre 2026):** secondo le notizie trovate dall'agente innovatore, a fine ottobre 2026 Flutter ha annunciato la chiusura di Betfair Italia; articoli di novembre parlano di sito aperto per tutto il 2026 e decisione rinviata al 2027. Prima di chiedere la chiave conviene aspettare notizie certe; intanto The Odds API (1b).

La base è pronta: ogni cambio di quota viene salvato (tabella `ta_odds_hist`) e l'app mostra i movimenti. Manca una fonte frequente.
- **Betfair Exchange Italia**: con un conto Betfair Italia si crea una chiave applicazione; quella "ritardata" (prezzi con 1–180 secondi di ritardo, senza volumi scambiati) è gratuita ed è solo per uso personale.
- Cosa serve da te: conto verificato, chiave ritardata, e i tre segreti salvati in Supabase (Edge Functions → Secrets: `BETFAIR_APP_KEY`, `BETFAIR_USERNAME`, `BETFAIR_PASSWORD`). Per il login automatico Betfair Italia chiede la chiave abilitata ("white-listed") oppure un certificato: si decide quando hai la chiave.
- Poi: rilevazioni ogni 15–30 minuti (più fitte vicino al calcio d'inizio), segnalazione dei movimenti forti in pagina e su Telegram.
- Betflag non ha un'API pubblica: le sue quote restano da inserire a mano nella sezione mercato.

### 1b. Altre quote automatiche
Oggi le quote arrivano da football-data (medie e chiusura, aggiornate a giorni alterni) o si scrivono a mano.
- **The Odds API**: piano gratuito (500 richieste al mese), include le quote Betfair Exchange europee e i principali bookmaker. Serve una chiave gratuita, da salvare tra i segreti di Supabase (mai nel codice).
- Con le quote automatiche: confronto modello/mercato già compilato, CLV calcolato da solo sui trade, storico dei movimenti di quota.

### 1c. Risultati in diretta
> **Fatto in parte (1.24)** con ESPN, gratis: punteggio, minuto, eventi e statistiche ogni minuto. Restano: avviso a ogni gol, diretta nella lista partite, Romania e Croazia (non coperte da ESPN), espulsioni nel modello (da verificare sullo storico).

Punteggio e minuto nella lista partite e nella pagina della partita, avviso a ogni gol, e **probabilità in diretta** dal modello (es. "0-0 al 60': Over 2,5 al X%") da confrontare con la quota dell'exchange. Il server interroga la fonte negli orari delle partite e salva lo stato; l'app lo legge (la chiave della fonte resta sul server).
- **Prova gratuita**: API-Football, piano gratuito (100 richieste al giorno): aggiornamento ogni 10–15 minuti sui campionati preferiti. Per la sola Germania anche OpenLigaDB (gratuito, aggiornato da volontari).
- **Diretta vera**: API-Football Pro (circa 15–19 $/mese, prezzi da confermare sul sito ufficiale): aggiornamento ogni minuto su tutti i campionati, con gol, marcatori e cartellini. Effetti collaterali utili: risultati pronti a fine partita (oggi 1–3 giorni di ritardo) e chi ha segnato per tutti i campionati.
- Prima di vendere va chiesta per iscritto una licenza: l'abbonamento ad API-Football non dà in automatico il diritto di mostrare i dati in un prodotto venduto.
- Da escludere: copiare i dati da siti come Diretta, Flashscore o Sofascore (vietato dalle loro condizioni e protetto come banca dati).
- Lavoro stimato: 3–5 giorni per la diretta, 1–2 giorni in più per le probabilità in diretta. Cosa serve da te: registrazione su API-Football e chiave salvata in modo sicuro su Supabase.

### 2. Scanner delle occasioni
> **Prima la pagella (3).** La verifica della 1.21 dice che uno scarto alto dal mercato di solito è un errore del modello: uno scanner costruito su quello, oggi, porterebbe fuori strada.

Ogni giorno, le partite in cui modello e quote si discostano oltre una soglia scelta da te, ordinate per differenza. Usa le stesse regole dei "Punti chiave", su tutte le partite.

### 3. Pagella del modello
Salvataggio automatico delle previsioni prima di ogni partita e confronto con i risultati: affidabilità per campionato e per mercato (calibrazione), per sapere dove fidarsi del modello e dove no.

### 4. Backtest delle strategie
> **Fatto in parte (1.25):** pagina Strategie con 8 strategie fisse. Resta: regole scritte da chi gioca e quote live storiche per le strategie in diretta.

Una regola (es. "Over 2,5 quando entrambe hanno almeno il 60% di Over") provata su tutto lo storico dal 2021 con le quote di chiusura: profitto, rendimento, calo massimo, stabilità stagione per stagione.

### 5. Avvisi su Telegram
Messaggi gratuiti con un bot: trade da chiudere, occasioni dello scanner, limite di perdita giornaliero raggiunto. Serve creare un bot (2 minuti con @BotFather) e salvare il token tra i segreti di Supabase.

### 6. Minuti dei gol per squadra (Germania)
Chi ha segnato ora arriva per la stagione in corso (versione 1.7) e si vede nella linea dei gol. Manca il passo successivo: gol **fatti e subiti** per fascia di minuti, per squadra, e lo storico delle stagioni passate (OpenLigaDB, gratuito, lo ha per la Germania).

### 7. Il tuo modo di fare trading
Fatto nella v1.8 (control room): giorni, giorni della settimana, campionati, strategie, mercati, back contro lay, disciplina. Manca: fasce di quota, minuto di ingresso, stake suggerito con Kelly frazionato dentro i limiti di capitale.

### 7b. Disciplina: freno anti-revenge
> **Fatto (1.38).**

Il piano di uscita è fatto (1.23). Resta il freno, proposto per la 1.24:
- Dopo un trade perso, "Nuovo trade" chiede una pausa (30 minuti) e la domanda "se oggi fossi a zero, lo faresti?"; raggiunto il limite giornaliero, conferma esplicita per continuare.

### 8. Report mensile su Google Sheets
Il registro del mese esportato da solo in un foglio Google (collegamento già disponibile).

### 9. Modello più completo
Peso maggiore alle ultime partite (forma), forza degli avversari affrontati, comparatore libero tra due squadre qualsiasi.
- **Rating π (pi-rating)** di Constantinou e Fenton (2013): forza di ogni squadra in casa e fuori aggiornata dopo ogni partita con il margine di gol; negli studi degli autori batte l'Elo e anche le quote in alcune stagioni. Da provare sul nostro storico con la stessa verifica fatta per il modello (taratura sulle stagioni passate) prima di mostrarlo come indicatore.
- **Punti quando segna per prima / quando va sotto** (come SoccerSTATS): possibile oggi solo per Bundesliga e 2. Bundesliga, dove sappiamo chi ha segnato ogni gol.
- **xG (gol attesi)**: è l'indicatore più usato, ma nessuna fonte gratuita lo dà per tutti i nostri campionati; arriverebbe con un fornitore dati a pagamento.

### 10. Altri campionati
Seconda divisione olandese (solo stagione in corso, senza storico). Già predisposti e attivabili: Belgio, Turchia, Grecia, Scozia.

### 10b. App negli store
Passo 2: Google Play Store impacchettando l'app web (Trusted Web Activity, stesso codice). Serve un account sviluppatore Google e una verifica delle regole sulle app legate alle scommesse. Passo 3, più avanti: App Store di Apple, solo con funzioni del telefono (notifiche) e abbonati.

### 11. Prodotto vendibile
Piano completo in [VENDERE.md](VENDERE.md): dati con licenza commerciale, stemmi, licenza Betfair, regole sulla pubblicità del gioco, progetto separato, abbonamenti.

## Limiti noti
- Classifica: a parità di punti non si applicano gli scontri diretti (Serie A, Liga) e le penalizzazioni in punti non sono gestite (es. Juventus 2022/23, −10). Si possono aggiungere con un elenco verificato delle penalizzazioni.
- Modello: sul GG non fa meglio della media del campionato; per gli altri mercati è tarato sullo storico (vedi ARCHITETTURA, v1.7.1).
- Minuti dei gol: solo stagione in corso; completi, con squadra e marcatore, per Bundesliga e 2. Bundesliga; parziali e senza squadra per Serie A, Premier, Liga, Ligue 1 e Champions; assenti altrove.
- Le fonti gratuite pubblicano i risultati con 1–3 giorni di ritardo.
- Champions League e campionato croato: solo stagione in corso.

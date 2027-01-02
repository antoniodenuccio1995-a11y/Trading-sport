# Verifiche nel browser (Playwright, dati inventati)

Servono a controllare l'app come la vede il proprietario, su computer e telefono, senza dati personali e senza rete:
il container non raggiunge Supabase, quindi gli script simulano le risposte (dati, accesso, registro trade).

```bash
bash tools/e2e/run-all.sh <cartella-temporanea>
```

Lo script:
1. genera i dati di prova con `make_data.py` (5 campionati più qualche partita di Champions e Coppa Italia, 6 stagioni, squadre vere e risultati casuali; registro di prova di circa 90 trade, gli ultimi aperti);
2. compila l'app (`app/dist`) e il file unico;
3. lancia le verifiche e stampa per ognuna la riga `"errors"` (deve essere vuota; l'unica riga attesa in `run.js` è un `503` della chiamata non simulata all'elenco aggiornamenti).

Le schermate finiscono in `<cartella>/e2e/shots`: guardale (strumento Read) prima di dire che una modifica grafica è a posto.

| Script | Cosa controlla |
|---|---|
| `run.js <dist>` | apertura (tempi, memoria), pagine principali, telefono senza scorrimento orizzontale |
| `v17.js` | linea dei gol (chi ha segnato), scontri diretti, forma |
| `stats.js` | statistiche della partita: barre, scala degli Over, segnali, tabella (`THEME=diurna` per il tema chiaro) |
| `v5.js` | registro: chiusura parziale con importo |
| `dec.js` | registro: numeri con la virgola scritti un tasto alla volta |
| `reg.js` | registro a pagine, filtri, tabelle cliccabili, control room (`DESKTOP=1` per il computer) |
| `bal.js` | saldo di partenza con data |
| `goals.js` | obiettivi (`DESKTOP=1` per il computer) |
| `install.js <dist>` | pulsante "Installa l'app" (Chrome, iPhone, browser senza installazione) |
| `update.js <dist>` | dati nuovi e avviso "Nuova versione" con l'app aperta |
| `versione.js <dist>` | service worker: con una versione nuova i file `.js` e `.css` della vecchia spariscono, i caratteri restano, l'app si apre senza rete. Stampa `"fails"` (deve essere vuoto) |
| `fulvio.js` | Assistente: benvenuto, giro con riflettore e camminata, proposta del giro, trascinamento, striscia, pannello, abiti, nascondi/mostra, risultati completi |
| `parere.js` | Il parere del capitano da solo all'apertura di una scheda: una volta per scheda, "Tutto il parere", interruttore nel pannello |
| `schedina.js` | Schedina da bookmaker: una riga per partita, due giocate sulla stessa partita = combo con una quota, giocata incompatibile rifiutata, "Tutti i mercati" (doppia chance, multigol, tempi), conto ricalcolato da zero, quote con la virgola, importo, giocata a mano, togli una giocata dalla combo, togli/svuota |
| `personalizza.js` | "Cosa vedere" (app servita da un piccolo server locale, così la memoria del browser è quella vera): nascondere una sezione con l'occhio barrato (area di tocco 44 px), "Annulla", riga in fondo con "Mostra" e "Personalizza", interruttori in Impostazioni, scelta per scheda ricordata al riavvio, "Mostra tutto", colonne della lista partite; telefono e computer senza scorrimento orizzontale. Stampa anche `"fails"` (deve essere vuoto) |
| `mappa.js <dist>` | Globo dei campionati (pagina Partite): forme caricate a parte nel sito e incorporate nel file unico, filtri per continente (Asia da sbloccare), partite del giorno, stile scelto in Impostazioni, rotellina del mouse, il globo gira da solo e si ferma sul paese scelto, tocco sul nome e sul globo, secondo tocco che chiude, trascinamento e zoom, "Torna sull'Europa", link al campionato, sezione nascondibile; telefono e computer senza scorrimento orizzontale. Stampa `"fails"` (deve essere vuoto) |
| `creator.js` | Area creatore con accesso simulato (il database risponde "sei il creatore"): numeri del mese, pareggio, pagamenti da recuperare, prove in scadenza, grafico, conti con contributi cambiati, canali, clienti con filtri, scheda, ricerca e pagine, mese chiuso; voce di menu solo dopo l'accesso. `DESKTOP=1` per il computer, `ADMIN=0` per un account non autorizzato (pagina riservata, nessuna voce di menu) |
| `minuti.js` | Minuti dei gol e forma (1.20): etichette campionato/coppa/Champions e Casa/Fuori nelle ultime 10 con legenda, filtro Tutte/In casa/In trasferta (casa + trasferta = tutte, colonna del campionato invariata), "Controlla le partite"; computer, telefono e tema chiaro senza scorrimento orizzontale. Stampa `"fails"` (deve essere vuoto); periodo Stagione / Ultime 3 / Dal 2021 e distribuzione dei gol ricalcolata a parte dai file di prova (1.36) |
| `uso.js` | Uso (1.21): barra in basso, "Vai a…", Annulla dopo un esito, rete lenta e risposta persa, calendario e mappa dei risultati; telefono e computer (`DESKTOP=1`). Stampa `"fails"` (deve essere vuoto) |
| `capire.js` | Capire la partita: Sintesi, stadio 3D (1.23) con i numeri uguali alla tabella, ripiego senza 3D, minuto per minuto, reazione, vecchi collegamenti; telefono e computer nello stesso giro. Stampa `"fails"` (deve essere vuoto) |
| `piano.js` | Piano di uscita dal trade (1.23): obiettivo, stop e minuto nel modulo, euro accanto, domanda «Hai seguito il piano?», Annulla, confronto nella Disciplina; telefono e computer. Stampa `"fails"` (deve essere vuoto) |
| `diretta.js` | In diretta (1.24, 1.36, 1.38, 1.41, 1.42, 1.47): momentum al minuto con le altezze ricalcolate, con gli attacchi pericolosi (telefono) e senza (computer), ultima quota scritta valida in entrata e in uscita e da confermare dopo 5 minuti; mercati per gruppi, pro e contro scambiati tra back e lay, gol al 1' con l'Under 1,5 del 1° tempo e trade aperto da lì; punteggio e minuto, trade aperto in cima a Partite, uscita prima dell'entrata, giudizio ricalcolato, barra delle quote, quote in pari ricalcolate, vista Archivio, uscita con il piano, chiusura registrata con Annulla, "Apri il trade" con il freno dopo una perdita, dati a mano; telefono, computer e una giornata senza quote (nessun giudizio). `SOLO=mob\|desk\|senza` fa un giro solo. Il 3D qui è spento: senza scheda grafica rallenta tutto, lo prova `capire.js`. Stampa `"fails"` (deve essere vuoto) |
| `strategie.js` | Strategie pronte e "Le tue strategie" (1.25, 1.29, 1.41): copia con gli stessi numeri, creazione a tasti con il risultato che cambia mentre si sceglie, nome proposto, avviso precompilato, eliminazione; telefono e computer. Stampa `"fails"` (deve essere vuoto) |
| `avvisi.js` | Avvisi in diretta (1.26, 1.33): strategia da un modello in Impostazioni, partita segnalata, filtri in percentuale e sul passato, salvataggio sull'account; dalla 1.41 i campi facoltativi sono chiusi e la prova li apre. Stampa `"fails"` (deve essere vuoto) |
| `procontro.js` | Pro e contro (1.39): riga nella Sintesi che porta al riquadro con lo stesso conto, dieci strategie, conto in alto uguale alle righe, pro sopra la media e contro sotto, Under specchio dell'Over, scelta ricordata, quota lay scritta in Mercati contro quella in pari, larghezza con tutto aperto; telefono e computer. Stampa `"fails"` (deve essere vuoto) |
| `semplice.js` | Vista semplice (1.40): un campionato aperto e gli altri ricordati, cinque schede visibili a 360/390/412 px, tre numeri con la quota in pari ricalcolata a parte (bassa rosso, alta mai verde), stessa quota in Mercati, ogni pulsante di "Altri numeri", "Vedi tutti i numeri" e ritorno, indirizzi vecchi, scelte di prima rispettate; telefono e computer insieme. Stampa `"fails"` (deve essere vuoto) |
| `indietro.js` | Tasto Indietro sul telefono: la lista si ritrova alla stessa altezza, le schede non aggiungono passi, menu e moduli (trade, saldo, obiettivi, prova, strategie e avvisi) si chiudono senza cambiare pagina, il trade che si stava scrivendo resta (anche dopo una ricarica) e «Annulla» lo cancella; Rigio non propone il giro di una pagina lasciata. Stampa `"fails"` (deve essere vuoto) |
| `prima.js` | Prima del via (1.37): regola da un modello, controllo sul passato, senza filtri non si salva, lista di oggi con al massimo 5 partite e le altre contate, Domani, senza massimo entrano tutte, strategia in diretta collegata (avviso solo sulle partite della lista, partite mandate al server), soglia impossibile, eliminazione che scollega; telefono e computer. Stampa `"fails"` (deve essere vuoto) |
| `copia.js` | Copia dei tuoi dati (1.44): scarico con più di 1.000 elementi e senza dati di accesso, account svuotato e ripristinato identico, trade diversi sostituiti solo a richiesta, niente cancellato, file rovinato o estraneo, backup della v0.3, rete assente; telefono e computer. Stampa `"fails"` (deve essere vuoto) |
| `quote.js` | Quote e CLV (1.45): quota scaricata di venerdì vista solo domenica contro quella scritta sabato, ora vera anche senza rete, pulsanti "Usa quote…" solo a partita finita; registro con il CLV ricalcolato senza margine, trade in diretta senza CLV, modulo con la chiusura corretta; telefono e computer. Stampa `"fails"` (deve essere vuoto) |
| `prova.js` | Prova del metodo (1.45): preparazione con margine e perdita massima, trade collegato (proposto da solo, fuori regola, stake, minuto), 80 trade con i numeri ricalcolati a parte, prova fermata alla perdita massima, giudizio solo alla fine, prova prima del via con la stima salvata; telefono e computer. Stampa `"fails"` (deve essere vuoto) |
| `strategie-account.js` | Le tue strategie nell'account (1.48): un telefono e un computer con lo stesso account finto. Quelle vecchie salgono da sole con l'accesso, modifiche e aggiunte arrivano all'altro dispositivo, rete assente, uscita che non cancella quello che non è ancora salvato, eliminazione, copia e ripristino. Stampa `"fails"` (deve essere vuoto) |
| `risultati.js` | Il risultato visto in diretta resta dopo 4 ore dal via (1.49): lista la sera e il giorno dopo, pagina partita, file della diretta fermo, poi vince il risultato ufficiale. `FOTO=1` salva le schermate. Stampa `"fails"` (deve essere vuoto) |

Note:
- gli script vanno lanciati dalla cartella di lavoro (usano percorsi `e2e/...`); `run-all.sh` lo fa da solo e cancella i profili del browser prima di ogni script;
- l'accesso è simulato (utente `test@example.com`, password finta); il registro di prova è in `<cartella>/e2e/trades-big.json`;
- per una prova sui dati veri serve un ambiente con accesso a `cqfxjvrpspvycocvxghv.supabase.co` (oggi bloccato dal container).

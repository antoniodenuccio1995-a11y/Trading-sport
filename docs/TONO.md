# Come parla l'app · Trading Analytics

Regole per tutti i testi dell'app (pagine, note, Punti chiave, capitano, giri guidati, messaggi). Le ha chieste il proprietario a dicembre 2026: "parliamo sportivo o professionale", "troppi commenti non mi piacciono", "umanizza tutto", "parla anche alle generazioni nuove".

## Il tono
- **Sportivo e professionale**, come chi commenta i numeri di una partita. Frasi brevi, una cosa per frase.
- **Prima il numero, poi il resto:** "Probabilità di vincita 10%". "La probabilità dell'Over 2,5 è del 58%". "Value +12%".
- **Pochi commenti.** Al massimo due letture per riquadro. Non si spiega quello che un numero dice già. Le avvertenze si scrivono una volta sola, in fondo.
- **Umano, non da manuale:** "secondo i dati" o "stima" invece di "secondo il modello di Poisson". Del modello si parla solo dove serve: legenda, pagina dei dati, documenti.
- **Niente doppi sensi.** Vietate frasi come "entra tutta". Si dice "vincente", "vincita", "la schedina passa / non passa".
- **Misura:** le statistiche sono letture del passato. Mai promesse e mai inviti a giocare ("gioca", "punta ora", "occasione da non perdere"). Mai "sicuro", "fisso", "bomba".

## Le quote
Contano **le quote che inserisce chi gioca**. Le medie delle fonti (football-data, Betfair) servono solo come riferimento e non riempiono mai da sole i campi della schedina.

## Parole da usare
| Invece di | Si dice |
|---|---|
| entra tutta | vincente, probabilità di vincita |
| salta per una | persa per una partita |
| punto debole | la più a rischio |
| valore atteso | value (+/−) |
| il conto | riepilogo |
| importo | puntata (o stake) |
| se entra tutta | vincita potenziale |
| quota della schedina | quota totale |
| le giocate | eventi o giocate (bookmaker), trade (exchange) |
| secondo il modello | secondo i dati, stima |

Termini che i più giovani usano già e che vanno bene: **value**, **stake**, **combo**, **multipla**, **singola**, **trend**, **in forma**, **serie aperta**, **momento**, **check**.

Da evitare perché sanno di gioco d'azzardo e spingono a giocare: "cassa", "bomba", "fisso", "raddoppio sicuro", "colpo".

## Obbligatori
- In fondo alla schedina, **una volta sola e brevi:** gioco vietato ai minori di 18 anni e Telefono Verde dell'Istituto Superiore di Sanità 800 55 88 22.
- Segno meno tipografico (−) nei numeri negativi e virgola nei decimali dentro le frasi.

## Parole aggiunte nella riscrittura dei testi (dicembre 2026)
| Invece di | Si dice |
|---|---|
| previsione statistica (Poisson), il modello vede | probabilità stimate, stima |
| differenza tra modello e mercato | scarto (in punti) |
| back con value da quota X in su, lay con value fino a quota X | scarto di X punti tra stima e mercato (dalla 1.21: alla prova dei risultati lo scarto non è un vantaggio) |
| prima del fischio il modello dava… | alla vigilia la probabilità era del… |
| l'esito più probabile per lui | esito favorito |
| campione piccolo, prendi i numeri con prudenza | pochi dati, numeri da leggere con cautela |
| campione / su N partite | base: N partite |
| oggi si giocano N partite | in campo N partite |
| punti di vantaggio sulla seconda | +N sulla seconda |
| tanti gol dopo il 75' / pochi | finali caldi / finali chiusi |
| primo gol presto | partenze sprint |
| più gol nel secondo tempo | ripresa più viva |
| forma opposta | momento opposto |
| puoi operare | dentro il limite |
| chiudi come avevi deciso | esci come da piano |

## Un nome solo per ogni cosa (1.40)
| Invece di | Si dice |
|---|---|
| Registro, Registro trade | Trade (scheda Operazioni) |
| Area personale, control room | Trade → Andamento |
| Minuto per minuto (scheda) | Stadio |
| Partite simili, Strategie e simili (scheda) | Strategie |
| quota di pareggio (si confonde con la X) | quota per andare in pari ("In pari a quota"), commissione inclusa. "Quota equa" resta 1 ÷ probabilità, senza commissione |
| GG | Goal (nelle tabelle strette: GG) |
| regole pre-partita | Prima del via |
| Mostra tutto | Vedi tutti i numeri |

Percentuali con la preposizione giusta: "nel 45%", ma "nell'80%", "dell'11%", "l'8%", "nello 0%" (funzione `pp` in `app/src/stats/insights.ts`). Singolare e plurale sempre giusti: "1 partita", "2 partite".

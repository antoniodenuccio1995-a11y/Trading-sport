#!/usr/bin/env bash
# Verifiche nel browser di Trading Analytics con dati di prova inventati.
# Uso:  bash tools/e2e/run-all.sh <cartella-di-lavoro>     (es. la cartella temporanea della sessione)
# Crea <cartella>/e2e con dati, app compilata e script; le schermate finiscono in <cartella>/e2e/shots.
set -euo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
W="${1:?indica una cartella di lavoro}"
mkdir -p "$W/e2e/shots"
rm -rf "$W"/e2e/profile*
python3 -I "$REPO/tools/e2e/make_data.py" "$W/e2e"
(cd "$REPO/app" && npm run build >/dev/null && npm run build:file >/dev/null)
cp "$REPO/app/dist-file/TradingAnalytics.html" "$W/e2e/"
cp "$REPO"/tools/e2e/*.js "$W/e2e/"
cd "$W"
export REPO
fail=0
run() { echo "== $*"; rm -rf e2e/profile*; if ! out=$(timeout 300 node "$@" 2>&1); then echo "$out" | tail -15; fail=1; return; fi
  echo "$out" | grep -E '"errors"' -A3 | head -4; }
run e2e/run.js "$REPO/app/dist"     # pagine principali e tempi (server locale)
run e2e/v17.js                      # linea dei gol, scontri diretti
run e2e/stats.js                    # statistiche: barre, scala degli Over, segnali, tabella
run e2e/v5.js                       # registro: chiusura parziale
run e2e/dec.js                      # registro: decimali con la virgola
run e2e/reg.js                      # registro a pagine, filtri, control room (telefono)
DESKTOP=1 run e2e/reg.js            # … e computer
run e2e/bal.js                      # saldo di partenza
run e2e/goals.js                    # obiettivi (telefono)
DESKTOP=1 run e2e/goals.js          # … e computer
run e2e/lay.js                      # trade dall'analisi partita: quota giusta cambiando back/lay
run e2e/install.js "$REPO/app/dist" # pulsante "Installa l'app"
run e2e/update.js "$REPO/app/dist"  # dati nuovi e avviso di nuova versione con l'app aperta
run e2e/versione.js "$REPO/app/dist" # versione nuova: file vecchi tolti dal dispositivo, apertura senza rete
run e2e/fulvio.js                    # Fulvio: giri, striscia, pannello, trascinamento, abiti, risultati completi
run e2e/parere.js                    # il parere da solo all'apertura di una scheda, interruttore
run e2e/schedina.js                  # schedina: + dalla partita, conto, valore e statistiche per scelta, a mano
run e2e/personalizza.js              # sezioni nascoste: occhio barrato, Annulla, riga in fondo, Impostazioni, colonne della lista
run e2e/mappa.js "$REPO/app/dist"   # globo dei campionati: rotazione, tocco, trascinamento, zoom, sito e file unico
run e2e/creator.js                   # area creatore: numeri del mese, pareggio, da fare, grafico, conti, clienti (telefono)
DESKTOP=1 run e2e/creator.js         # … e computer
ADMIN=0 run e2e/creator.js           # account che non è il creatore: pagina riservata, niente voce di menu
run e2e/minuti.js                    # minuti dei gol: casa/trasferta, campionato/coppa/Champions, controllo partita per partita
run e2e/uso.js                       # barra in basso, "Vai a", Annulla dopo un esito (telefono)
DESKTOP=1 run e2e/uso.js             # … e computer
run e2e/capire.js                    # Sintesi, stadio 3D, minuto per minuto, reazione, collegamenti vecchi (telefono e computer)
run e2e/piano.js                     # piano di uscita dal trade: scrittura, chiusura, domanda, confronto (telefono e computer)
run e2e/diretta.js                   # in diretta: punteggio e minuto, quota equa adesso, entrare (giudizio, barra, tutti i mercati, archivio), uscire con il piano (telefono e computer)
run e2e/strategie.js                 # strategie: spiegazioni, numeri del passato, filtri, minuto di entrata, quota scritta (telefono e computer)
run e2e/simili.js                    # partite simili nella pagina partita: confronto, gol per fascia, back e lay, quote scritte in Mercati senza ricaricare (telefono e computer)
run e2e/procontro.js                 # 1.39 pro e contro per strategia: scelta, conto, verso, quota in pari, quando entrare (telefono e computer)
run e2e/semplice.js                  # 1.40 vista semplice: schede, tre numeri, quota in pari, altri numeri, menu, indirizzi vecchi (telefono e computer)
run e2e/indietro.js                  # tasto Indietro: posizione della lista, schede, menu e moduli, bozza del trade; Rigio segue la pagina (telefono)
run e2e/avvisi.js                    # avvisi: strategia in Impostazioni, partita segnalata in Avvisi, filtri in percentuale, modifica (telefono e computer)
run e2e/prima.js                    # 1.37 prima del via: regole sui numeri della vigilia, controllo sul passato, lista collegata alla diretta
run e2e/copia.js                     # 1.44 copia dei tuoi dati: scarico, ripristino, file rovinato, senza rete (telefono e computer)
run e2e/quote.js                    # 1.45 ora vera delle quote scaricate in Mercati, CLV senza margine e senza diretta nel registro (telefono e computer)
run e2e/prova.js                    # 1.45 prova del metodo: preparazione, collegamento dei trade, numeri ricalcolati, perdita massima, giudizio (telefono e computer)
run e2e/strategie-account.js         # 1.48 le tue strategie nell'account: due dispositivi, rete assente, uscita, copia e ripristino
run e2e/risultati.js                 # 1.49 il risultato visto in diretta resta finché non arriva quello ufficiale (telefono e computer)
echo; [ $fail = 0 ] && echo "Tutte le verifiche sono terminate (controlla le righe \"errors\" qui sopra e le schermate in $W/e2e/shots)." || { echo "Almeno una verifica è fallita."; exit 1; }

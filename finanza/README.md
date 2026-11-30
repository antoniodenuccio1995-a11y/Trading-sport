# Finanza Personale: spostata

Finanza Personale ora ha un repository e un indirizzo suoi: **https://antoniodenuccio1995-a11y.github.io/finanza/** (repository `finanza`).

Prima era pubblicata qui, in `/Trading-sport/finanza/`, cioè dentro l'area dell'app Trading Analytics (`/Trading-sport/`): sul telefono il link apriva Trading e Finanza non si poteva installare.

Questa cartella pubblica solo il rimando:

- `index.html` toglie il vecchio service worker e la sua cache (`fp4-`) e porta al nuovo indirizzo, conservando la pagina richiesta (`#movimenti`, ...). I dati restano: IndexedDB è dello stesso sito `github.io`.
- `sw.js` sostituisce il vecchio service worker su chi aveva già aperto l'app, svuota la cache e si toglie da solo.

La storia del codice fino allo spostamento resta in questo repository (cartella `finanza/` nei commit precedenti) ed è stata copiata anche nel repository nuovo.

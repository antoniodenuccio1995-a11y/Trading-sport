# Trading Analytics

Gestionale di analisi statistica delle partite di calcio per il trading sportivo: calendario, classifiche, statistiche gol in stile SoccerStats, analisi pre-partita con modello di Poisson, registro trade.

- **App (v1):** **https://antoniodenuccio1995-a11y.github.io/Trading-sport/** (codice nella cartella [`app/`](app/); si ripubblica da sola a ogni modifica su `main`).
- **Dati:** Supabase (progetto principale, tabelle `ta_*`), aggiornati in automatico tre volte al giorno.
- **Finanza Personale v4:** **https://antoniodenuccio1995-a11y.github.io/finanza/**: repository suo (`finanza`), separato da Trading Analytics così il telefono non le confonde; il vecchio indirizzo `/Trading-sport/finanza/` rimanda lì ([`finanza/README.md`](finanza/README.md)).
- **Partecipazione di nozze:** **https://antoniodenuccio1995-a11y.github.io/Trading-sport/matrimonio/** (cartella [`matrimonio/`](matrimonio/), istruzioni in [`matrimonio/LEGGIMI.md`](matrimonio/LEGGIMI.md)).
- **Versioni precedenti:** [`legacy/`](legacy/) (v0.3-rc4) e i file `Trading_Analytics_v0.2*.html` nella radice, conservati invariati.

Documenti:

- [Audit della v0.3-rc4](docs/AUDIT_v0.3-rc4.md): misure, bug e problemi dei dati che hanno motivato la v1.
- [Architettura della v1](docs/ARCHITETTURA_v1.md): come funzionano dati, aggiornamenti e app; cosa fare per aggiungere un campionato o correggere un nome.

## Sviluppo

```bash
cd app && npm install
```

```bash
npm run dev
```

```bash
npm test
```

Verifiche nel browser con dati inventati: [tools/e2e](tools/e2e/README.md).

Prossimi passi: [docs/ROADMAP.md](docs/ROADMAP.md). Per riprendere il lavoro in una nuova sessione: [CLAUDE.md](CLAUDE.md) e [docs/HANDOFF.md](docs/HANDOFF.md).

# Animazioni dell'assistente

Le figure ferme (maglia, felpa, tuta) sono incorporate nell'app in `src/assistant/img/` e funzionano anche offline e nel file unico.

Per aggiungere un'animazione vera basta mettere il file in questa cartella e una voce in `manifest.json`:

```json
{ "version": 1, "art": { "kit": { "walk": { "src": "assistente/cat-walk.1.webm", "alt": "assistente/cat-walk.1.webp", "kind": "video", "loop": true } } } }
```

- abiti: `kit` (maglia da capitano), `hoodie` (felpa e occhiali), `coach` (tuta da allenatore);
- azioni: `idle`, `walk`, `run`, `stroll`, `think`, `stop`, `talk`, `wave`, `flag`, `card`, `cheer`, `fly`, `land`, `change`;
- `kind`: `image` (ferma, il movimento lo fa il CSS), `animated` (WebP animata con trasparenza), `video` (WebM con trasparenza);
- `ms`: durata delle azioni che finiscono (`stop`, `land`, `change`, `card`, `wave`); `loop`: `false` per non ripetere.

Le azioni senza voce usano la figura ferma dell'abito con il movimento CSS. Nel file unico (`TradingAnalytics.html`) il manifest non si legge: restano le figure ferme.

// Icone a linea dell'app (al posto delle emoji): tratto 1,9 px, colore del testo intorno (currentColor).
// Disegnate su una griglia 24 × 24; sempre decorative (il testo accanto dice già cosa sono).
import type { ComponentChildren } from "preact";

type P = { size?: number; class?: string };

function Ico({ size = 20, class: cls, children }: P & { children: ComponentChildren }) {
  return (
    <svg class={`ico-svg${cls ? ` ${cls}` : ""}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

/** Pallone: pentagono al centro e cuciture verso il bordo. */
export const IcoBall = (p: P) => (
  <Ico {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8.8l3 2.2-1.1 3.6h-3.8L9 11z" />
    <path d="M12 8.8V3M15 11l5.6-1.8M13.9 14.6l3.4 4.7M10.1 14.6l-3.4 4.7M9 11L3.4 9.2" />
  </Ico>
);

/** Registro: quaderno con la costina e le righe. */
export const IcoBook = (p: P) => (
  <Ico {...p}>
    <path d="M5 3.5h13a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H5z" />
    <path d="M8.5 3.5v17M12 8h4M12 12h4M12 16h2.5" />
  </Ico>
);

/** Schedina: il tagliando con il bordo strappato. */
export const IcoSlip = (p: P) => (
  <Ico {...p}>
    <path d="M6 3h12v17.5l-2-1.4-2 1.4-2-1.4-2 1.4-2-1.4-2 1.4z" />
    <path d="M9 7.5h6M9 11h6M9 14.5h3.5" />
  </Ico>
);

/** Area personale: persona. */
export const IcoUser = (p: P) => (
  <Ico {...p}>
    <circle cx="12" cy="8" r="3.8" />
    <path d="M4.5 20.5c.6-3.9 3.6-6.3 7.5-6.3s6.9 2.4 7.5 6.3" />
  </Ico>
);

/** Stato dei dati: cartella. */
export const IcoFolder = (p: P) => (
  <Ico {...p}>
    <path d="M3 6.5a1.5 1.5 0 0 1 1.5-1.5h4.3l2 2.2h8.7A1.5 1.5 0 0 1 21 8.7v9.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z" />
    <path d="M3 10h18" />
  </Ico>
);

/** Il parere: fumetto squadrato. */
export const IcoChat = (p: P) => (
  <Ico {...p}>
    <path d="M4 4.5h16v11.5H10l-4.5 4v-4H4z" />
    <path d="M8 9h8M8 12.3h5" />
  </Ico>
);

/** Giro di una scheda: bandierina del calcio d'angolo. */
export const IcoFlag = (p: P) => (
  <Ico {...p}>
    <path d="M6 21V3.5" />
    <path d="M6 4h11.5l-3 4 3 4H6" />
    <path d="M3.5 21h6" />
  </Ico>
);

/** Giro dell'app: bussola. */
export const IcoCompass = (p: P) => (
  <Ico {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M15.8 8.2l-2.2 5.4-5.4 2.2 2.2-5.4z" />
  </Ico>
);

/** Ricomincia: freccia che torna indietro. */
export const IcoRestart = (p: P) => (
  <Ico {...p}>
    <path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.5" />
    <path d="M4 3.5v5h5" />
  </Ico>
);

/** Aggiorna: freccia in giro, verso orario. */
export const IcoRefresh = (p: P) => (
  <Ico {...p}>
    <path d="M20 12a8 8 0 1 1-2.6-5.9L20 8.5" />
    <path d="M20 3.5v5h-5" />
  </Ico>
);

/** Nascondi: pausa. */
export const IcoPause = (p: P) => (
  <Ico {...p}>
    <rect x="6.5" y="5" width="3.5" height="14" rx=".6" />
    <rect x="14" y="5" width="3.5" height="14" rx=".6" />
  </Ico>
);

/** Parere all'apertura acceso: altoparlante con le onde. */
export const IcoVoice = (p: P) => (
  <Ico {...p}>
    <path d="M4 9.5v5h3.5l5 4v-13l-5 4z" />
    <path d="M16 9a4.2 4.2 0 0 1 0 6M18.6 6.5a7.8 7.8 0 0 1 0 11" />
  </Ico>
);

/** Parere all'apertura spento: altoparlante con la croce. */
export const IcoMute = (p: P) => (
  <Ico {...p}>
    <path d="M4 9.5v5h3.5l5 4v-13l-5 4z" />
    <path d="M16.5 9.5l5 5M21.5 9.5l-5 5" />
  </Ico>
);

/** Menu: tre righe. */
export const IcoMenu = (p: P) => (
  <Ico {...p}>
    <path d="M4 6.5h16M4 12h16M4 17.5h16" />
  </Ico>
);

/** Installa l'app: telefono con la freccia verso il basso. */
export const IcoInstall = (p: P) => (
  <Ico {...p}>
    <rect x="6" y="2.5" width="12" height="19" rx="1.8" />
    <path d="M12 7v7.5M9 11.8l3 3 3-3M10.5 18.5h3" />
  </Ico>
);

/** Impostazioni: tre cursori. */
export const IcoSliders = (p: P) => (
  <Ico {...p}>
    <path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" />
    <circle cx="15" cy="6" r="2" />
    <circle cx="9" cy="12" r="2" />
    <circle cx="17" cy="18" r="2" />
  </Ico>
);

/** Area creatore: grafico che sale con la freccia. */
export const IcoGrowth = (p: P) => (
  <Ico {...p}>
    <path d="M3.5 4v16.5H20" />
    <path d="M7 15.5l4-4 3 3 5.5-6" />
    <path d="M15.5 8.5h4v4" />
  </Ico>
);

/** Matita: modifica. */
export const IcoEdit = (p: P) => (
  <Ico {...p}>
    <path d="M4 20l1-4.2L16.2 4.6a1.6 1.6 0 0 1 2.3 0l.9.9a1.6 1.6 0 0 1 0 2.3L8.2 19z" />
    <path d="M14.2 6.6l3.2 3.2" />
  </Ico>
);

/** Cestino: elimina. */
export const IcoTrash = (p: P) => (
  <Ico {...p}>
    <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.9 12.5h9.2L17.5 7M10.2 10.5v5.5M13.8 10.5v5.5" />
  </Ico>
);

/** Strategie: lavagna con il percorso di gioco (cerchio, croce, freccia). */
export const IcoStrategy = (p: P) => (
  <Ico {...p}>
    <rect x="3" y="4" width="18" height="16" rx="1.5" />
    <circle cx="7.5" cy="15.5" r="1.6" />
    <path d="M15 7.5l2.5 2.5M17.5 7.5L15 10" />
    <path d="M9 14c2.5-1 4-3 5-5.5M14 8.5h-2.2M14 8.5v2.2" />
  </Ico>
);

/** Campanella: avvisi delle strategie. */
export const IcoBell = (p: P) => (
  <Ico {...p}>
    <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z" />
    <path d="M10 20.5a2 2 0 0 0 4 0" />
  </Ico>
);

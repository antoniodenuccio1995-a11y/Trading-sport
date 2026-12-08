// Sfondo dell'app: notte blu, il campo regolamentare visto dall'alto (105 × 68 m, 1 unità = 1 m)
// disegnato a linee sottili, e due coni di luce dei riflettori. Fermo: niente animazioni né sfocature.
// I colori arrivano dal tema (variabili CSS); sul telefono in verticale il campo è girato per il lungo.

function Lines() {
  return (
    <g class="ln">
      <rect x="0" y="0" width="105" height="68" />
      <line x1="52.5" y1="0" x2="52.5" y2="68" />
      <circle cx="52.5" cy="34" r="9.15" />
      <rect x="0" y="13.84" width="16.5" height="40.32" />
      <rect x="88.5" y="13.84" width="16.5" height="40.32" />
      <rect x="0" y="24.84" width="5.5" height="18.32" />
      <rect x="99.5" y="24.84" width="5.5" height="18.32" />
      <rect x="-1.8" y="30.34" width="1.8" height="7.32" />
      <rect x="105" y="30.34" width="1.8" height="7.32" />
      <path d="M16.5 26.69 A9.15 9.15 0 0 1 16.5 41.31" />
      <path d="M88.5 26.69 A9.15 9.15 0 0 0 88.5 41.31" />
      <path d="M0 1 A1 1 0 0 0 1 0 M104 0 A1 1 0 0 0 105 1 M105 67 A1 1 0 0 0 104 68 M1 68 A1 1 0 0 0 0 67" />
      <circle class="spot" cx="52.5" cy="34" r=".45" />
      <circle class="spot" cx="11" cy="34" r=".4" />
      <circle class="spot" cx="94" cy="34" r=".4" />
    </g>
  );
}

export function Stadium() {
  return (
    <div class="stadium" aria-hidden="true">
      <i class="beam l" />
      <i class="beam r" />
      <svg class="pitch p-h" viewBox="-5 -5 115 78" preserveAspectRatio="xMidYMid meet"><Lines /></svg>
      <svg class="pitch p-v" viewBox="-5 -5 78 115" preserveAspectRatio="xMidYMid meet"><g transform="translate(68 0) rotate(90)"><Lines /></g></svg>
    </div>
  );
}

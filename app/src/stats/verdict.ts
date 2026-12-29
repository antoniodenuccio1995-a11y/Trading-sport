// La risposta a parole sulla quota che vedi (1.40). Regola: rosso se è troppo bassa, grigio se è alta, mai verde:
// una quota sopra la stima non basta a dire che conviene. Con uno scarto dal mercato di almeno 5 punti, nella verifica
// della 1.21 chi seguiva la stima perdeva (−9,8% sull'1X2, −7,8% sull'Over/Under; docs/ARCHITETTURA_v1.md).
/** Da quanti punti di probabilità lo scarto è "molto". */
export const FAR = 0.05;
export interface Say { tone: "" | "neg" | "over"; text: string }
const odd = (v: number) => v.toFixed(2).replace(".", ",");
/** be: quota in pari, commissione compresa; seen: quota scritta; judge: la stima parte dalle quote di prima del via. */
export function quoteSays(be: number | null, seen: number | null, judge: boolean): Say {
  if (be === null) return { tone: "", text: "Pochi dati per dire se la quota è alta o bassa." };
  if (!judge) return { tone: "", text: "Mancano le quote di prima del via: la stima è troppo imprecisa per giudicare una quota." };
  if (!seen) return { tone: "", text: "Scrivi la quota che vedi." };
  // stesso arrotondamento di quello che si legge: 2,10 contro 2,10 è in pari
  const b = Math.round(be * 100), v = Math.round(seen * 100);
  if (v < b) return { tone: "neg", text: `Quota troppo bassa: serve almeno ${odd(be)}.` };
  if (v === b) return { tone: "over", text: "In pari: a questa quota, per la stima, non si vince e non si perde." };
  return { tone: "over", text: 1 / be - 1 / seen >= FAR ? "Molto sopra la stima: di solito ha ragione il mercato. Controlla formazioni e notizie." : "Sopra la stima. Non è un segnale per entrare: guarda anche i pro e i contro." };
}

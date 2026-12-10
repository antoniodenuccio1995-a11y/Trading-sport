// Dati dell'area creatore: clienti, abbonamenti, pagamenti e costi.
// Oggi arrivano dai dati di prova (demo.ts); con i pagamenti veri arriveranno da Stripe con la stessa forma.

export type Interval = "month" | "year";
export type Channel = "amici" | "google" | "social" | "creator" | "annunci" | "diretto";

export const CHANNELS: [Channel, string][] = [
  ["amici", "Passaparola"], ["google", "Google"], ["social", "Social"], ["creator", "Creator"], ["annunci", "Annunci"], ["diretto", "Diretto"],
];

/** Pacchetto a pagamento: prezzo al mese e all'anno, in euro. */
export interface PlanDef { id: string; label: string; month: number; year: number }

/** Ogni persona registrata, anche gratuita. Le date sono "AAAA-MM-GG". */
export interface Customer { id: string; name: string; email: string; joined: string; channel: Channel; code?: string }

export interface Sub {
  id: string;
  customer: string;
  plan: string;
  interval: Interval;
  /** euro per periodo (mese o anno) */
  price: number;
  /** inizio: della prova, oppure il primo pagamento se non c'è prova */
  start: string;
  /** fine della prova (null = senza prova) */
  trialEnd: string | null;
  /** primo pagamento riuscito (null = non ha mai pagato) */
  paidFrom: string | null;
  /** giorno in cui l'abbonamento è finito (disdetta, prova scaduta, pagamenti non recuperati) */
  endedAt: string | null;
  endReason?: "disdetta" | "prova" | "pagamento";
  /** pagamento non riuscito, in attesa di recupero */
  pastDueFrom: string | null;
  /** pausa (niente addebiti), dal giorno `from` incluso al giorno `to` escluso */
  pause: { from: string; to: string } | null;
}

export interface Payment {
  id: string; customer: string; sub: string; date: string;
  /** euro: incasso, oppure importo rimborsato o non riuscito */
  amount: number;
  /** commissione del sistema di pagamento, in euro */
  fee: number;
  status: "paid" | "failed" | "refunded";
  reason?: string;
}

export interface Cost { month: string; label: string; amount: number }

export interface CreatorData {
  source: "demo" | "stripe";
  /** giorno a cui si riferiscono i dati */
  asOf: string;
  plans: PlanDef[];
  customers: Customer[];
  subs: Sub[];
  payments: Payment[];
  costs: Cost[];
}

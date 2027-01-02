// I giri del campo: un tutorial per ogni pagina e scheda, ripetibile. Ogni passo indica un elemento
// (il primo visibile tra i selettori); se non c'è (es. nessuna partita oggi, accesso non fatto) il passo si salta.
import { matchTab } from "../data/matchTabs";
import { NAME } from "./name";
export interface Step { target?: string[]; title: string; text: string }
export interface Tour { id: string; title: string; steps: Step[] }

const T = (id: string, title: string, steps: Step[]): Tour => ({ id, title, steps });
const s = (target: string | string[] | null, title: string, text: string): Step => ({ target: target === null ? undefined : Array.isArray(target) ? target : [target], title, text });
const TABS = s(".tabs", "Le schede", "Ogni scheda ha il suo giro: te lo propongo la prima volta che la apri.");
const ME = s("[data-tour=fulvio]", "Io sto qui", "Trascinami dove vuoi. Toccami per il parere, per i giri o per mandarmi in panchina.");

export const TOURS: Record<string, Tour> = {
  welcome: T("welcome", "Giro dell'app", [
    s(null, "Benvenuto in squadra", `Sono ${NAME}, il capitano. Pochi passaggi e conosci il campo.`),
    s([".bnav", ".side .nav"], "Il menu", "Partite, Trade, Strategie e Schedina. Campionati e impostazioni stanno nel menu ☰."),
    s(".search", "Cerca", "Due lettere di una squadra o di un campionato e ci sei."),
    s(".refresh", "Aggiorna", "Gli ultimi risultati, subito. In automatico arrivano tre volte al giorno."),
    s(".status-pill", "L'ora dei dati", "Quando hanno risposto le fonti dei dati. Se una è in ritardo, lo leggi qui."),
    s("[data-tour=settings-link]", "Su misura", "In Impostazioni scegli cosa vedere e nascondi il resto."),
    ME,
  ]),
  home: T("home", "Partite", [
    s(".datebar", "Il giorno", "Scegli il giorno: il numero accanto conta le partite."),
    s(".mgroup", "Le partite", "Tocca una partita per l'analisi completa."),
    s(".mrow:not(.mhead) .x12", "1 X 2", "Probabilità stimate; sotto, la quota media dei bookmaker."),
    s(".mrow:not(.mhead) .o25", "Le percentuali", "Gol nel 1° tempo, Over 2,5 e GG. Verde tra le più alte, rosso tra le più basse."),
  ]),
  "match:sintesi": T("match:sintesi", "Sintesi", [
    s(".vs", "La partita", "Posizione in classifica e ultimi risultati."),
    TABS,
    s("[data-tour=summary]", "In breve", "Tocca un mercato e scrivi la quota che vedi: ti dico se è troppo bassa."),
    s(".more-nums", "Altri numeri", "Qui sotto ci sono i riquadri spenti. Un tocco e tornano in campo."),
    s("[data-tour=keypoints]", "Punti chiave", "I numeri che contano, in poche righe. Letture, non certezze."),
    s(".card .card-hide", "Solo quello che usi", "L'occhio barrato nasconde una sezione. La ritrovi in fondo alla pagina o in Impostazioni."),
  ]),
  "match:mercati": T("match:mercati", "Mercati", [
    s("[data-tour=poisson]", "Le probabilità", "Probabilità e quota equa per ogni mercato. La quota equa è il prezzo giusto secondo i dati."),
    s("[data-tour=allmarkets]", "Tutti i mercati", "Le giocate dei bookmaker con probabilità e quota equa. Tocca per metterle in schedina: due sulla stessa partita fanno una combo."),
    s("[data-tour=market]", "Le tue quote", "Scrivi le quote del tuo exchange e vedi lo scarto con la stima."),
  ]),
  "match:minuti": T("match:minuti", "Stadio", [
    s("[data-stadio]", "Lo stadio", "Le torri sono le probabilità: più alte, più probabile. Trascina per girare, con due dita ti avvicini."),
    s("[data-tour=stage-view]", "Cosa guardare", "Come può finire, entro quando arriva il gol, i risultati più probabili."),
    s("[data-tour=stage-in]", "Minuto e punteggio", "Sposta il minuto e tocca + e −: torri e numeri si aggiornano subito."),
    s("[data-tour=reaction]", "Come reagiscono", "Cosa succede quando segnano per prime e quando vanno sotto."),
  ]),
  "match:statistiche": T("match:statistiche", "Statistiche", [
    s(".stats-bar", "Periodo e vista", "Quante stagioni guardare, grafico o tabella."),
    s("[data-tour=compare]", "Il confronto", "Casa in casa, ospite fuori. La stanghetta è la media del campionato; il lato più acceso è il migliore."),
    s("[data-tour=ladder]", "La scala degli Over", "Quanto spesso le loro partite superano ogni soglia di gol."),
    s("[data-tour=signals]", "I segnali", "Forma recente, tiri in porta e fortuna. Letture del passato, non previsioni."),
  ]),
  "match:tempi": T("match:tempi", "Gol e tempi", [
    s("[data-tour=halves]", "Primo e secondo tempo", "I gol tempo per tempo: le due squadre e il campionato."),
    s("[data-tour=minutes]", "I minuti dei gol", "In quali minuti si segna, dove la fonte li ha."),
  ]),
  "match:forma": T("match:forma", "Forma e classifica", [
    s("[data-tour=last10]", "Le ultime 10", "I risultati di ciascuna squadra. Con «Vedi tutte» trovi tutta la stagione."),
    s("[data-tour=h2h]", "Scontri diretti", "Il riepilogo dei precedenti in archivio: contesto, non previsione."),
    s("[data-tour=meetings]", "I precedenti", "Uno per uno, con il primo tempo. Tocca il risultato per aprire la partita."),
    s("[data-tour=rankchart]", "La stagione", "Come sono cambiate le posizioni giornata dopo giornata."),
    s("[data-tour=history]", "Lo storico", "Dove hanno chiuso le stagioni passate, anche in altre categorie."),
    s("[data-tour=table]", "Prima della partita", "La classifica com'era prima del fischio, con le due squadre evidenziate."),
  ]),
  "league:classifica": T("league:classifica", "Campionato", [
    s(".tiles", "I numeri della stagione", "Gol a partita, esiti 1-X-2, Over e GG del campionato."),
    s("select[aria-label=Stagione]", "La stagione", "Da qui guardi anche le stagioni passate."),
    TABS,
    s("[data-tour=standings]", "La classifica", "Con le zone: in alto l'Europa, in basso la retrocessione."),
  ]),
  "league:andamento": T("league:andamento", "Classifica nel tempo", [
    s("[data-tour=trend]", "Il grafico", "Tocca le squadre per aggiungerle o toglierle, fino a sei."),
  ]),
  "league:gol": T("league:gol", "Statistiche gol", [
    s("[data-tour=leaguegoals]", "Gol squadra per squadra", "Over, GG e porta inviolata per ogni squadra: tocca le intestazioni per ordinare."),
  ]),
  "league:tempi": T("league:tempi", "Gol e tempi", [
    s("[data-tour=lhalves]", "Primo e secondo tempo", "Come si dividono i gol tra i due tempi, squadra per squadra."),
  ]),
  "league:quote": T("league:quote", "Movimenti quote", [
    s("[data-tour=moves]", "Le quote che si muovono", "Da apertura a chiusura: dove il mercato ha cambiato idea."),
  ]),
  "league:forma": T("league:forma", "Forma", [
    s("[data-tour=formtable]", "La classifica della forma", "Solo le ultime partite: chi è in forma adesso."),
  ]),
  "league:risultati": T("league:risultati", "Risultati", [
    s("[data-tour=results]", "Tutta la stagione", "Dalle più recenti. Tocca il risultato per aprire l'analisi della partita."),
    s(".pager", "Le pagine", "Scorri le pagine o scegli quante righe vedere."),
  ]),
  "league:calendario": T("league:calendario", "Calendario", [
    s("[data-tour=results]", "Le prossime partite", "Tutte quelle ancora da giocare, con le quote quando ci sono."),
    s(".pager", "Le pagine", "Scorri le pagine o scegli quante righe vedere."),
  ]),
  team: T("team", "Squadra", [
    s(".page-head", "La squadra", "Stagione, campionato e risultati delle ultime 10."),
    s(".tiles", "I numeri", "Vittorie, punti, gol, Over e GG nel campionato."),
    s("[data-tour=profile]", "Il profilo", "Attacco, difesa e gol per tempo a confronto con la media."),
    s("[data-tour=teamresults]", "I risultati", "Con «Vedi tutte» trovi tutta la stagione."),
  ]),
  registro: T("registro", "Trade", [
    s("[data-tour=login]", "L'accesso", "I trade sono solo tuoi: entra con email e password."),
    s(".reg-actions", "I comandi", "Nuovo trade, saldo e limiti."),
    s(".today-strip", "La tua giornata", "Risultato di oggi e quanto puoi ancora perdere prima del limite."),
    s("#trade-list", "L'elenco", "Modifica o chiudi un trade da qui. Con «Filtri» scegli quali vedere."),
  ]),
  personale: T("personale", "Andamento", [
    s("[data-tour=login]", "L'accesso", "I trade sono solo tuoi: entra con email e password."),
    s("#trade-filters", "Il periodo", "Scegli il periodo: totali, curva e tabelle lo seguono."),
    s(".kpis-reg", "I totali", "Profitto, rendimento e trade vinti."),
    s("[data-tour=discipline]", "La disciplina", "I trade aperti subito dopo una perdita, e com'è andata."),
    s("[data-tour=goals]", "Gli obiettivi", "Risultato, protezione, qualità e disciplina: il piano della squadra."),
  ]),
  prova: T("prova", "Prova del metodo", [
    s("[data-tour=login]", "L'accesso", "I trade sono solo tuoi: entra con email e password."),
    s("[data-tour=trial]", "La prova", "Un metodo, regole scritte prima e un numero di trade. Il giudizio arriva alla fine."),
  ]),
  schedina: T("schedina", "Schedina", [
    s("[data-tour=legs]", "Eventi", "Una riga per partita: singola o combo. Le aggiungi dalla partita con il tasto + o a mano. La quota la inserisci tu, quella del tuo bookmaker."),
    s("[data-tour=conto]", "Riepilogo", "Probabilità di vincita, quota totale e value. Ogni partita in più abbassa la probabilità."),
    s(".sch-dist", "Come finisce", "Quando una multipla è persa, spesso lo è per una partita sola."),
  ]),
  impostazioni: T("impostazioni", "Impostazioni", [
    s(".content .tabs", "Quattro schede", "Le tue strategie, cosa vedere, le altre preferenze e il tuo account."),
    s("[data-tour=vis]", "Cosa vedere", "Spegni le sezioni che non usi. I calcoli restano uguali, cambia solo quello che vedi."),
    s(".vis-page > summary", "Pagina per pagina", "Tocca una pagina per aprire l'elenco. Se hai nascosto qualcosa, qui c'è «Mostra tutto»."),
  ]),
  dati: T("dati", "Stato dei dati", [
    s(".tiles", "L'archivio", "Quante partite ci sono e quando sono arrivate."),
    s("[data-tour=coverage]", "La copertura", "Stagioni e partite per ogni campionato."),
    s("[data-tour=runs]", "Gli aggiornamenti", "Gli ultimi giri di scaricamento, con l'esito."),
  ]),
};

/** Il giro della pagina aperta (null se non ce n'è uno). */
export function tourFor(page: string, tab: string | null): string | null {
  if (page === "") return "home";
  if (page === "partita") return `match:${matchTab(tab)}`;
  if (page === "lega") return `league:${tab ?? "classifica"}`;
  if (page === "squadra") return "team";
  if (page === "impostazioni") return "impostazioni";
  if (page === "registro" && tab === "andamento") return "personale";
  if (page === "registro" && tab === "prova") return "prova";
  if (page === "registro" || page === "personale" || page === "dati" || page === "schedina") return page;
  return null;
}

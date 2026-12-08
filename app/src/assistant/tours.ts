// I giri del campo: un tutorial per ogni pagina e scheda, ripetibile. Ogni passo indica un elemento
// (il primo visibile tra i selettori); se non c'è (es. nessuna partita oggi, accesso non fatto) il passo si salta.
import { NAME } from "./name";
export interface Step { target?: string[]; title: string; text: string }
export interface Tour { id: string; title: string; steps: Step[] }

const T = (id: string, title: string, steps: Step[]): Tour => ({ id, title, steps });
const s = (target: string | string[] | null, title: string, text: string): Step => ({ target: target === null ? undefined : Array.isArray(target) ? target : [target], title, text });
const TABS = s(".tabs", "Le schede", "Ogni scheda ha il suo giro: la prima volta che ne apri una te lo propongo.");
const ME = s("[data-tour=fulvio]", "Io sto qui", "Trascinami dove ti do meno fastidio. Toccami per il mio parere, per rifare i giri o per mandarmi in panchina.");

export const TOURS: Record<string, Tour> = {
  welcome: T("welcome", "Giro dell'app", [
    s(null, "Benvenuto in squadra", `Sono ${NAME}, il capitano. Ti faccio fare il giro del campo: pochi passaggi e sai dove mettere i piedi.`),
    s([".menu-btn", ".side .nav"], "Il menu", "Da qui passi tra Partite, Registro trade, Schedina, Area personale e i campionati."),
    s(".search", "Cerca", "Scrivi due lettere di una squadra o di un campionato e ci arrivi subito."),
    s(".refresh", "Aggiorna", "Scarica subito gli ultimi risultati. Se non lo tocchi, i dati arrivano da soli tre volte al giorno."),
    s(".status-pill", "L'ora dei dati", "Qui vedi quando sono stati pubblicati i dati che stai guardando."),
    s("[data-tour=settings-link]", "Su misura", "In Impostazioni scegli cosa vedere: le sezioni che non usi le nascondi, le altre restano dove sono."),
    ME,
  ]),
  home: T("home", "Partite", [
    s(".datebar", "Il giorno", "Scegli il giorno: accanto a ognuno c'è quante partite ci sono in archivio."),
    s(".mgroup", "Le partite", "Ogni riga è una partita: toccala e apri l'analisi completa."),
    s(".mrow:not(.mhead) .x12", "1 X 2", "Le probabilità del modello; sotto, la quota media dei bookmaker."),
    s(".mrow:not(.mhead) .o25", "Over e GG", "Quanto spesso è successo: casa in casa e ospite fuori, nella stagione. Verde spesso, rosso di rado."),
  ]),
  "match:panoramica": T("match:panoramica", "Panoramica e mercato", [
    s(".vs", "La partita", "Squadre, posizione e forma; sotto, le probabilità del modello per 1, X e 2."),
    TABS,
    s("[data-tour=keypoints]", "Punti chiave", "La lettura automatica di modello, quote e statistiche. Sono indicazioni, non certezze."),
    s("[data-tour=poisson]", "Il modello", "Probabilità e quota equa per ogni mercato: la quota equa è il prezzo giusto secondo il modello."),
    s("[data-tour=allmarkets]", "Tutti i mercati", "Le giocate dei bookmaker con probabilità del modello e quota equa: tocca per metterle in schedina. Due giocate sulla stessa partita diventano una combo."),
    s("[data-tour=market]", "Le tue quote", "Qui scrivi le quote di Betfair o Betflag e le confronti con il modello."),
    s(".card .card-hide", "Solo quello che usi", "Con l'occhio barrato nascondi una sezione che non ti serve. La ritrovi in fondo alla pagina o in Impostazioni."),
  ]),
  "match:statistiche": T("match:statistiche", "Statistiche", [
    s(".stats-bar", "Periodo e vista", "Scegli quante stagioni guardare e se vedere il grafico o la tabella."),
    s("[data-tour=compare]", "Il confronto", "Casa in casa, ospite fuori. La stanghetta è la media del campionato; il lato più acceso è il migliore."),
    s("[data-tour=ladder]", "La scala degli Over", "Quanto spesso le loro partite superano ogni soglia di gol."),
    s("[data-tour=signals]", "I segnali", "Forma recente, tiri in porta e fortuna. Letture del passato, non previsioni."),
  ]),
  "match:tempi": T("match:tempi", "Gol e tempi", [
    s("[data-tour=halves]", "Primo e secondo tempo", "Quanti gol arrivano in ciascun tempo, per le due squadre e per il campionato."),
    s("[data-tour=minutes]", "I minuti dei gol", "In quali fasce di minuti si segna, dove la fonte li dà."),
  ]),
  "match:classifica": T("match:classifica", "Classifica", [
    s("[data-tour=rankchart]", "La stagione", "Come sono cambiate le posizioni giornata dopo giornata."),
    s("[data-tour=history]", "Lo storico", "Dove hanno chiuso le stagioni passate, anche in altre categorie."),
    s("[data-tour=table]", "Prima della partita", "La classifica com'era prima del fischio, con le due squadre evidenziate."),
  ]),
  "match:forma": T("match:forma", "Forma e precedenti", [
    s("[data-tour=last10]", "Le ultime 10", "I risultati di ciascuna squadra. Con «Vedi tutte» trovi tutta la stagione."),
    s("[data-tour=h2h]", "Scontri diretti", "Il riepilogo dei precedenti in archivio: contesto, non previsione."),
    s("[data-tour=meetings]", "I precedenti", "Uno per uno, con il primo tempo. Tocca il risultato per aprire la partita."),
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
    s("[data-tour=formtable]", "La classifica della forma", "Solo le ultime partite: chi è in salute adesso."),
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
  registro: T("registro", "Registro trade", [
    s("[data-tour=login]", "L'accesso", "Il registro è solo tuo: entra con email e password."),
    s(".reg-actions", "I comandi", "Nuovo trade, saldo e limiti, esportazione."),
    s(".today-strip", "La tua giornata", "Risultato di oggi e quanto puoi ancora perdere prima del limite."),
    s("#trade-filters", "I filtri", "Periodo, esito, campionato, strategia: restano ricordati."),
    s("#trade-list", "L'elenco", "Tocca un trade per modificarlo o chiuderlo. Esci come avevi deciso."),
  ]),
  personale: T("personale", "Area personale", [
    s("[data-tour=login]", "L'accesso", "La control room è solo tua: entra con email e password."),
    s("[data-tour=cr-today]", "Il semaforo", "Verde puoi giocare, giallo rallenta, rosso per oggi basta."),
    s("[data-tour=goals]", "Gli obiettivi", "Risultato, protezione, qualità e disciplina: il piano della squadra."),
    s("[data-tour=daily]", "Giorno per giorno", "Come sono andate le giornate e il cumulato."),
    s("[data-tour=discipline]", "La disciplina", "Quante volte hai rigiocato subito dopo una perdita, e com'è andata."),
  ]),
  schedina: T("schedina", "Schedina", [
    s("[data-tour=legs]", "Le giocate", "Una riga per partita, come sui bookmaker: semplice o combo. Le aggiungi dalla partita (tasti + e Tutti i mercati) o a mano; la quota la correggi con quella del tuo bookmaker."),
    s("[data-tour=conto]", "Il conto", "Quanto è probabile che entri tutta, la quota equa e quanto ti costano i margini. Più partite metti, più scende."),
    s(".sch-dist", "Come si perde", "Quasi sempre per una partita sola: è il motivo per cui le schedine lunghe sembrano «sfortunate»."),
  ]),
  impostazioni: T("impostazioni", "Impostazioni", [
    s("[data-tour=vis]", "Cosa vedere", "Ogni pagina con le sue sezioni: spegni quelle che non usi. I calcoli non cambiano, cambia solo quello che vedi."),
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
  if (page === "partita") return `match:${tab ?? "panoramica"}`;
  if (page === "lega") return `league:${tab ?? "classifica"}`;
  if (page === "squadra") return "team";
  if (page === "impostazioni") return "impostazioni";
  if (page === "registro" || page === "personale" || page === "dati" || page === "schedina") return page;
  return null;
}

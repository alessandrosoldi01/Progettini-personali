# Inventario funzioni: Budget di Casa 1.3.0

Fotografia dell'app prima del rifacimento grafico (commit `5aa9530`). È la lista di controllo finale:
ogni voce va riprovata con grafica Classica e con la Nuova in ogni tema (Wallet, Minimal, Notte, Automatico).
Esiti possibili: OK, KO, NV (non verificato).

## A. Avvio e accesso

| # | Funzione | Dettaglio |
|---|---|---|
| A1 | Schermata di avvio | Logo, stato ("Avvio…", "Caricamento dei dati…"), messaggi per rete lenta e offline |
| A2 | Accesso | Email, password, mostra/nascondi password, "Accedi", errori chiari per ogni caso |
| A3 | "Chi sei?" | Due carte persona, già associato = bloccata, conferma, "Esci" |
| A4 | Account non autorizzato | Messaggio e "Esci" |
| A5 | Configurazione iniziale | Carte proprie (aggiungi/modifica), categorie, mese di budget, "Inizia", "Più tardi" |
| A6 | Categorie predefinite | Create una volta sola se mancano |
| A7 | App installabile e offline | Icone, manifest, apertura senza rete, dati salvati sul telefono |
| A8 | Nuova versione | Avviso con "Aggiorna", ricarica automatica al ritorno se non c'è nulla in sospeso |

## B. Elementi comuni

| # | Funzione | Dettaglio |
|---|---|---|
| B1 | Barra in basso | Home, Insight, Impostazioni; tocco sulla scheda attiva = torna in cima |
| B2 | Stato sincronizzazione | Sincronizzato, in corso, offline (con numero di modifiche in attesa), avvisi al cambio |
| B3 | Aggiornamento in tempo reale | Ridisegna senza disturbare chi scrive, tocca o scorre; mantiene posizione e fuoco |
| B4 | Nota saldi | In calcolo, provvisori con "Riprova", calcolati offline |
| B5 | Messaggi brevi | Conferme ed errori, letti anche da VoiceOver |
| B6 | Finestre | Fogli dal basso, schermo intero, conferme; chiusura toccando fuori o con Esc; fuoco che torna al pulsante |
| B7 | Tema per persona | Aurora (Alessandro), Orchidea (Giulia) |
| B8 | Movimento ridotto | Animazioni spente se l'iPhone lo chiede |

## C. Home

| # | Funzione | Dettaglio |
|---|---|---|
| C1 | Saluto e avatar | L'avatar apre Impostazioni |
| C2 | Totale personale | Somma delle proprie carte attive, numero di carte (Contanti esclusi) |
| C3 | Carosello carte | Scorrimento, puntini, saldo per carta, ultime 4 cifre, matita per modificare |
| C4 | Carta Contanti di casa | In fondo, solo se saldo diverso da zero; avviso se negativo; senza matita |
| C5 | "Aggiungi carta" | Ultima posizione del carosello |
| C6 | "Aggiungi spesa" | Apre l'inserimento sulla carta selezionata |
| C7 | "Ricarica" | Come sopra, per le entrate |
| C8 | "Giroconto" | Parte dalla carta selezionata |
| C9 | "Prelievo" | Solo se si ha almeno una carta |
| C10 | "Importa da screenshot" | Codice scaricato al primo uso |
| C11 | "Gestisci carte" | Va a Impostazioni, Carte |
| C12 | "Riordina" | Solo con più di una carta |
| C13 | Ricorrenti "Da confermare" | Solo sulle proprie carte: importo modificabile, "Salta", "Conferma", errore se non valido |
| C14 | Ultimi movimenti | 6 della carta selezionata; tocco = modifica o sola lettura |
| C15 | "Vedi tutti" | Va a Insight filtrato su quella carta, periodo "Tutto" |

## D. Inserimento e modifica movimento

| # | Funzione | Dettaglio |
|---|---|---|
| D1 | Tipo | Spesa, Ricarica, Giroconto, Prelievo (solo per i nuovi) |
| D2 | Tastierino | Cifre, virgola, cancella; massimo 2 decimali e 999.999,99 €; anche da tastiera fisica |
| D3 | Scelta carta | Le proprie e i Contanti se ce ne sono; saldo visibile |
| D4 | Giroconto | Da/A, anche verso carte dell'altra persona; due carte diverse |
| D5 | Prelievo | Da una propria carta ai Contanti; il primo crea la carta (serve la rete) |
| D6 | Categoria | Obbligatoria per spese e ricariche; scorre in vista quando scelta |
| D7 | Data | Oggi di partenza, mai nel futuro |
| D8 | Nota | Facoltativa, 80 caratteri; rifiuta numeri di carta e IBAN |
| D9 | Salva | Controlli, messaggio, la carta usata resta selezionata in Home |
| D10 | Modifica | Scrive solo i campi cambiati |
| D11 | Elimina | Con conferma; se veniva da una ricorrente, torna "Da confermare" |
| D12 | Movimento dell'altra persona | Dettaglio in sola lettura |

## E. Insight

| # | Funzione | Dettaglio |
|---|---|---|
| E1 | Cambio mese | Precedente, successivo (fino al mese prossimo), "Torna al mese in corso", "Mesi precedenti" |
| E2 | "Modifica inizio del mese" | Intervallo ammesso, anteprima, "Salva", "Ripristina"; vale per tutti e due |
| E3 | Etichetta "Mese personalizzato" | |
| E4 | Saldo totale famiglia, oggi | Numero di carte di entrambi |
| E5 | Speso nel mese | Senza giroconti e prelievi |
| E6 | Confronto | Stesso periodo se il mese è in corso, mese intero se passato; casi "Nuovo", "—", "0%" |
| E7 | Budget mensile | Barra, avvisi oltre 80% e 100%, budget per categoria, "Modifica budget" |
| E8 | Riquadro Contanti | Prelevati, spesi (per persona), rimessi in banca, ancora in contanti; solo se serve |
| E9 | Grafico per categoria | |
| E10 | Grafico ultimi 6 mesi | "—" e "Carica i mesi precedenti" se mancano dati |
| E11 | Ripartizione Alessandro / Giulia | |
| E12 | Saldi per carta | Tocco = modifica (proprie) o dettaglio (altrui e Contanti); totali per persona |
| E13 | Filtri | Persona, periodo (4), carta, categoria, "Giroconti e prelievi", "Solo prelievi"; rimovibili; "Azzera filtri" |
| E14 | Ricerca | Nota, categoria, carta, tipo |
| E15 | Riepilogo filtri | Numero movimenti, spese, ricariche |
| E16 | Elenco per giorno | "Mostra altri" ogni 60; "Carica anche i precedenti" |
| E17 | Esporta CSV | Condividi, scarica, copia; rispetta i filtri; 11 colonne |

## F. Impostazioni

| # | Funzione | Dettaglio |
|---|---|---|
| F1 | Profilo | Persona, tema, "Cambia utente / Esci" con conferma e avviso se ci sono modifiche non inviate |
| F2 | Scuro / Chiaro | Solo su questo telefono |
| F3 | Giorno di inizio del mese | 1–28, condiviso; avvisa se un mese personalizzato non si applica più |
| F4 | Mesi personalizzati | Elenco, tocco per modificare, avviso "Non applicato" |
| F5 | Carte | Proprie (modifica), dell'altra persona e Contanti (dettaglio), archiviate |
| F6 | Categorie | Aggiungi, modifica, archivia, ripristina |
| F7 | Budget | Totale e numero di categorie con budget |
| F8 | Spese ricorrenti | Crea, modifica, elimina |
| F9 | Versione e nota dati | |

## G. Finestre di modifica

| # | Funzione | Dettaglio |
|---|---|---|
| G1 | Carta | Nome, 6 stili, ultime 4 cifre, saldo iniziale, anteprima; archivia/ripristina |
| G2 | Riordino carte | Frecce, "Salva ordine" |
| G3 | Categoria | Nome (niente doppioni), tipo, icona; archivia/ripristina |
| G4 | Budget | Totale e per categoria; vuoto = nessuno |
| G5 | Inizio del mese | Vedi E2 |
| G6 | Ricorrente | Descrizione, carta, categoria, importo, giorno |
| G7 | Dettaglio carta | Titolare, saldi, "Vedi i movimenti" |

## H. Importa da screenshot

| # | Funzione | Dettaglio |
|---|---|---|
| H1 | Scelta screenshot | Uno o più; consigli iniziali |
| H2 | Lettura sul telefono | Avanzamento, "Annulla", errore con "Riprova", offline dopo il primo uso |
| H3 | Formati | MPS, Buddybank (3 aspetti), generico; carta proposta e ricordata |
| H4 | Revisione | Spunta, data, descrizione, importo, categoria, tipo, nota |
| H5 | Possibile giroconto / prelievo | "Sì" / "No" |
| H6 | Doppioni e incertezze | "Già inserita", "Controlla l'importo", "Controlla la data" |
| H7 | Avvisi | Card non lette, card tagliate, screenshot di un'altra app |
| H8 | "Aggiungi riga", "Aggiungi altri screenshot" | |
| H9 | Salvataggio | Tutti insieme, conteggio e totale |

## I. Calcoli (devono coincidere al centesimo)

| # | Calcolo | Regola |
|---|---|---|
| I1 | Saldo carta | Iniziale + ricariche − spese ± giroconti, compresi i movimenti più vecchi di 6 mesi |
| I2 | Totale personale | Carte attive della persona, senza Contanti |
| I3 | Totale famiglia | Carte attive di entrambi, più i Contanti |
| I4 | Speso nel periodo | Solo spese |
| I5 | Mese di budget | Dal giorno 27 (o personalizzato); prende il nome del mese in cui finisce |
| I6 | Confronto | Stesso numero di giorni se il mese è in corso |
| I7 | Budget | Percentuale, soglie 80% e 100% |
| I8 | Per categoria, per mese, per persona | |
| I9 | Contanti | Saldo e riepilogo del periodo |
| I10 | Ricorrenti | Giorno previsto dentro il mese di budget |
| I11 | CSV | Importi con la virgola, separatore ";", mese di budget |

## L. Dati e sicurezza

| # | Voce | Regola |
|---|---|---|
| L1 | Dati salvati | `cards`, `transactions`, `categories`, `budget`, `recurring`, `settings`: struttura invariata |
| L2 | Permessi | Ognuno modifica solo le proprie carte e i propri movimenti; il resto è condiviso |
| L3 | Preferenze del telefono | Chiaro/scuro, ultima persona, carta usata nell'importazione |
| L4 | Rete | Solo Firebase; nessun altro servizio |

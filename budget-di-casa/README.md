# Budget di Casa

App per iPhone (PWA) per il budget familiare di Alessandro e Giulia: carte con saldo calcolato, spese,
ricariche, giroconti, prelievi con la carta "Contanti di casa" condivisa, budget mensile, spese ricorrenti, Insight con grafici e importazione dei movimenti
dagli screenshot dell'app della banca (letti sul telefono). I dati stanno su Firebase
(Auth + Firestore, piano gratuito Spark) e arrivano sull'altro telefono in pochi secondi; senza rete l'app
funziona lo stesso e sincronizza da sola al ritorno della connessione.

- Sorgenti: questa cartella (`budget-di-casa/`).
- App pubblicata: `../docs/budget/` (generata da `npm run build` e committata), servita da GitHub Pages
  come `https://<utente>.github.io/Progettini-personali/budget/`.

## Prima configurazione (una volta sola)

1. **Regole Firestore.** Il file `firestore.rules` contiene i segnaposto `UID_ALESSANDRO` e `UID_GIULIA`.
   Copialo nella Firebase Console (Firestore Database → Regole), sostituisci i segnaposto con gli UID veri
   (Authentication → Utenti → colonna "UID utente") e pubblica. **Non salvare mai gli UID nel repository**
   (è pubblico). Rispetto alle regole descritte, questa versione controlla in più che in una modifica
   `ownerUid`/`createdBy` restino quelli dell'utente collegato: è compatibile con l'app.
   Dalla 1.3.0 le regole proteggono anche la carta condivisa "Contanti di casa": istruzioni passo passo in
   [`REGOLE-DA-PUBBLICARE.md`](REGOLE-DA-PUBBLICARE.md) (ripubblicarle è consigliato, non obbligatorio).
2. **Chiave API.** La `firebaseConfig` in `src/firebase-config.js` è pubblica per natura (la sicurezza la
   fanno le regole). Consigliato: in Google Cloud Console → API e servizi → Credenziali, limita la chiave
   ai referrer `https://<utente>.github.io/*` (e lascia attive solo le API usate: Identity Toolkit, Token
   Service, Cloud Firestore). GitHub può segnalare la chiave come "secret": per Firebase è normale.
3. **Utenti.** Gli account (email e password) si creano nella console Firebase; l'app non permette la
   registrazione. Al primo accesso ognuno sceglie "Chi sei?" (Alessandro o Giulia): l'associazione viene
   salvata in `settings/profile-<uid>` e non si può più scegliere la persona dell'altro account.
4. **GitHub Pages.** Settings → Pages → "Deploy from a branch", cartella `/docs` del branch pubblicato.
   `docs/.nojekyll` è già presente.

## Installazione sull'iPhone

Apri l'indirizzo in **Safari** → pulsante Condividi → **Aggiungi alla schermata Home**. Accedi una volta con
email e password (resta salvato sul telefono). Gli aggiornamenti arrivano da soli: se l'app è aperta compare
"È disponibile una nuova versione" e si ricarica al ritorno in primo piano.

## Comandi

Servono Node.js 22+; per emulatori e test anche Java 11+ e Playwright con Chromium (non è tra le dipendenze:
`npm i -g playwright` e `npx playwright install chromium`, oppure `NODE_PATH` verso un'installazione esistente).

```sh
npm ci                # dipendenze esatte (package-lock.json)
npm run build         # genera ../docs/budget/ (bundle con hash, index.html, sw.js, manifest, icone)
npm test              # test unitari: importi, date, mese di budget, saldi, statistiche, CSV, modello dati, import
npm run test:rules    # regole Firestore sull'emulatore (uid di prova al posto dei segnaposto)
npm run test:e2e      # Playwright sull'app buildata + emulatori: due telefoni, tempo reale, offline, PWA, import
npm run test:all      # tutto quanto sopra
npm run emulators     # solo gli emulatori (Auth 9099, Firestore 8080, progetto fittizio demo-budget-di-casa)
npm run serve         # server locale come GitHub Pages: http://127.0.0.1:5173/Progettini-personali/budget/
npm run icons         # rigenera le icone PNG da assets/icon.svg (vanno committate)
```

`test:rules`, `test:e2e` e `test:all` usano gli emulatori già avviati (`npm run emulators`) oppure li
avviano da soli. I test non toccano **mai** il progetto reale: progetto fittizio `demo-…`, utenti creati al
momento con password casuali, ogni richiesta verso host esterni viene bloccata e fa fallire il test.
Gli screenshot dell'E2E finiscono in `$E2E_SHOTS` (predefinito: cartella temporanea `budget-di-casa-e2e`).
Per provare l'app a mano con gli emulatori: `npm run emulators`, poi `npm run serve` e apri
`http://127.0.0.1:5173/Progettini-personali/budget/?emulator=1` (gli utenti vanno creati nell'emulatore Auth).

## Prelievi e Contanti di casa

Home → **Prelievo** (oppure "Prelievo" accanto a Spesa / Ricarica / Giroconto nel foglio di inserimento): scegli
una tua carta, scrivi l'importo, data e nota, salva. I contanti finiscono nella carta **Contanti** di casa,
una sola per tutti e due ("li teniamo a casa").

- **È un giroconto, non una spesa.** Il prelievo è un `transfer` dalla tua carta a `cards/contanti-casa`:
  non conta nel totale speso, nel budget, nelle categorie né nel confronto col mese prima. Contano invece le
  **spese pagate in contanti** (spesa normale con carta "Contanti di casa" e una categoria). Per rimettere
  contanti in banca: giroconto dai Contanti alla carta. Nessun campo nuovo sui movimenti: un prelievo si
  riconosce dal destinatario (`toCardId == 'contanti-casa'`) ed è etichettato "Prelievo" in Home, Insight,
  dettaglio, ricerca, filtri ("Solo prelievi") e CSV (colonna Tipo).
- **Una carta condivisa.** Documento con id fisso `contanti-casa` (`shared: true`, saldo iniziale 0), creato
  dal primo prelievo in una `runTransaction` (serve la rete, come "Chi sei?"): se i due telefoni prelevano
  insieme per la prima volta, il secondo la trova già e non scrive nulla. `ownerUid` è chi l'ha creata, solo
  per compatibilità con le regole: per l'app la carta non è di nessuno (non compare tra le "tue carte", né nei
  totali personali, non si modifica né si elimina). Ogni movimento resta di chi l'ha registrato
  (`createdBy`): in Insight le spese in contanti sono attribuite a chi le ha fatte.
- **Si vede solo se ci sono contanti.** La carta compare nella Home di entrambi (in fondo al wallet, con
  l'etichetta "Di casa") e nei selettori finché il saldo è diverso da zero; a zero sparisce e ricompare al
  prelievo successivo. Un movimento già registrato sui Contanti si può sempre modificare. Saldo negativo
  (più spese in contanti dei prelievi, o movimenti arrivati in ordine diverso dai due telefoni): la carta resta
  visibile con l'avviso "Saldo negativo". Storico, saldi e `preSums` (movimenti fuori dalla finestra in
  diretta) restano quelli di sempre.
- **Insight → riquadro "Contanti"** nel mese di budget mostrato (giorno 27 e mesi personalizzati compresi),
  solo se nel mese c'è stato un prelievo o se ci sono ancora contanti: Prelevati, Spesi in contanti (per
  persona), Rimessi in banca (se ce ne sono), Ancora in contanti oggi.
- **Errori chiari.** Primo prelievo senza rete: "Per il primo prelievo serve la connessione…". Regole che
  non permettono di creare la carta: messaggio che rimanda a `REGOLE-DA-PUBBLICARE.md`.
- **Regole.** Funziona anche con le regole della 1.2.0 (la carta la crea chi preleva per primo, con il suo
  `ownerUid`; i movimenti hanno già `createdBy`: verificato in `test/rules`). Le regole aggiornate in
  `firestore.rules` impediscono in più di eliminare o "regalare" la carta condivisa, di cambiarne il saldo
  iniziale e di dichiarare condivisa qualsiasi altra carta; consentono a entrambi di aggiornarla.

## Grafica Nuova (1.4.0)

In Impostazioni si sceglie "Classica" o "Nuova" e, per la Nuova, il tema: Wallet, Minimal, Notte o Automatico
(iPhone chiaro = Minimal, scuro = Notte). La scelta vale solo per quel telefono; dati e logica sono gli stessi.
"Il nostro mese" (solo nella Nuova) racconta il mese finito: legge i dati e non li modifica.
Esiti delle prove: `design/VERIFICA.md`.

## Funzioni in più (1.5.0)

Leggono i movimenti già salvati: calcoli di base, dati e regole di Firestore non cambiano.

- **Potete spendere oggi** (Home): budget del mese meno spese e ricorrenti in arrivo, diviso i giorni che restano, meno le
  spese di oggi. Tocco = spiegazione e previsione di fine mese (`src/core/plan.js`, `src/views/plus.js`).
- **Insight**: una frase in cima (previsione, categoria sopra il solito), poi i grafici di sempre.
- **Abbonamenti e bollette**: calendario del mese di budget e costo annuo delle ricorrenti.
- **Viaggi ed eventi**: un documento `settings/trip-<id>` ciascuno (nome, date, spese aggiunte o tolte a mano). I movimenti
  non vengono modificati; eliminare un viaggio non elimina spese.
- **Scontrino** (Nuova spesa): foto letta sul telefono, mai salvata né inviata; propone importo, data e negozio. Due letture
  a confronto: se non coincidono l'app chiede di controllare l'importo (`src/core/receipt.js`).
- **Il nostro anno** (grafica Nuova): dodici mesi di budget e immagine da condividere, senza importi in euro.
- **Carta a tutto schermo**, **scontrino che si stampa** dopo una spesa (non con "Riduci movimento"), **Crea la tua** carta
  (materiale, colore, disegno: `src/core/card-style.js`, stile salvato come testo `x mt-… co-… di-…`).
- **MPS e Buddybank da sole**: dal nome della carta, dagli screenshot già importati, o da "Conto corrente"/"quotidiana".
  Lo stile scelto a mano (`styleSet: true`) vince sempre.
- **Wallet predefinita**: alla prima apertura della 1.5 si passa a Wallet una volta sola; la Classica resta in Impostazioni.
- **Icona nuova**: iOS non aggiorna quella già sulla schermata Home, va tolta e aggiunta di nuovo.

## Momenti e pulsanti (1.8.0)

- `src/ui/moment.js`: tre animazioni brevi (ricarica, spesa, quota saldata) con il saldo che passa da prima a dopo. Non
  bloccano i tocchi, un tocco le chiude, con "Riduci movimento" non ci sono (resta il messaggio). La spesa sostituisce lo
  scontrino stampato della 1.5.
- Nell'avviso "Devi mandare…" c'è **Saldato**: una conferma e si registra il giroconto con le carte proposte. Toccando il
  resto dell'avviso si scelgono spese, carte e data.
- Pulsanti: pressione immediata, ritorno a molla e luce dal punto toccato (`src/styles/moment.css`).

## Speso sugli incassi (1.7.0)

In Insight, "Avete speso X% dei vostri incassi mensili": spese del mese di budget di entrambi, divise per i movimenti
registrati come "Ricarica" nello stesso mese. Giroconti, prelievi e quote ricevute non sono incassi. `Plan.incomeShare`.

## Spese condivise (1.6.0)

Spunta "Dividi" in Nuova spesa e "Spesa condivisa" nelle spese da prevedere: chi paga registra l'importo intero, l'altra persona
gli deve la quota (metà, o quella scritta a mano). `src/core/split.js`.

- Sul movimento e sulla ricorrente: `splitCents`. In una ricorrente la quota segue in proporzione l'importo confermato.
- In Home, chi aspetta vede "Giulia deve mandarti…"; chi deve ha in cima l'avviso "Devi mandare…", a ogni apertura e
  senza chiusura, finché non è saldata (1.6.1). "Ricevuti" o "Mandati" registra **un giroconto** con
  `settles: { idSpesa: centesimi }`; l'id dipende da cosa salda, quindi toccarlo in due non lo raddoppia.
- Chi deve quanto si ricava dai movimenti: eliminando il giroconto la quota si riapre. Si vedono le spese caricate
  (ultimi 6 mesi, o tutte dopo aver aperto lo storico).
- Budget e Insight contano la spesa una volta, per intero; in "chi ha speso" la quota va a chi la deve.
- Importando uno screenshot, un bonifico pari a una quota aperta viene proposto come quota; se è già saldata risulta
  già registrato. I Contanti di casa sono già di entrambi: niente quote. Regole di Firestore invariate.

## Carte MPS e Buddybank, Contanti nel riordino

Due stili di carta in più ("MPS" e "Buddybank"), disegni originali senza marchi: `src/styles/banche.css`.
Mappa: Natural Earth (pubblico dominio). In "Riordina" ci sono anche i Contanti: la loro posizione resta sul telefono.

## Importa da screenshot

Home → **Importa da screenshot** → scegli uno o più screenshot dell'elenco movimenti (pensato per MPS e
Buddybank). L'app legge il testo sul telefono, propone i movimenti in una lista da controllare e li aggiunge
solo quando tocchi "Aggiungi N movimenti".

Come funziona:

- **Lettura (OCR).** [Tesseract.js](https://github.com/naptha/tesseract.js) 7 con la lingua italiana
  (`@tesseract.js-data/ita`, modello "best_int"), in un web worker. Tema chiaro: l'immagine si legge così
  com'è (ingrandirla peggiorava i risultati; si ingrandiscono solo quelle piccole). Tema scuro (Buddybank a
  card): prima si inverte in nero su bianco con una soglia locale (`src/core/ocr-image.js`), che tiene
  anche le date grigie a basso contrasto. Le linee dei bordi dividono lo screenshot in fasce (una per card):
  l'importo di ogni card si rilegge da solo, ingrandito e solo con cifre/segni, e il suo colore dice se è
  un'entrata (verde). Due motori WebAssembly: con SIMD (iOS 16.4+, più veloce) e senza.
- **Righe → movimenti** (`src/core/ocr-parse.js`, funzioni pure e testate): ricostruisce le righe dalle
  posizioni delle parole e tollera gli errori tipici dell'OCR: virgola persa ("-796 €" = -7,96: per
  Buddybank le ultime due cifre sono sempre i centesimi) o letta come spazio/lettere ("-49 19", "-0O23",
  "-1lo98", "-O. 50"), meno perso o letto come "_", "—", "~" o un punto staccato (".5 10 €"), "o/O/l/I/%"
  al posto delle cifre, "€" letto come "e", icone lette come lettere. Formati riconosciuti da soli: MPS
  (data `gg/mm/aaaa` sotto il movimento), Buddybank a card (data `gg.mm.aaaa` sotto il nome, agganciata
  alla sua card) e Buddybank con le intestazioni "11 Dicembre" senza anno (anno più recente non futuro,
  anche a cavallo di gennaio). Senza segno: uscita, con "È davvero una spesa?"; col "+" o in verde: entrata
  (fuori dalla selezione). Le righe col metodo ("Apple Pay - Pagamento Nfc", "Pagamento E-Commerce")
  diventano la nota ("Apple Pay", "Online"); "Da contabilizzare"/"in attesa" si ignora e il movimento si
  importa normalmente. Importi, date o segni incerti sono segnalati sulla riga ("Controlla l'importo").
  Le card tagliate dal bordo dello screenshot si lasciano fuori (intere stanno nello screenshot accanto).
- **Carta.** Riconosciuto l'elenco (MPS o Buddybank), si propone la tua carta con "MPS" o "Buddy" nel nome,
  altrimenti l'ultima scelta per quell'elenco (preferenza del telefono). Più screenshot dello stesso elenco
  si uniscono: le parti che si sovrappongono contano una volta sola.
- **Controllo** (`src/core/import-review.js`, `src/views/import.js`): per ogni riga si possono cambiare
  data, descrizione, importo, categoria, tipo (spesa, ricarica, giroconto) e nota. La categoria è suggerita
  dai movimenti già registrati con lo stesso negozio (poi da parole chiave, poi "Altro"), senza servizi
  esterni. Sono fuori dalla selezione, ma si possono includere: le entrate, le righe "Già inserita" (stessa
  carta, data e importo, descrizione simile) e "Forse già inserita" (es. stesso negozio e giorno con
  l'importo corretto a mano).
- **Giroconti.** "Disposizione impartita…" e simili sono un "Possibile giroconto" verso l'altra carta
  (la Buddy per l'MPS e viceversa), fuori dalla selezione finché non rispondi: "Sì, è un giroconto" lo
  include come giroconto (modello e regole di sempre), "No, è una spesa" come spesa. Un giroconto già
  registrato dall'altra parte (stesso importo, entro 3 giorni) risulta "Già registrato come giroconto",
  così non si conta due volte; se sull'altra carta c'è una ricarica/spesa dello stesso importo, la riga lo
  segnala.
- **Prelievi.** "UniCredit Atm n.…", "Prelievo Atm", "Prelevamento", "Prelievo contanti", "Bancomat" (ma non
  "Pagamento Pos Bancomat"/PagoBancomat, che sono acquisti) diventano un "Possibile prelievo" verso i
  Contanti di casa, fuori dalla selezione finché non rispondi "Sì, è un prelievo" o "No, è una spesa". Se la
  carta Contanti non c'è ancora, si crea al salvataggio (serve la rete).
- **Salvataggio.** Un solo `writeBatch` (diviso in blocchi se si superano i 500 documenti), con
  `settings/ledger` aggiornato nello stesso batch se ci sono date più vecchie della finestra in diretta.
  `createdBy` è l'utente collegato e la carta è sempre una delle sue. Nella nota finisce "descrizione ·
  nota" (max 80 caratteri, eventuali numeri di carta o IBAN tolti).

Privacy e costi:

- Gli screenshot restano in memoria il tempo della lettura: non vengono inviati né salvati (né su Firebase
  né nelle cache del telefono). Nessuna API esterna, tutto gratis.
- Worker, motori e dati della lingua stanno nell'app (`docs/budget/ocr/<hash>/`) e si scaricano solo al
  primo uso: circa 3 MB compressi (motore 3,9 MB, 1,5 MB compresso; lingua 1,6 MB). Il service worker li
  tiene in una cache a parte (`bdc-ocr-<hash>`) che resta valida tra un aggiornamento e l'altro finché non
  cambiano: dopo la prima volta l'importazione funziona anche offline.
- L'avvio dell'app non si appesantisce: schermata di importazione e libreria (circa 60 KB) sono un file
  separato, caricato quando la si apre.

Limiti:

- L'OCR può sbagliare: controlla sempre importi e date evidenziati prima di salvare. Funziona meglio con
  screenshot interi, non ritagliati né ingranditi. Le descrizioni troncate dalla banca ("…") restano tali.
- Un elenco alla volta: gli screenshot di un'altra app vengono lasciati da parte.
- Unione: due movimenti identici (stessa data, importo e descrizione) restano due solo se compaiono insieme
  in almeno uno screenshot; se ognuno sta in uno screenshot diverso ne resta uno (controlla il numero).
- Per i movimenti più vecchi della finestra in diretta il controllo dei doppioni scarica lo storico.
- Nessun "Annulla" dopo il salvataggio (come nel resto dell'app): un movimento sbagliato si tocca in Home o
  in Insight e si elimina.

Altre banche: un elenco impaginato come quello di MPS (data sotto ogni movimento) o di Buddybank
(card con la data sotto il nome, o intestazioni per giorno) si legge già, ma viene preso per quello dei due a cui somiglia: controlla la
carta proposta. Per riconoscerlo a parte: parole tipiche in `detectFormat` (`ocr-parse.js`), il nome in
`FORMAT_NAME` (`views/import.js`) e la parola nel nome della carta in `ImportReview.formatOfCard`. Per
un'impaginazione diversa servono regole nuove in `classifyLine`/`parseLines`: aggiungi prima un test in
`test/unit/import.test.mjs` con righe inventate (mai screenshot o dati veri: il repository è pubblico).

## Come è fatta

- `src/core/` — logica pura e testata: importi interi in centesimi (`money.js`), date `YYYY-MM-DD` nel fuso
  Europe/Rome (`dates.js`), "mese di budget" che parte il giorno N, con eventuali mesi personalizzati
  (`cycle.js`: dal 27 dic al 26 gen = "Gennaio"), saldi e statistiche (`calc.js`), CSV per Excel/Numbers
  (`csv.js`), validazione dei documenti letti da Firestore (`model.js`), lettura degli screenshot e righe da
  controllare (`ocr-parse.js`, `import-review.js`, `batch.js`: vedi "Importa da screenshot").
- `src/data/` — `firebase.js` (Auth con persistenza locale, Firestore con cache persistente multi-scheda),
  `repo.js` (l'unico modulo che legge/scrive il database), `store.js` (snapshot in tempo reale → stato
  dell'interfaccia, stato di sincronizzazione), `actions.js` (operazioni dell'utente e messaggi d'errore).
- `src/views/` e `src/ui/` — interfaccia (stessa grafica del prototipo approvato), DOM solo via
  `textContent`/attributi, niente stili inline (CSP), dialoghi nativi accessibili.
- `src/ocr/engine.js` — lettore di testo (Tesseract.js) caricato solo quando si importa uno screenshot.
- `src/sw.js` — service worker: guscio dell'app in cache versionata, pagina "prima la rete", vecchie cache
  cancellate a ogni nuova versione; i file dell'importazione e dell'OCR si salvano solo al primo uso. I dati
  non passano dal service worker: li gestisce Firestore offline.
- Nessuna dipendenza da CDN o servizi di terzi: il Firebase JS SDK e l'OCR sono serviti dall'app. La CSP
  permette solo l'origine dell'app e i tre host di Firebase usati (Firestore, Identity Toolkit, Secure Token).

### Dati su Firestore (collezioni di primo livello)

| Collezione | Documenti |
|---|---|
| `cards` | una carta: `ownerUid`, `ownerId` (`ale`/`giu`), `name`, `style`, `last4` (facoltativo), `initialCents`, `archived`. Mai numero completo, CVV o IBAN. Eccezione: `contanti-casa` (`shared: true`, `initialCents: 0`, senza `ownerId`), la carta Contanti di casa condivisa. |
| `transactions` | un movimento: `type` (`expense`/`income`/`transfer`), `amountCents`, `date` (data vera), `note`, `createdBy`, `authorId`; spese/ricariche `cardId`+`categoryId`; giroconti `fromCardId`+`toCardId`; `recurringId` se da ricorrente. |
| `categories` | categorie condivise (13 predefinite con id fissi, create al primo avvio se la collezione è vuota). |
| `budget` | `total` e `cat_<idCategoria>`: un documento per elemento (`amountCents`). |
| `recurring` | spese ricorrenti: `description`, `cardId`, `categoryId`, `amountCents`, `day`, `handled.<YYYY-MM>` (confermata/saltata in quel mese di budget). |
| `settings` | `profile-<uid>` e `person-<ale/giu>` (chi è chi), `budget-cycle` (`startDay` e `overrides`, condivisi: vedi "Mesi personalizzati"), `ledger` (`version`, vedi sotto). |

Il saldo di una carta non è mai salvato: è sempre `saldo iniziale + ricariche + giroconti in entrata − spese −
giroconti in uscita`.

### Mesi personalizzati (es. la tredicesima)

Un singolo mese di budget può partire in un giorno diverso dal solito. Esempio: la tredicesima arriva il
18 dicembre, quindi "Gennaio 2027" parte il 18 dic (dal 18 dic al 26 gen) invece del 27; "Dicembre" si
accorcia da solo (dal 27 nov al 17 dic) e da "Febbraio" vale di nuovo la regola normale. Le spese restano con
la loro data: cambia solo il mese in cui contano (totali, budget, confronti, grafici, filtri, CSV, ricorrenti).

- Dove: Insight → "Modifica inizio del mese" sul mese mostrato (si può scorrere fino al mese prossimo, per
  prepararlo in anticipo) e Impostazioni → Mese di budget → "Mesi personalizzati" (tocco = modifica o
  "Ripristina il 27", con il giorno normale del momento). Vale per tutti e due, in tempo reale; anche i mesi
  passati si possono cambiare (i totali si ricalcolano).
- Dati: `settings/budget-cycle.overrides` = mappa `{ "YYYY-MM": "YYYY-MM-DD" }`. La chiave è il mese di budget
  (quello in cui il periodo finisce, come nel resto dell'app), il valore il giorno di inizio. Si scrive una
  chiave alla volta (`set` con `merge`, `deleteField()` per il ripristino), quindi due telefoni che cambiano
  mesi diversi non si sovrascrivono. Un documento senza `overrides` funziona esattamente come prima;
  `startDay` resta il giorno normale condiviso. Nessuna collezione nuova e nessun cambio alle regole.
- Coerenza: i mesi non possono sovrapporsi né lasciare buchi, cioè inizio(mese prima) < inizio(mese) <
  inizio(mese dopo), usando gli inizi effettivi. Il foglio mostra l'intervallo ammesso e blocca le date fuori
  ("Il mese deve partire dopo il … e prima del …"); prima di salvare ricontrolla con i dati più recenti.
- Dati incoerenti in lettura (es. due telefoni che cambiano quasi insieme due mesi vicini, o un giorno di
  inizio cambiato dopo): `createCycle` scarta le chiavi/date non valide e, scorrendo i mesi dal più vecchio,
  al primo confine sbagliato ignora una sola data (quella che, tolta, sistema il confine; a parità quella del
  mese più recente). Il risultato dipende solo dai dati, quindi entrambi i telefoni vedono gli stessi mesi.
  La data ignorata resta salvata, è segnalata in Impostazioni ("Non applicato") e si può ripristinare.

### Letture e limiti del piano gratuito

- Listener in tempo reale su `cards`, `categories`, `budget`, `recurring`, `settings` e sui movimenti degli
  ultimi ~6 mesi (dal 1° del mese di 6 mesi fa: bastano per grafici e confronti). Se un mese personalizzato
  tra gli ultimi 6 parte prima, la finestra si allarga da sola fino al 1° del mese in cui parte (e torna
  come prima quando lo si ripristina): i totali dei movimenti più vecchi si rileggono una volta, i saldi restano
  esatti. Cambiare un mese personalizzato non tocca `settings/ledger`: i saldi delle carte non dipendono dai
  mesi di budget.
- I movimenti più vecchi non si rileggono a ogni apertura: i loro totali per carta restano in cache sul
  telefono e si ricalcolano solo a inizio mese o quando qualcuno modifica un movimento vecchio
  (`settings/ledger` cambia nello stesso batch). Lo storico completo si carica solo su richiesta
  ("Carica anche i precedenti").
- Piano Spark: 50.000 letture e 20.000 scritture al giorno. Riaprire l'app dopo più di 30 minuti costa
  circa una lettura per documento nella finestra (es. 150 movimenti al mese → ~1.000 letture): ampiamente
  nei limiti per due persone. Se il limite giornaliero si esaurisse, l'app lo segnala: le modifiche restano
  in coda e i dati ripartono quando si torna nell'app (le quote si azzerano ogni giorno).

## Limiti noti

- Il primo accesso su un telefono richiede la connessione (serve il server per sapere "chi sei").
- Uscire dall'account cancella la copia locale dei dati; se ci sono modifiche non ancora inviate l'app avvisa.
- Senza rete il canale di Firestore prova a contattare `www.google.com` per un test di connettività: la CSP
  lo blocca (nessun dato esce) e Safari/Chrome lo annotano solo nella console sviluppatori.
- Il primo prelievo (creazione della carta Contanti di casa) richiede la connessione; i successivi no.
- Con le regole della 1.2.0 ancora pubblicate, chi ha creato la carta Contanti potrebbe in teoria eliminarla
  o archiviarla fuori dall'app (l'app non lo permette): le regole aggiornate lo impediscono.
- `settings` è scrivibile da entrambi (come da regole): l'associazione persona ↔ account è protetta
  dall'app, non dalle regole.
- In Insight si arriva al massimo al mese prossimo: un mese più lontano si personalizza quando diventa il
  mese prossimo (o dopo, anche quando è già passato).
- Bundle JavaScript di avvio di circa 860 KB (circa 250 KB compressi), quasi tutto SDK Firebase; resta in
  cache dopo la prima apertura. L'importazione da screenshot si scarica a parte, solo quando serve.

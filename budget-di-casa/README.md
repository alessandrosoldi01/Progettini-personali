# Budget di Casa

App per iPhone (PWA) per il budget familiare di Alessandro e Giulia: carte con saldo calcolato, spese,
ricariche, giroconti, budget mensile, spese ricorrenti e Insight con grafici. I dati stanno su Firebase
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
npm test              # test unitari: importi, date, mese di budget, saldi, statistiche, CSV, modello dati
npm run test:rules    # regole Firestore sull'emulatore (uid di prova al posto dei segnaposto)
npm run test:e2e      # Playwright sull'app buildata + emulatori: due telefoni, tempo reale, offline, PWA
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

## Come è fatta

- `src/core/` — logica pura e testata: importi interi in centesimi (`money.js`), date `YYYY-MM-DD` nel fuso
  Europe/Rome (`dates.js`), "mese di budget" che parte il giorno N, con eventuali mesi personalizzati
  (`cycle.js`: dal 27 dic al 26 gen = "Gennaio"), saldi e statistiche (`calc.js`), CSV per Excel/Numbers
  (`csv.js`), validazione dei documenti letti da Firestore (`model.js`).
- `src/data/` — `firebase.js` (Auth con persistenza locale, Firestore con cache persistente multi-scheda),
  `repo.js` (l'unico modulo che legge/scrive il database), `store.js` (snapshot in tempo reale → stato
  dell'interfaccia, stato di sincronizzazione), `actions.js` (operazioni dell'utente e messaggi d'errore).
- `src/views/` e `src/ui/` — interfaccia (stessa grafica del prototipo approvato), DOM solo via
  `textContent`/attributi, niente stili inline (CSP), dialoghi nativi accessibili.
- `src/sw.js` — service worker: guscio dell'app in cache versionata, pagina "prima la rete", vecchie cache
  cancellate a ogni nuova versione. I dati non passano dal service worker: li gestisce Firestore offline.
- Nessuna dipendenza da CDN o servizi di terzi: il Firebase JS SDK è nel bundle. La CSP permette solo
  l'origine dell'app e i tre host di Firebase usati (Firestore, Identity Toolkit, Secure Token).

### Dati su Firestore (collezioni di primo livello)

| Collezione | Documenti |
|---|---|
| `cards` | una carta: `ownerUid`, `ownerId` (`ale`/`giu`), `name`, `style`, `last4` (facoltativo), `initialCents`, `archived`. Mai numero completo, CVV o IBAN. |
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
- `settings` è scrivibile da entrambi (come da regole): l'associazione persona ↔ account è protetta
  dall'app, non dalle regole.
- In Insight si arriva al massimo al mese prossimo: un mese più lontano si personalizza quando diventa il
  mese prossimo (o dopo, anche quando è già passato).
- Import da estratto conto (OCR) non incluso: la struttura (`core/` + `repo.js`) è pronta per aggiungerlo.
- Bundle JavaScript di circa 850 KB (circa 245 KB compressi), quasi tutto SDK Firebase; resta in cache dopo
  la prima apertura.

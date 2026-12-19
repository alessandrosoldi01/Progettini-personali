# Regole Firebase da pubblicare (versione 1.3.0: Contanti di casa)

**Serve ripubblicarle?** Non è obbligatorio: prelievi e carta "Contanti di casa" funzionano anche con le
regole che hai già pubblicato (la carta la crea chi fa il primo prelievo, come una sua carta normale).
È però **consigliato**: le regole nuove impediscono di eliminare per sbaglio la carta condivisa, di cambiarne
il saldo iniziale o di "regalarla", e permettono a tutti e due di aggiornarla.

Se un giorno l'app mostra il messaggio *"Non riesco a creare la carta Contanti di casa: le regole di
Firebase non lo permettono…"*, allora ripubblicarle è **necessario**: segui i passi qui sotto.

## Cosa ti serve

I due UID degli account (li hai già): Firebase Console → **Authentication** → scheda **Users / Utenti** →
colonna **UID utente**. Uno è di Alessandro, l'altro di Giulia.
**Non scrivere mai gli UID in questo repository** (è pubblico): incollali solo nella console.

## Passi (5 minuti)

1. Apri <https://console.firebase.google.com> e scegli il progetto di Budget di Casa.
2. Nel menu a sinistra: **Build → Firestore Database**, poi in alto la scheda **Regole** (Rules).
3. Seleziona tutto il testo che c'è nell'editor (Cmd+A / Ctrl+A) e cancellalo.
4. Copia **tutto** il blocco qui sotto (da `rules_version` all'ultima `}`) e incollalo nell'editor.
5. Nel testo incollato cerca `UID_ALESSANDRO` e sostituiscilo con l'UID di Alessandro; poi cerca
   `UID_GIULIA` e sostituiscilo con l'UID di Giulia. Lascia gli apici: deve diventare per esempio
   `request.auth.uid == 'abc123…'`. Nel codice compaiono una volta ciascuno, nella funzione `isFamily()`; quelli nei commenti in cima
   (righe che iniziano con `//`) non contano e puoi lasciarli così.
6. Premi **Pubblica** (Publish). Se la console segnala un errore, di solito è un apice cancellato per
   sbaglio attorno a un UID: ricontrolla il punto 5.
7. Le regole valgono entro un minuto. Per provare: sull'iPhone fai un prelievo da una tua carta; la carta
   "Contanti" deve comparire su tutti e due i telefoni.

## Testo completo delle regole

```
rules_version = '2';

// Regole di sicurezza Firestore di "Budget di Casa".
//
// PRIMA DI PUBBLICARLE sostituisci i due segnaposto con gli UID reali
// (Firebase Console -> Authentication -> Utenti -> colonna "UID utente").
// Non salvare mai gli UID reali in questo repository pubblico.
//
//   UID_ALESSANDRO -> UID dell'account di Alessandro
//   UID_GIULIA     -> UID dell'account di Giulia
//
// Riassunto:
// - lettura di tutto solo ai due account autorizzati;
// - cards: crea/modifica/elimina solo il titolare (ownerUid == utente collegato);
//   eccezione: la carta "Contanti di casa" (id fisso 'contanti-casa', shared: true) è di entrambi:
//   la crea chi fa il primo prelievo (ownerUid = suo uid, saldo iniziale 0), poi la possono aggiornare
//   tutti e due (senza cambiare ownerUid, shared e saldo iniziale) e nessuno la può eliminare;
//   nessun'altra carta può dichiararsi condivisa;
// - transactions: crea solo chi le registra (createdBy == utente collegato),
//   modifica/elimina solo chi le ha create (vale anche per i movimenti sui Contanti di casa:
//   ognuno registra i suoi prelievi e le sue spese in contanti);
// - categories, budget, recurring, settings: scrivibili da entrambi.
service cloud.firestore {
  match /databases/{database}/documents {

    function isFamily() {
      return request.auth != null
        && (request.auth.uid == 'UID_ALESSANDRO' || request.auth.uid == 'UID_GIULIA');
    }

    // Carta "Contanti di casa": l'unica condivisa, con id fisso.
    function isCashId(id) {
      return id == 'contanti-casa';
    }

    match /cards/{id} {
      allow read: if isFamily();
      allow create: if isFamily()
        && request.resource.data.ownerUid == request.auth.uid
        && (isCashId(id)
          ? (request.resource.data.shared == true
            && request.resource.data.initialCents == 0
            && request.resource.data.archived == false)
          : request.resource.data.get('shared', false) == false);
      allow update: if isFamily()
        && (isCashId(id)
          ? (request.resource.data.shared == true
            && request.resource.data.ownerUid == resource.data.ownerUid
            && request.resource.data.initialCents == resource.data.initialCents)
          : (resource.data.ownerUid == request.auth.uid
            && request.resource.data.ownerUid == request.auth.uid
            && request.resource.data.get('shared', false) == false));
      allow delete: if isFamily() && !isCashId(id) && resource.data.ownerUid == request.auth.uid;
    }

    match /transactions/{id} {
      allow read: if isFamily();
      allow create: if isFamily() && request.resource.data.createdBy == request.auth.uid;
      allow update: if isFamily()
        && resource.data.createdBy == request.auth.uid
        && request.resource.data.createdBy == request.auth.uid;
      allow delete: if isFamily() && resource.data.createdBy == request.auth.uid;
    }

    match /categories/{id} {
      allow read, write: if isFamily();
    }

    match /budget/{id} {
      allow read, write: if isFamily();
    }

    match /recurring/{id} {
      allow read, write: if isFamily();
    }

    match /settings/{id} {
      allow read, write: if isFamily();
    }
  }
}
```

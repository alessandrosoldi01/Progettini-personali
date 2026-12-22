/* Actions: le operazioni dell'utente, tradotte in scritture del repository.
   - L'interfaccia NON aspetta la conferma del server (offline resterebbe bloccata): Firestore applica
     subito la modifica in locale (latency compensation) e la invia appena c'è rete.
   - Se il server rifiuta (es. permessi), Firestore annulla la modifica locale e qui si mostra un
     messaggio chiaro, senza gergo tecnico.
   - Si scrive solo se qualcosa è cambiato. */
import { Calc } from '../core/calc.js';
import { Model } from '../core/model.js';
import { normalizeStart } from '../core/cycle.js';
import { Split } from '../core/split.js';
import { planBatches } from '../core/batch.js';

export function errorMessage(err) {
  const code = (err && err.code) || '';
  switch (code) {
    case 'permission-denied':
      return 'Modifica non consentita: puoi cambiare solo le tue carte e i movimenti che hai registrato tu.';
    case 'unauthenticated':
      return 'Sessione scaduta: esci e accedi di nuovo.';
    case 'resource-exhausted':
      return 'Limite gratuito di oggi raggiunto: le modifiche riprenderanno più tardi.';
    case 'unavailable':
    case 'deadline-exceeded':
      return 'Connessione assente o instabile: riprova quando sei online.';
    case 'failed-precondition':
    case 'aborted':
      return 'Gli stessi dati sono stati appena modificati dall’altro telefono: riprova.';
    case 'not-found':
      return 'Questo elemento non esiste più: forse è stato eliminato dall’altro telefono.';
    case 'bdc/cash-denied':
      return 'Non riesco a creare la carta Contanti di casa: le regole di Firebase non lo permettono. Pubblica le regole aggiornate (istruzioni in REGOLE-DA-PUBBLICARE.md) e riprova.';
    case 'bdc/cash-offline':
      return 'Per il primo prelievo serve la connessione: la carta Contanti di casa si crea online. Riprova quando sei connesso.';
    case 'bdc/person-taken':
      return 'Questa persona è già associata all’altro account.';
    case 'bdc/already-associated':
      return 'Questo account è già associato all’altra persona.';
    default:
      return 'Qualcosa non ha funzionato. Riprova tra poco.';
  }
}

export function createActions({ repo, store, today, onError }) {
  const st = () => store.state;
  const track = p => {
    store.trackWrite(p);
    p.catch(err => onError(errorMessage(err), err));
    return p;
  };
  const me = () => ({ uid: st().uid, personId: st().me });

  return {
    /* ---------------- Transazioni ---------------- */
    addTx(draft) {
      const { uid, personId } = me();
      const id = repo.newTxId();
      const data = Model.txDoc(draft, uid, personId);
      track(repo.addTx(id, data, { bumpLedger: Calc.needsLedgerBump([draft.date], today()) }));
      return id;
    },
    /**
     * Importazione da screenshot: tutte le bozze (già validate) dell'utente collegato, in batch da massimo
     * 500 scritture; i batch con movimenti vecchi aggiornano anche settings/ledger (come addTx).
     */
    importTxs(drafts) {
      const { uid, personId } = me();
      const t = today();
      const items = drafts.map(d => ({ id: repo.newTxId(), data: Model.txDoc(d, uid, personId), date: d.date }));
      for (const b of planBatches(items, chunk => Calc.needsLedgerBump(chunk.map(x => x.date), t))) {
        track(repo.addTxs(b.items, { bumpLedger: b.bump }));
      }
      return items.map(x => x.id);
    },
    /** Quote ricevute o mandate: un solo giroconto per le spese scelte (vedi core/split.js). */
    settleSplits(list, o) {
      const { uid, personId } = me();
      const { id, draft } = Split.settlement(st(), list, o);
      track(repo.addTx(id, Model.txDoc(draft, uid, personId), { bumpLedger: Calc.needsLedgerBump([draft.date], today()) }));
      return draft;
    },
    /** Aggiorna solo i campi cambiati; restituisce false se non c'era niente da salvare. */
    updateTx(original, draft) {
      const patch = Model.txPatch(original, draft);
      if (!Object.keys(patch).length) return false;
      track(repo.updateTx(original.id, patch, { bumpLedger: Calc.needsLedgerBump([original.date, draft.date], today()) }));
      return true;
    },
    deleteTx(t) {
      let unhandle = null;
      if (t.recurringId) {
        const rec = st().recurring.find(r => r.id === t.recurringId);
        const key = Calc.recurringKeyOfTx(rec, t.id);
        if (rec && key) unhandle = { recId: rec.id, key };
      }
      track(repo.deleteTx(t.id, { unhandle, bumpLedger: Calc.needsLedgerBump([t.date], today()) }));
    },

    /**
     * Prima di un prelievo: la carta Contanti di casa esiste? Se no la crea (transazione, serve la rete).
     * Si aspetta l'esito; un rifiuto diventa un errore con un messaggio chiaro (mai un fallimento silenzioso).
     */
    async ensureCashCard() {
      if (Calc.cashCard(st())) return false;
      const p = repo.ensureCashCard(st().uid);
      store.trackWrite(p);
      try {
        return await p;
      } catch (err) {
        const code = (err && err.code) || '';
        const e = new Error(code);
        e.code = code === 'permission-denied' ? 'bdc/cash-denied' : (code === 'unavailable' || code === 'deadline-exceeded') ? 'bdc/cash-offline' : code;
        e.cause = err;
        throw e;
      }
    },

    /* ---------------- Carte (sempre dell'utente collegato) ---------------- */
    createCard(fields) {
      const { uid, personId } = me();
      const id = repo.newCardId();
      // se tutte le mie carte hanno già un ordine scelto a mano, la nuova va in fondo; altrimenti segue la data di creazione
      const mine = Calc.myCards(st(), true);
      const order = mine.length && mine.every(c => Number.isFinite(c.order)) ? Math.max(...mine.map(c => c.order)) + 1 : null;
      track(repo.createCard(id, Model.cardDoc(Object.assign({}, fields, order === null ? {} : { order }), uid, personId)));
      return id;
    },
    /** ids = le mie carte attive nell'ordine voluto. Ritorna false se nulla è cambiato. */
    reorderCards(ids) {
      const mine = new Map(Calc.myCards(st(), true).map(c => [c.id, c]));
      const patches = [];
      ids.forEach((id, i) => { const c = mine.get(id); if (c && c.order !== i) patches.push({ id, order: i }); });
      if (!patches.length) return false;
      track(repo.reorderCards(patches));
      return true;
    },
    updateCard(card, fields) {
      const patch = Model.changed(Object.assign({}, card, { style: card.rawStyle }), fields, ['name', 'style', 'styleSet', 'last4', 'initialCents', 'archived']);
      if (!Object.keys(patch).length) return false;
      track(repo.updateCard(card.id, patch));
      return true;
    },

    /* ---------------- Categorie ---------------- */
    createCategory(fields) {
      const id = repo.newCategoryId();
      const order = st().categories.reduce((m, c) => Math.max(m, c.order || 0), 0) + 1;
      track(repo.createCategory(id, Model.categoryDoc(Object.assign({ order }, fields))));
      return id;
    },
    updateCategory(cat, fields) {
      const patch = Model.changed(cat, fields, ['name', 'icon', 'archived']);
      if (!Object.keys(patch).length) return false;
      track(repo.updateCategory(cat.id, patch));
      return true;
    },
    seedCategories() { return repo.seedCategories(); },

    /* ---------------- Budget ---------------- */
    /** next: { totalCents, byCategory } -> scrive solo gli elementi cambiati (un documento ciascuno). */
    saveBudget(next) {
      const cur = st().budget;
      const changes = [];
      if ((next.totalCents || 0) !== (cur.totalCents || 0)) changes.push({ categoryId: null, amountCents: next.totalCents || 0 });
      const ids = new Set(Object.keys(cur.byCategory).concat(Object.keys(next.byCategory)));
      for (const id of ids) {
        const a = cur.byCategory[id] || 0, b = next.byCategory[id] || 0;
        if (a !== b) changes.push({ categoryId: id, amountCents: b });
      }
      if (!changes.length) return false;
      track(repo.saveBudget(changes));
      return true;
    },

    /* ---------------- Spese ricorrenti ---------------- */
    createRecurring(fields) {
      const id = repo.newRecurringId();
      track(repo.createRecurring(id, Model.recurringDoc(fields), st().uid));
      return id;
    },
    updateRecurring(rec, fields) {
      const patch = Model.changed(rec, Model.recurringDoc(Object.assign({}, rec, fields)), ['description', 'cardId', 'categoryId', 'amountCents', 'day', 'active', 'splitCents']);
      if (!Object.keys(patch).length) return false;
      track(repo.updateRecurring(rec.id, patch));
      return true;
    },
    deleteRecurring(rec) { track(repo.deleteRecurring(rec.id)); },
    confirmRecurring(rec, amountCents, cy) {
      const { uid, personId } = me();
      const t = today();
      const monthKey = cy.key(t);
      const date = Calc.recurringDate(rec, t, cy);
      const txId = repo.newTxId();
      const splitCents = Split.scale(rec.splitCents, rec.amountCents, amountCents);
      const txData = Model.txDoc({ type: 'expense', amountCents, date, cardId: rec.cardId, categoryId: rec.categoryId, note: rec.description, recurringId: rec.id, splitCents }, uid, personId);
      track(repo.confirmRecurring({
        recId: rec.id, txId, txData, monthKey,
        newAmount: amountCents !== rec.amountCents ? amountCents : null,
        newSplit: splitCents,
        prune: Model.handledToPrune(rec.handled, monthKey),
        bumpLedger: Calc.needsLedgerBump([date], t)
      }));
      return txId;
    },
    skipRecurring(rec, cy) {
      const monthKey = cy.key(today());
      track(repo.skipRecurring({ recId: rec.id, monthKey, prune: Model.handledToPrune(rec.handled, monthKey) }));
    },

    /* ---------------- Impostazioni condivise ---------------- */
    setCycleStart(n) {
      const v = normalizeStart(n);
      if (store.settings.cycleSet && v === store.settings.cycleStart) return false;
      track(repo.setCycleStart(v));
      return true;
    },
    /**
     * Inizio personalizzato del mese di budget {y, m}: `date` "YYYY-MM-DD", null = regola normale.
     * Si ricontrolla sul ciclo attuale (che può essere appena cambiato dall'altro telefono): si scrive solo
     * se la data è coerente con i mesi vicini e cambia qualcosa. Restituisce il controllo (cycle.check).
     */
    setMonthStart(y, m, date) {
      const cy = store.cycle();
      const c = cy.check(y, m, date);
      if (c.ok && c.changed) track(repo.setCycleOverride(cy.keyOf(y, m), c.value));
      return c;
    },
    /* ---------------- Viaggi ed eventi (condivisi) ---------------- */
    createTrip(f) { const id = repo.newTripId(); track(repo.saveTrip(id, { name: f.name, from: f.from, to: f.to, auto: f.auto, tx: {} })); return id; },
    updateTrip(trip, f) {
      const patch = Model.changed(trip, f, ['name', 'from', 'to', 'auto']);
      if (!Object.keys(patch).length) return false;
      track(repo.saveTrip(trip.id, patch));
      return true;
    },
    /** marks: { idSpesa: true|false }, solo quelle cambiate. */
    markTrip(trip, marks) { if (!Object.keys(marks).length) return false; track(repo.saveTrip(trip.id, { tx: marks })); return true; },
    deleteTrip(trip) { track(repo.deleteTrip(trip.id)); },

    /** Associazione account -> persona: serve la rete (transazione), quindi qui si aspetta l'esito. */
    claimProfile(personId) {
      const p = repo.claimProfile(st().uid, personId);
      store.trackWrite(p);
      return p;
    }
  };
}

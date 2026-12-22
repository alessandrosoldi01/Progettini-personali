/* Repository Firestore: l'UNICO modulo che legge e scrive il database.
   Collezioni (top-level, come nelle regole): cards, transactions, categories, budget, recurring, settings.
   - Letture in tempo reale con onSnapshot, una per collezione; le transazioni solo dalla finestra in diretta.
   - Scritture: un documento per elemento, solo i campi cambiati; batch/transazioni per le operazioni
     su più documenti. Le promesse si risolvono quando il server conferma (offline restano in attesa:
     l'interfaccia non le aspetta, vedi data/actions.js). */
import {
  collection, doc, query, where, onSnapshot, getDocs, setDoc, updateDoc, writeBatch, runTransaction,
  serverTimestamp, increment, deleteField
} from 'firebase/firestore';
import { DEFAULT_CATEGORIES, SETTINGS_DOCS, CASH_CARD_ID } from '../core/constants.js';
import { Model } from '../core/model.js';

const COL = { cards: 'cards', tx: 'transactions', categories: 'categories', budget: 'budget', recurring: 'recurring', settings: 'settings' };

export class RepoError extends Error {
  constructor(code, message) { super(message || code); this.code = code; }
}

export function createRepo(db) {
  const col = name => collection(db, name);
  const ref = (name, id) => doc(db, name, id);
  const now = () => serverTimestamp();
  const snapDocs = snap => snap.docs.map(d => ({ id: d.id, data: d.data({ serverTimestamps: 'estimate' }) }));
  const ledgerRef = () => ref(COL.settings, SETTINGS_DOCS.ledger);
  const bumpLedger = batch => batch.set(ledgerRef(), { version: increment(1), updatedAt: now() }, { merge: true });

  return {
    /* ---------------- Letture in tempo reale ---------------- */
    /**
     * handlers: { onData(name, docs, meta), onMeta(name, meta), onError(name, err) }
     * name: 'cards' | 'categories' | 'budget' | 'recurring' | 'settings' | 'transactions'
     */
    subscribe(handlers, windowStart) {
      const unsubs = {};
      const listen = (name, q) => {
        let first = true;
        return onSnapshot(q, { includeMetadataChanges: true }, snap => {
          const meta = { fromCache: snap.metadata.fromCache, hasPendingWrites: snap.metadata.hasPendingWrites, size: snap.size };
          const changed = first || snap.docChanges({ includeMetadataChanges: false }).length > 0;
          first = false;
          if (changed) handlers.onData(name, snapDocs(snap), meta);
          else handlers.onMeta(name, meta);
        }, err => handlers.onError(name, err));
      };
      for (const name of ['cards', 'categories', 'budget', 'recurring', 'settings']) unsubs[name] = listen(name, col(COL[name]));
      const txQuery = start => query(col(COL.tx), where('date', '>=', start));
      unsubs.transactions = listen('transactions', txQuery(windowStart));
      return {
        /** Sposta l'inizio della finestra in diretta (cambio di mese): nuovo listener. */
        setWindowStart(start) {
          if (unsubs.transactions) unsubs.transactions();
          unsubs.transactions = listen('transactions', txQuery(start));
        },
        unsubscribe() { for (const k of Object.keys(unsubs)) { try { unsubs[k](); } catch (e) { /* già chiuso */ } } }
      };
    },

    /** Movimenti più vecchi della finestra in diretta (lettura singola, su richiesta). */
    async fetchTxBefore(boundary) {
      const snap = await getDocs(query(col(COL.tx), where('date', '<', boundary)));
      return { docs: snapDocs(snap), fromCache: snap.metadata.fromCache };
    },

    /* ---------------- Transazioni ---------------- */
    newTxId() { return doc(col(COL.tx)).id; },
    addTx(id, data, opts) {
      const b = writeBatch(db);
      b.set(ref(COL.tx, id), Object.assign({}, data, { createdAt: now(), updatedAt: now() }));
      if (opts && opts.bumpLedger) bumpLedger(b);
      return b.commit();
    },
    /** Più movimenti nuovi in un solo batch (importazione): items [{ id, data }], al massimo 499 + ledger. */
    addTxs(items, opts) {
      const b = writeBatch(db);
      for (const it of items) b.set(ref(COL.tx, it.id), Object.assign({}, it.data, { createdAt: now(), updatedAt: now() }));
      if (opts && opts.bumpLedger) bumpLedger(b);
      return b.commit();
    },
    updateTx(id, patch, opts) {
      const b = writeBatch(db);
      b.update(ref(COL.tx, id), Object.assign({}, patch, { updatedAt: now() }));
      if (opts && opts.bumpLedger) bumpLedger(b);
      return b.commit();
    },
    /** Elimina una transazione; se confermava una ricorrente, la rimette "da confermare" per quel mese. */
    deleteTx(id, opts) {
      const o = opts || {};
      const b = writeBatch(db);
      b.delete(ref(COL.tx, id));
      if (o.unhandle) b.update(ref(COL.recurring, o.unhandle.recId), { ['handled.' + o.unhandle.key]: deleteField(), updatedAt: now() });
      if (o.bumpLedger) bumpLedger(b);
      return b.commit();
    },

    /* ---------------- Carte (solo le proprie: ownerUid = utente collegato) ---------------- */
    newCardId() { return doc(col(COL.cards)).id; },
    createCard(id, data) { return setDoc(ref(COL.cards, id), Object.assign({}, data, { createdAt: now(), updatedAt: now() })); },
    updateCard(id, patch) { return updateDoc(ref(COL.cards, id), Object.assign({}, patch, { updatedAt: now() })); },
    /** Salva l'ordine delle carte dell'utente: un solo batch, solo i documenti che cambiano posizione. */
    reorderCards(patches) {
      const b = writeBatch(db);
      for (const p of patches) b.update(ref(COL.cards, p.id), { order: p.order, updatedAt: now() });
      return b.commit();
    },

    /**
     * Carta Contanti di casa (condivisa): id fisso, creata in una transazione solo se manca. Se i due telefoni
     * fanno il primo prelievo nello stesso momento, la seconda transazione la trova già e non scrive nulla.
     * Serve la rete (come "Chi sei?"). Restituisce true se l'ha creata questo telefono.
     */
    ensureCashCard(uid) {
      const r = ref(COL.cards, CASH_CARD_ID);
      return runTransaction(db, async t => {
        const snap = await t.get(r);
        if (snap.exists()) return false;
        t.set(r, Object.assign(Model.cashCardDoc(uid), { createdAt: now(), updatedAt: now() }));
        return true;
      });
    },

    /* ---------------- Categorie ---------------- */
    newCategoryId() { return doc(col(COL.categories)).id; },
    createCategory(id, data) { return setDoc(ref(COL.categories, id), Object.assign({}, data, { createdAt: now(), updatedAt: now() })); },
    updateCategory(id, patch) { return updateDoc(ref(COL.categories, id), Object.assign({}, patch, { updatedAt: now() })); },
    /**
     * Crea le categorie predefinite che mancano, con id deterministici, in una transazione:
     * se i due telefoni partono insieme, la seconda transazione le trova già e non scrive nulla.
     */
    seedCategories() {
      return runTransaction(db, async t => {
        const refs = DEFAULT_CATEGORIES.map(c => ref(COL.categories, c.id));
        const snaps = await Promise.all(refs.map(r => t.get(r)));
        let created = 0;
        DEFAULT_CATEGORIES.forEach((c, i) => {
          if (snaps[i].exists()) return;
          t.set(refs[i], Object.assign(Model.categoryDoc(Object.assign({ order: i }, c)), { createdAt: now(), updatedAt: now() }));
          created += 1;
        });
        return created;
      });
    },

    /* ---------------- Budget: un documento per elemento ("total", "cat_<id>") ---------------- */
    /** changes: [{ categoryId|null, amountCents|0 }] — 0 elimina il documento. */
    saveBudget(changes) {
      const b = writeBatch(db);
      for (const c of changes) {
        const r = ref(COL.budget, Model.budgetDocId(c.categoryId));
        if (c.amountCents > 0) {
          const data = { amountCents: c.amountCents, kind: c.categoryId ? 'category' : 'total', updatedAt: now() };
          if (c.categoryId) data.categoryId = c.categoryId;
          b.set(r, data);
        } else b.delete(r);
      }
      return b.commit();
    },

    /* ---------------- Spese ricorrenti ---------------- */
    newRecurringId() { return doc(col(COL.recurring)).id; },
    createRecurring(id, data, uid) { return setDoc(ref(COL.recurring, id), Object.assign({}, data, { handled: {}, createdBy: uid, createdAt: now(), updatedAt: now() })); },
    updateRecurring(id, patch) { return updateDoc(ref(COL.recurring, id), Object.assign({}, patch, { updatedAt: now() })); },
    deleteRecurring(id) { const b = writeBatch(db); b.delete(ref(COL.recurring, id)); return b.commit(); },
    /** Conferma: crea la spesa e segna il mese come gestito (stesso batch). */
    confirmRecurring({ recId, txId, txData, monthKey, newAmount, newSplit, prune, bumpLedger: bump }) {
      const b = writeBatch(db);
      b.set(ref(COL.tx, txId), Object.assign({}, txData, { createdAt: now(), updatedAt: now() }));
      const patch = { ['handled.' + monthKey]: { s: 'confirmed', tx: txId }, updatedAt: now() };
      if (newAmount) { patch.amountCents = newAmount; patch.splitCents = newSplit || 0; }
      for (const k of prune || []) patch['handled.' + k] = deleteField();
      b.update(ref(COL.recurring, recId), patch);
      if (bump) bumpLedger(b);
      return b.commit();
    },
    skipRecurring({ recId, monthKey, prune }) {
      const patch = { ['handled.' + monthKey]: { s: 'skipped' }, updatedAt: now() };
      for (const k of prune || []) patch['handled.' + k] = deleteField();
      return updateDoc(ref(COL.recurring, recId), patch);
    },

    /* ---------------- Impostazioni condivise ---------------- */
    setCycleStart(startDay) {
      return setDoc(ref(COL.settings, SETTINGS_DOCS.cycle), { startDay, updatedAt: now() }, { merge: true });
    },
    /**
     * Inizio personalizzato di UN mese di budget: overrides.<YYYY-MM> = "YYYY-MM-DD" (null = torna alla regola
     * normale, la chiave si cancella). set con merge tocca solo quella chiave della mappa, funziona anche se il
     * documento non esiste ancora e offline; le chiavi "YYYY-MM" non contengono punti, quindi sono un solo campo.
     */
    setCycleOverride(monthKey, date) {
      return setDoc(ref(COL.settings, SETTINGS_DOCS.cycle), { overrides: { [monthKey]: date === null ? deleteField() : date }, updatedAt: now() }, { merge: true });
    },
    /* ---------------- Viaggi ed eventi: un documento settings/trip-<id> ciascuno ---------------- */
    newTripId() { return doc(col(COL.settings)).id; },
    /** Merge: cambia solo i campi passati (in `tx` solo le spese passate), così i due telefoni non si sovrascrivono. */
    saveTrip(id, data) { return setDoc(ref(COL.settings, SETTINGS_DOCS.tripPrefix + id), Object.assign({}, data, { updatedAt: now() }), { merge: true }); },
    deleteTrip(id) { const b = writeBatch(db); b.delete(ref(COL.settings, SETTINGS_DOCS.tripPrefix + id)); return b.commit(); },
    /**
     * "Chi sei?": associa questo account a una persona, una sola volta.
     * La transazione usa settings/person-<persona> come prenotazione, così due telefoni non possono
     * scegliere la stessa persona nello stesso momento.
     */
    claimProfile(uid, personId) {
      const lockRef = ref(COL.settings, SETTINGS_DOCS.personPrefix + personId);
      const profRef = ref(COL.settings, SETTINGS_DOCS.profilePrefix + uid);
      return runTransaction(db, async t => {
        const [lock, prof] = await Promise.all([t.get(lockRef), t.get(profRef)]);
        if (lock.exists() && lock.data().uid !== uid) throw new RepoError('bdc/person-taken');
        if (prof.exists() && prof.data().personId && prof.data().personId !== personId) throw new RepoError('bdc/already-associated');
        t.set(lockRef, { uid, personId, updatedAt: now() });
        t.set(profRef, { uid, personId, createdAt: now() });
      });
    }
  };
}

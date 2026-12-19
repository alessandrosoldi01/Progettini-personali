/* Regole di sicurezza (firestore.rules del repository, con uid di prova al posto dei segnaposto)
   verificate nell'emulatore Firestore, anche con le scritture vere dell'app (src/data/repo.js).
   Esecuzione: npm run test:rules (avvia da solo gli emulatori). */
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where } from 'firebase/firestore';
import { PROJECT_ID, rulesWith } from '../helpers/emulators.mjs';
import { createRepo } from '../../src/data/repo.js';
import { Model } from '../../src/core/model.js';
import { DEFAULT_CATEGORIES } from '../../src/core/constants.js';

const A = 'test-uid-ale', G = 'test-uid-giu', X = 'test-uid-intruder';
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { host: '127.0.0.1', port: 8080, rules: await rulesWith(A, G) }
  });
});
after(async () => { if (env) await env.cleanup(); });

const card = (ownerUid, ownerId, extra) => Object.assign({ ownerUid, ownerId, name: 'Carta', style: 'aurora', last4: '', initialCents: 1000, archived: false }, extra);
const tx = (createdBy, extra) => Object.assign({ createdBy, authorId: createdBy === A ? 'ale' : 'giu', type: 'expense', amountCents: 500, date: '2026-12-01', cardId: 'ca', categoryId: 'alimentari', note: '' }, extra);

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async c => {
    const db = c.firestore();
    await setDoc(doc(db, 'cards/ca'), card(A, 'ale'));
    await setDoc(doc(db, 'cards/cg'), card(G, 'giu', { style: 'orchidea' }));
    await setDoc(doc(db, 'transactions/ta'), tx(A));
    await setDoc(doc(db, 'transactions/tg'), tx(G, { cardId: 'cg' }));
    await setDoc(doc(db, 'recurring/r1'), { description: 'Luce', cardId: 'cg', categoryId: 'bollette', amountCents: 4000, day: 5, active: true, handled: {}, createdBy: A });
    await setDoc(doc(db, 'settings/budget-cycle'), { startDay: 27 });
    await setDoc(doc(db, 'settings/profile-' + A), { uid: A, personId: 'ale' });
    await setDoc(doc(db, 'settings/person-ale'), { uid: A, personId: 'ale' });
  });
});

const dbOf = uid => (uid ? env.authenticatedContext(uid).firestore() : env.unauthenticatedContext().firestore());

test('lettura: solo i due account autorizzati', async () => {
  for (const name of ['cards', 'transactions', 'categories', 'budget', 'recurring', 'settings']) {
    await assertSucceeds(getDocs(collection(dbOf(A), name)));
    await assertSucceeds(getDocs(collection(dbOf(G), name)));
    await assertFails(getDocs(collection(dbOf(X), name)));
    await assertFails(getDocs(collection(dbOf(null), name)));
  }
  await assertSucceeds(getDocs(query(collection(dbOf(G), 'transactions'), where('date', '>=', '2026-06-01'))));
});

test('carte: ognuno crea, modifica ed elimina solo le proprie', async () => {
  const a = dbOf(A), x = dbOf(X);
  await assertSucceeds(setDoc(doc(a, 'cards/n1'), card(A, 'ale')));
  await assertFails(setDoc(doc(a, 'cards/n2'), card(G, 'giu')));
  await assertSucceeds(updateDoc(doc(a, 'cards/ca'), { name: 'Nuovo nome', archived: true }));
  await assertFails(updateDoc(doc(a, 'cards/cg'), { name: 'Non mia' }));
  await assertSucceeds(updateDoc(doc(a, 'cards/ca'), { order: 1 })); // riordino delle proprie carte
  await assertFails(updateDoc(doc(a, 'cards/cg'), { order: 0 })); // non si riordinano le carte dell'altro
  await assertFails(updateDoc(doc(a, 'cards/ca'), { ownerUid: G })); // non si regala una carta
  await assertFails(deleteDoc(doc(a, 'cards/cg')));
  await assertSucceeds(deleteDoc(doc(a, 'cards/n1')));
  await assertFails(setDoc(doc(x, 'cards/n3'), card(X, 'ale')));
});

test('movimenti: crea solo chi li registra, modifica/elimina solo l\'autore', async () => {
  const a = dbOf(A), g = dbOf(G);
  await assertSucceeds(setDoc(doc(a, 'transactions/n1'), tx(A)));
  await assertFails(setDoc(doc(a, 'transactions/n2'), tx(G)));
  // giroconto verso la carta dell'altra persona: consentito (lo registra chi lo fa)
  await assertSucceeds(setDoc(doc(a, 'transactions/n3'), tx(A, { type: 'transfer', cardId: null, categoryId: null, fromCardId: 'ca', toCardId: 'cg' })));
  await assertSucceeds(updateDoc(doc(a, 'transactions/ta'), { amountCents: 650 }));
  await assertFails(updateDoc(doc(a, 'transactions/tg'), { amountCents: 1 }));
  await assertFails(updateDoc(doc(a, 'transactions/ta'), { createdBy: G }));
  await assertFails(deleteDoc(doc(a, 'transactions/tg')));
  await assertFails(deleteDoc(doc(g, 'transactions/ta')));
  await assertSucceeds(deleteDoc(doc(g, 'transactions/tg')));
});

test('categorie, budget, ricorrenti, impostazioni: scrivibili da entrambi, non da estranei', async () => {
  for (const uid of [A, G]) {
    const d = dbOf(uid);
    await assertSucceeds(setDoc(doc(d, 'categories/k-' + uid), { name: 'Animali', icon: 'heart', kind: 'expense', archived: false, order: 20 }));
    await assertSucceeds(setDoc(doc(d, 'budget/total'), { amountCents: 180000, kind: 'total' }));
    await assertSucceeds(updateDoc(doc(d, 'recurring/r1'), { amountCents: 4100 }));
    await assertSucceeds(setDoc(doc(d, 'settings/budget-cycle'), { startDay: 25 }, { merge: true }));
  }
  const x = dbOf(X);
  await assertFails(setDoc(doc(x, 'categories/k-x'), { name: 'X', icon: 'tag', kind: 'expense' }));
  await assertFails(setDoc(doc(x, 'budget/total'), { amountCents: 1 }));
  await assertFails(deleteDoc(doc(x, 'recurring/r1')));
  await assertFails(setDoc(doc(x, 'settings/profile-' + X), { uid: X, personId: 'giu' }));
});

test('scritture dell\'app (repo.js) compatibili con le regole', async () => {
  const ra = createRepo(dbOf(A)), rg = createRepo(dbOf(G));
  // movimento vecchio: batch con l'aggiornamento di settings/ledger
  const id = ra.newTxId();
  await assertSucceeds(ra.addTx(id, Model.txDoc({ type: 'expense', amountCents: 3250, date: '2025-01-10', cardId: 'ca', categoryId: 'alimentari', note: 'Spesa' }, A, 'ale'), { bumpLedger: true }));
  await assertSucceeds(ra.updateTx(id, { amountCents: 3300 }, { bumpLedger: true }));
  await assertFails(rg.updateTx(id, { amountCents: 1 }, {}));
  await assertFails(rg.deleteTx(id, {}));
  await assertSucceeds(ra.deleteTx(id, { bumpLedger: true }));
  const ledger = await getDoc(doc(dbOf(A), 'settings/ledger'));
  assert.equal(ledger.data().version, 3);
  // carte
  const cid = ra.newCardId();
  await assertSucceeds(ra.createCard(cid, Model.cardDoc({ name: 'Revolut', style: 'oceano', last4: '1234', initialCents: 5000 }, A, 'ale')));
  await assertSucceeds(ra.updateCard(cid, { initialCents: 6000 }));
  await assertFails(rg.updateCard(cid, { name: 'Rubata' }));
  // ricorrente sulla carta di Giulia: la conferma Giulia (spesa + mese gestito nello stesso batch)
  const txId = rg.newTxId();
  await assertSucceeds(rg.confirmRecurring({ recId: 'r1', txId, txData: Model.txDoc({ type: 'expense', amountCents: 4200, date: '2026-12-05', cardId: 'cg', categoryId: 'bollette', note: 'Luce', recurringId: 'r1' }, G, 'giu'), monthKey: '2026-12', newAmount: 4200, prune: [], bumpLedger: false }));
  await assertSucceeds(rg.deleteTx(txId, { unhandle: { recId: 'r1', key: '2026-12' } }));
  await assertSucceeds(ra.skipRecurring({ recId: 'r1', monthKey: '2026-12', prune: [] }));
  // budget, ciclo, categorie predefinite
  await assertSucceeds(ra.saveBudget([{ categoryId: null, amountCents: 150000 }, { categoryId: 'alimentari', amountCents: 50000 }]));
  await assertSucceeds(rg.saveBudget([{ categoryId: 'alimentari', amountCents: 0 }]));
  await assertSucceeds(rg.setCycleStart(1));
  assert.equal(await ra.seedCategories(), DEFAULT_CATEGORIES.length);
  assert.equal(await rg.seedCategories(), 0); // il secondo telefono non crea doppioni
});

test('"Chi sei?": una persona per account, mai la stessa per due account', async () => {
  const rg = createRepo(dbOf(G)), ra = createRepo(dbOf(A));
  await assert.rejects(rg.claimProfile(G, 'ale'), e => e.code === 'bdc/person-taken');
  await assertSucceeds(rg.claimProfile(G, 'giu'));
  await assert.rejects(rg.claimProfile(G, 'ale'), e => e.code === 'bdc/person-taken' || e.code === 'bdc/already-associated');
  await assert.rejects(ra.claimProfile(A, 'giu'), e => e.code === 'bdc/person-taken');
  await assertSucceeds(ra.claimProfile(A, 'ale')); // ripetere la stessa scelta è innocuo
  await assertFails(createRepo(dbOf(X)).claimProfile(X, 'giu'));
});

/* ---------------- Contanti di casa (carta condivisa, 1.3.0) ---------------- */
test('Contanti di casa: una sola carta condivisa, usabile da entrambi, non eliminabile', async () => {
  const a = dbOf(A), g = dbOf(G), x = dbOf(X);
  const ra = createRepo(a), rg = createRepo(g);
  await assertFails(createRepo(x).ensureCashCard(X));
  // creazione idempotente: il primo la crea, il secondo la trova già
  assert.equal(await ra.ensureCashCard(A), true);
  assert.equal(await rg.ensureCashCard(G), false);
  const snap = await getDoc(doc(a, 'cards/contanti-casa'));
  assert.equal(snap.data().ownerUid, A);
  assert.equal(snap.data().shared, true);
  // entrambi la possono aggiornare (es. nome/stile), ma non cambiarne titolare, natura o saldo iniziale
  await assertSucceeds(updateDoc(doc(g, 'cards/contanti-casa'), { style: 'notte' }));
  await assertFails(updateDoc(doc(g, 'cards/contanti-casa'), { ownerUid: G }));
  await assertFails(updateDoc(doc(a, 'cards/contanti-casa'), { shared: false }));
  await assertFails(updateDoc(doc(g, 'cards/contanti-casa'), { initialCents: 100000 }));
  await assertFails(updateDoc(doc(x, 'cards/contanti-casa'), { style: 'aurora' }));
  await assertFails(deleteDoc(doc(a, 'cards/contanti-casa')));
  await assertFails(deleteDoc(doc(g, 'cards/contanti-casa')));
  // movimenti: A preleva dalla sua carta, G spende in contanti; ognuno resta autore dei suoi
  await assertSucceeds(setDoc(doc(a, 'transactions/w1'), tx(A, { type: 'transfer', cardId: null, categoryId: null, fromCardId: 'ca', toCardId: 'contanti-casa', amountCents: 10000 })));
  await assertSucceeds(setDoc(doc(g, 'transactions/c1'), tx(G, { cardId: 'contanti-casa', amountCents: 3000 })));
  await assertFails(updateDoc(doc(a, 'transactions/c1'), { amountCents: 1 }));
  await assertFails(deleteDoc(doc(g, 'transactions/w1')));
});

test('Contanti di casa: nessun\'altra carta può dichiararsi condivisa o nascere con saldo iniziale', async () => {
  const a = dbOf(A), g = dbOf(G);
  await assertFails(setDoc(doc(a, 'cards/finta'), card(A, 'ale', { shared: true })));
  await assertFails(updateDoc(doc(a, 'cards/ca'), { shared: true }));
  await assertFails(setDoc(doc(a, 'cards/contanti-casa'), card(A, null, { shared: true, initialCents: 5000 })));
  await assertFails(setDoc(doc(a, 'cards/contanti-casa'), card(G, null, { shared: true, initialCents: 0 })));
  await assertFails(setDoc(doc(a, 'cards/contanti-casa'), card(A, null, { initialCents: 0 })));
  await assertSucceeds(setDoc(doc(g, 'cards/contanti-casa'), Model.cashCardDoc(G)));
});

test('Contanti di casa: funziona anche con le regole della versione 1.2.0 (senza ripubblicarle)', async () => {
  // regole precedenti: la carta la crea chi preleva per primo (ownerUid = suo uid), i movimenti hanno createdBy
  const old = (await rulesWith(A, G))
    .replace(/\/\/ Carta "Contanti di casa"[\s\S]*?match \/cards\/\{id\} \{[\s\S]*?\n    \}\n/, `match /cards/{id} {
      allow read: if isFamily();
      allow create: if isFamily() && request.resource.data.ownerUid == request.auth.uid;
      allow update: if isFamily() && resource.data.ownerUid == request.auth.uid && request.resource.data.ownerUid == request.auth.uid;
      allow delete: if isFamily() && resource.data.ownerUid == request.auth.uid;
    }
`);
  assert.ok(!old.includes('isCashId(id)'), 'sostituzione delle regole di prova non riuscita');
  const env2 = await initializeTestEnvironment({ projectId: PROJECT_ID + '-old', firestore: { host: '127.0.0.1', port: 8080, rules: old } });
  try {
    await env2.withSecurityRulesDisabled(async c => { await setDoc(doc(c.firestore(), 'cards/ca'), card(A, 'ale')); });
    const a = env2.authenticatedContext(A).firestore(), g = env2.authenticatedContext(G).firestore();
    assert.equal(await createRepo(a).ensureCashCard(A), true);
    assert.equal(await createRepo(g).ensureCashCard(G), false);
    await assertSucceeds(setDoc(doc(a, 'transactions/w1'), tx(A, { type: 'transfer', cardId: null, categoryId: null, fromCardId: 'ca', toCardId: 'contanti-casa', amountCents: 10000 })));
    await assertSucceeds(setDoc(doc(g, 'transactions/c1'), tx(G, { cardId: 'contanti-casa', amountCents: 3000 })));
  } finally { await env2.clearFirestore(); await env2.cleanup(); }
});

/* Prelievi e carta "Contanti di casa" condivisa (1.3.0): saldo, visibilità, Insight, budget, CSV, modello,
   import da screenshot e creazione idempotente. Dati inventati. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Calc } from '../../src/core/calc.js';
import { Model } from '../../src/core/model.js';
import { Csv } from '../../src/core/csv.js';
import { createCycle } from '../../src/core/cycle.js';
import { CASH_CARD_ID } from '../../src/core/constants.js';
import { parseLines } from '../../src/core/ocr-parse.js';
import { ImportReview } from '../../src/core/import-review.js';
import { createActions } from '../../src/data/actions.js';
import { baseState, E, I, T, UID_A, UID_G } from './fixtures.mjs';

const cy27 = createCycle(27);
const TODAY = '2026-12-12';
const C = CASH_CARD_ID;
// carta creata da Giulia: per l'app resta di famiglia (shared, nessun titolare)
const cashCard = () => Model.card(C, Object.assign(Model.cashCardDoc(UID_G), { createdAt: 5 }), { [UID_A]: 'ale', [UID_G]: 'giu' });
const withCash = (txs, extra) => {
  const s = baseState(txs, extra);
  s.cards = s.cards.concat([cashCard()]);
  return s;
};

test('modello: la carta Contanti è condivisa solo con il suo id fisso, senza titolare', () => {
  const c = cashCard();
  assert.deepEqual([c.id, c.shared, c.ownerId, c.name, c.initialCents, c.archived], [C, true, null, 'Contanti', 0, false]);
  const fake = Model.card('altra', Object.assign(Model.cashCardDoc(UID_G)), { [UID_G]: 'giu' });
  assert.equal(fake.shared, false, 'shared altrove si ignora');
  assert.equal(fake.ownerId, 'giu');
  assert.deepEqual(Model.cashCardDoc(UID_A), { shared: true, ownerUid: UID_A, name: 'Contanti', style: 'smeraldo', last4: '', initialCents: 0, archived: false });
});

test('prelievo = giroconto verso i Contanti: saldo, etichetta, non è una spesa né conta nel budget', () => {
  const s = withCash([
    T('2026-12-02', 'a-intesa', C, 10000),
    E('2026-12-03', C, 'alimentari', 3000, 'Mercato', UID_G),
    E('2026-12-04', 'a-intesa', 'casa', 2000)
  ], { budget: { totalCents: 50000, byCategory: { alimentari: 10000 } } });
  const [w, cashSpend] = s.transactions;
  assert.equal(Calc.isWithdrawal(w), true);
  assert.equal(Calc.isWithdrawal(T('2026-12-02', 'a-intesa', 'g-carta', 1)), false);
  assert.equal(Calc.isWithdrawal(T('2026-12-02', C, 'a-intesa', 1)), false, 'rimettere in banca non è un prelievo');
  assert.equal(Calc.txLabel(w), 'Prelievo');
  assert.equal(Calc.txLabel(cashSpend), 'Spesa');
  assert.equal(Calc.cashBalance(s), 7000);
  assert.equal(Calc.cardBalance(Calc.card(s, 'a-intesa'), s.transactions), 50000 - 10000 - 2000);
  // speso del mese: spesa in contanti sì, prelievo no
  assert.equal(Calc.sumExpenses(s.transactions, '2026-11-27', '2026-12-26'), 5000);
  assert.deepEqual(Calc.byCategory(s, s.transactions, '2026-11-27', '2026-12-26').map(r => [r.categoryId, r.cents]), [['alimentari', 3000], ['casa', 2000]]);
  // la spesa in contanti è di chi l'ha registrata (Giulia)
  assert.deepEqual(Calc.splitByPerson(s, s.transactions, '2026-11-27', '2026-12-26').map(p => p.cents), [2000, 3000]);
  assert.deepEqual(Calc.txPersons(s, cashSpend), ['giu']);
  // totale famiglia invariato dal prelievo; totali personali senza i contanti
  assert.equal(Calc.familyTotal(s), 50000 + 35000 + 40000 - 2000 - 3000);
  assert.equal(Calc.personTotal(s, 'ale'), 50000 + 35000 - 12000);
  // confronto con il mese prima: il prelievo non pesa
  const cmp = Calc.samePeriod(s.transactions, TODAY, cy27);
  assert.equal(cmp.current, 5000);
});

test('visibilità: Contanti in Home e nei selettori solo con saldo ≠ 0 (anche negativo), mai tra le "mie" carte', () => {
  const s = withCash([T('2026-12-02', 'a-intesa', C, 5000)], { uid: UID_G, me: 'giu' });
  assert.equal(Calc.cashVisible(s), true);
  assert.deepEqual(Calc.walletCards(s).map(c => c.id), ['g-carta', C], 'anche per chi non ha prelevato');
  assert.deepEqual(Calc.walletCards(s, 0).map(c => c.id), [C, 'g-carta'], 'Contanti per primi, se scelto');
  assert.deepEqual(Calc.walletCards(s, 9).map(c => c.id), ['g-carta', C], 'posizione oltre la fine: in fondo');
  assert.ok(!Calc.myCards(s, true).some(c => c.id === C), 'Giulia l’ha creata ma non è "sua"');
  assert.equal(Calc.canEditCard(Calc.card(s, C), UID_G), false);
  assert.ok(Calc.activeCards(s).some(c => c.id === C));
  assert.ok(!Calc.activeCards(s, 'giu').some(c => c.id === C));
  // speso tutto: sparisce
  s.transactions.push(E('2026-12-03', C, 'svago', 5000, '', UID_G));
  assert.equal(Calc.cashBalance(s), 0);
  assert.equal(Calc.cashVisible(s), false);
  assert.deepEqual(Calc.walletCards(s).map(c => c.id), ['g-carta']);
  assert.ok(!Calc.activeCards(s).some(c => c.id === C));
  assert.equal(Calc.canUseForEntry(s, Calc.card(s, C), UID_G, null), false);
  assert.equal(Calc.canUseForEntry(s, Calc.card(s, C), UID_G, C), true, 'modifica di un movimento già sui contanti');
  // movimenti fuori ordine tra i telefoni: saldo negativo, la carta resta visibile
  s.transactions.push(E('2026-12-04', C, 'svago', 1500, '', UID_A));
  assert.equal(Calc.cashBalance(s), -1500);
  assert.equal(Calc.cashVisible(s), true);
  // nuovo prelievo: ricompare con il saldo giusto
  s.transactions.push(T('2026-12-05', 'g-carta', C, 1500, '', UID_G));
  assert.equal(Calc.cashVisible(s), false);
  s.transactions.push(T('2026-12-06', 'g-carta', C, 2000, '', UID_G));
  assert.equal(Calc.cashBalance(s), 2000);
  assert.equal(Calc.cashVisible(s), true);
  // movimenti vecchi riassunti in preSums: contano nel saldo
  const s2 = withCash([], { preSums: Calc.preSumsFrom([T('2026-01-02', 'a-intesa', C, 4000)]) });
  assert.equal(Calc.cashBalance(s2), 4000);
  assert.equal(Calc.cashVisible(s2), true);
  // carta non ancora creata
  assert.equal(Calc.cashVisible(baseState([])), false);
  assert.ok(Calc.card(Calc.withCash(baseState([])), C), 'stato di validazione per il primo prelievo');
});

test('validazione: spese sui Contanti consentite a entrambi, prelievo verso Contanti valido', () => {
  const s = withCash([T('2026-12-02', 'a-intesa', C, 5000)], { uid: UID_G, me: 'giu' });
  assert.deepEqual(Calc.validateTx(s, { type: 'expense', amountCents: 1000, date: TODAY, cardId: C, categoryId: 'alimentari', note: '' }, TODAY, { uid: UID_G }), []);
  assert.deepEqual(Calc.validateTx(s, { type: 'transfer', amountCents: 1000, date: TODAY, fromCardId: 'g-carta', toCardId: C, note: '' }, TODAY, { uid: UID_G }), []);
  assert.equal(Calc.validateTx(s, { type: 'expense', amountCents: 1000, date: TODAY, cardId: 'a-intesa', categoryId: 'alimentari', note: '' }, TODAY, { uid: UID_G })[0].field, 'card');
  const fresh = baseState([]);
  const draft = { type: 'transfer', amountCents: 1000, date: TODAY, fromCardId: 'a-intesa', toCardId: C, note: '' };
  assert.equal(Calc.validateTx(fresh, draft, TODAY, { uid: UID_A }).length, 1, 'senza carta Contanti');
  assert.deepEqual(Calc.validateTx(Calc.withCash(fresh), draft, TODAY, { uid: UID_A }), []);
});

test('Insight: riquadro Contanti solo con un prelievo nel periodo o saldo ≠ 0; spesi per persona', () => {
  const s = withCash([
    T('2026-11-10', 'a-intesa', C, 2000),              // mese di budget precedente (Novembre)
    E('2026-11-20', C, 'svago', 2000, '', UID_A),      // contanti finiti a novembre
    T('2026-12-01', 'a-intesa', C, 10000),             // Dicembre (27 nov - 26 dic)
    E('2026-12-02', C, 'alimentari', 3000, '', UID_G),
    E('2026-12-03', C, 'ristoranti', 1000, '', UID_A),
    T('2026-12-04', C, 'a-revolut', 2000)              // rimessi in banca
  ]);
  const dec = cy27.range(2026, 12);
  const c = Calc.cashSummary(s, s.transactions, dec.from, dec.to);
  assert.deepEqual([c.withdrawn, c.spent, c.deposited, c.balance, c.show], [10000, 4000, 2000, 4000, true]);
  assert.deepEqual(c.byPerson.map(p => [p.personId, p.cents]), [['ale', 1000], ['giu', 3000]]);
  // mese senza prelievi ma con contanti rimasti: si mostra
  const jan = cy27.range(2027, 1);
  assert.equal(Calc.cashSummary(s, s.transactions, jan.from, jan.to).show, true);
  // saldo a zero e nessun prelievo nel periodo: niente riquadro
  const s0 = withCash([T('2026-10-01', 'a-intesa', C, 1000), E('2026-10-02', C, 'svago', 1000)]);
  assert.equal(Calc.cashSummary(s0, s0.transactions, dec.from, dec.to).show, false);
  // prelievo nel periodo anche se poi speso tutto: si mostra
  const oct = cy27.range(2026, 10);
  assert.equal(Calc.cashSummary(s0, s0.transactions, oct.from, oct.to).show, true);
  // filtri: "Solo prelievi" e ricerca per etichetta
  const f = Object.assign(Calc.defaultFilters(), { period: 'all', categoryId: '__withdrawal' });
  assert.equal(Calc.filterTxs(s, s.transactions, f, TODAY, cy27).length, 2);
  const q = Object.assign(Calc.defaultFilters(), { period: 'all', q: 'prelievo' });
  assert.equal(Calc.filterTxs(s, s.transactions, q, TODAY, cy27).length, 2);
});

test('CSV: i prelievi hanno il tipo "Prelievo", le spese in contanti sono di chi le ha registrate', () => {
  const s = withCash([T('2026-12-01', 'a-intesa', C, 10000), E('2026-12-02', C, 'alimentari', 3000, '', UID_G)]);
  const lines = Csv.build(s, s.transactions, cy27).slice(1).split('\r\n');
  assert.equal(lines[1], '02/12/2026;Spesa;Giulia;Contanti;Alimentari;;-30,00;;;Dicembre 2026;Giulia');
  assert.equal(lines[2], '01/12/2026;Prelievo;Alessandro;Carta Intesa;;;100,00;Carta Intesa;Contanti;Dicembre 2026;Alessandro');
});

test('import: i prelievi bancomat diventano "Possibile prelievo" verso i Contanti (da confermare)', () => {
  const s = baseState([], { windowStart: '2026-06-01', cards: [
    { id: 'a-mps', ownerUid: UID_A, ownerId: 'ale', name: 'MPS Conto', style: 'oceano', last4: '', initialCents: 100000, archived: false },
    { id: 'a-buddy', ownerUid: UID_A, ownerId: 'ale', name: 'Buddybank', style: 'notte', last4: '', initialCents: 0, archived: false }
  ] });
  for (const d of ['UniCredit Atm n.4821', 'Prelievo Atm', 'Prelievo contanti', 'Prelevamento Bancomat', 'BANCOMAT', 'ATM Intesa'])
    assert.equal(ImportReview.isWithdrawalLike(d, null, -1), true, d);
  for (const d of ['Pagamento Pos Bancomat Conad', 'PagoBancomat Esselunga', 'Atmosfera Bar', 'Apple Pay - Pagamento Nfc'])
    assert.equal(ImportReview.isWithdrawalLike(d, null, -1), false, d);
  assert.equal(ImportReview.isWithdrawalLike('Prelievo Atm', null, 1), false, 'le entrate non sono prelievi');
  const rows = parseLines(['UniCredit Atm n.4821 -100,00 €', '11/12/2026', 'Pagam. Mastercard/Maestro -18,60 €', '10/12/2026'], { today: TODAY }).rows;
  const items = ImportReview.annotate(ImportReview.build(rows, { state: s, cardId: 'a-mps', format: 'mps', index: null }), { state: s, cardId: 'a-mps', today: TODAY });
  assert.deepEqual(items.map(i => [i.type, i.peerId, i.withdrawal, i.proposed, i.selected]), [
    ['transfer', C, true, true, false], ['expense', null, false, false, true]
  ]);
  const d = ImportReview.toDraft(items[0], 'a-mps');
  assert.deepEqual([d.type, d.fromCardId, d.toCardId, d.amountCents], ['transfer', 'a-mps', C, 10000]);
  assert.equal(Calc.isWithdrawal(d), true);
  assert.deepEqual(Calc.validateTx(Calc.withCash(s), d, TODAY, { uid: UID_A }), []);
  // "No, è una spesa": spesa normale con categoria suggerita
  items[0].type = 'expense';
  assert.equal(ImportReview.toDraft(items[0], 'a-mps').categoryId, 'altro');
  // già registrato come prelievo: doppione
  const s2 = Object.assign({}, s, { cards: s.cards.concat([cashCard()]), transactions: [T('2026-12-11', 'a-mps', C, 10000)] });
  const again = ImportReview.annotate(ImportReview.build(rows.slice(0, 1), { state: s2, cardId: 'a-mps', format: 'mps', index: null }), { state: s2, cardId: 'a-mps', today: TODAY });
  assert.equal(again[0].status, 'dup');
  assert.equal(again[0].statusMsg, 'Già registrato come prelievo');
});

test('creazione della carta Contanti: una volta sola, errori chiari (rete, regole)', async () => {
  let calls = 0, fail = null;
  const repo = { ensureCashCard: async () => { calls += 1; if (fail) throw Object.assign(new Error(fail), { code: fail }); return true; } };
  const store = { state: baseState([]), trackWrite: p => p };
  const actions = createActions({ repo, store, today: () => TODAY, onError: () => {} });
  assert.equal(await actions.ensureCashCard(), true);
  assert.equal(calls, 1);
  fail = 'permission-denied';
  await assert.rejects(actions.ensureCashCard(), e => e.code === 'bdc/cash-denied');
  fail = 'unavailable';
  await assert.rejects(actions.ensureCashCard(), e => e.code === 'bdc/cash-offline');
  // carta già presente (anche se creata dall'altro telefono): nessuna scrittura
  store.state = withCash([]);
  assert.equal(await actions.ensureCashCard(), false);
  assert.equal(calls, 3);
});

test('REGOLE-DA-PUBBLICARE.md contiene esattamente firestore.rules (con i segnaposto, mai UID veri)', async () => {
  const fs = await import('node:fs/promises');
  const rules = await fs.readFile(new URL('../../firestore.rules', import.meta.url), 'utf8');
  const md = await fs.readFile(new URL('../../REGOLE-DA-PUBBLICARE.md', import.meta.url), 'utf8');
  assert.ok(md.includes('```\n' + rules.trimEnd() + '\n```'), 'testo delle regole non aggiornato nel file da pubblicare');
  assert.ok(rules.includes("'UID_ALESSANDRO'") && rules.includes("'UID_GIULIA'"));
});

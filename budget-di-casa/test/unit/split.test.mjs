/* Spese condivise: quote, saldo con giroconto, ricorrenti, "chi ha speso", bonifici letti dagli screenshot. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Split } from '../../src/core/split.js';
import { Calc } from '../../src/core/calc.js';
import { Model } from '../../src/core/model.js';
import { ImportReview } from '../../src/core/import-review.js';

const today = '2026-12-11';
const T = (id, d) => Model.tx(id, Object.assign({ date: '2026-12-01', note: '', createdBy: 'uA', authorId: 'ale' }, d), {});
const state = txs => ({ uid: 'uA', me: 'ale', profiles: {}, history: null, windowStart: '2026-06-01', recurring: [], preSums: {},
  cards: [{ id: 'mps', ownerUid: 'uA', ownerId: 'ale', name: 'MPS', archived: false, initialCents: 100000 }, { id: 'giu', ownerUid: 'uG', ownerId: 'giu', name: 'Conto Giulia', archived: false, initialCents: 100000 }, { id: 'contanti-casa', shared: true, ownerUid: 'uA', ownerId: null, name: 'Contanti', archived: false, initialCents: 0 }],
  categories: [{ id: 'casa', name: 'Casa', icon: 'home', kind: 'expense' }, { id: 'altro-entrate', name: 'Altro', icon: 'tag', kind: 'income' }], transactions: txs });
const rent = o => T('affitto', Object.assign({ type: 'expense', amountCents: 80000, cardId: 'mps', categoryId: 'casa', note: 'Affitto', splitCents: 40000 }, o));
const settle = (s, list, o) => { const x = Split.settlement(s, list, Object.assign({ fromId: 'giu', toId: 'mps', date: today }, o)); return Model.tx(x.id, Model.txDoc(x.draft, 'uG', 'giu'), {}); };

test('affitto condiviso: intero sulla carta, poi la quota rientra; la spesa di casa resta una', () => {
  let s = state([rent()]);
  assert.equal(Calc.cardBalance(s.cards[0], s.transactions, {}), 20000);
  const o = Split.open(s, 'ale', 'in'); assert.equal(Split.total(o), 40000);
  assert.equal(Split.total(Split.open(s, 'giu', 'out')), 40000); assert.equal(Split.open(s, 'ale', 'out').length, 0); assert.equal(Split.open(s, 'giu', 'in').length, 0);
  s = state([rent(), settle(s, o)]);
  assert.equal(Split.open(s, 'ale', 'in').length, 0);
  assert.equal(Calc.cardBalance(s.cards[0], s.transactions, {}), 60000); assert.equal(Calc.cardBalance(s.cards[1], s.transactions, {}), 60000);
  assert.equal(Calc.sumExpenses(s.transactions, '2026-11-27', '2026-12-26'), 80000);
});
test('più spese in un giroconto solo; eliminarlo o correggerlo riapre le quote', () => {
  const base = [rent(), T('cena', { type: 'expense', amountCents: 3251, cardId: 'mps', categoryId: 'casa', splitCents: Split.half(3251) })], s = state(base), o = Split.open(s, 'ale', 'in');
  assert.equal(Split.total(o), 41625); const g = settle(s, o); assert.equal(g.amountCents, 41625); assert.match(g.note, /2 spese/);
  assert.equal(Split.open(state(base.concat(g)), 'ale', 'in').length, 0); assert.equal(Split.open(state(base), 'ale', 'in').length, 2);
  const one = settle(s, [o.find(x => x.tx.id === 'affitto')]); assert.equal(Split.total(Split.open(state(base.concat(Object.assign({}, one, { amountCents: 30000 }))), 'ale', 'in')), 10000 + 1625);
});
test('toccato da tutti e due i telefoni: stesso id, nessun doppione', () => {
  const s = state([rent()]), o = Split.open(s, 'ale', 'in');
  assert.equal(settle(s, o).id, settle(s, Split.open(s, 'giu', 'out')).id); assert.ok(Model.isId(settle(s, o).id));
  const s2 = state([rent({ splitCents: 50000 }), settle(s, o)]), o2 = Split.open(s2, 'ale', 'in'); assert.equal(Split.total(o2), 10000); assert.notEqual(settle(s2, o2).id, settle(s, o).id);
});
test('Contanti di casa e dati strani: nessuna quota', () => {
  assert.equal(Split.open(state([rent({ cardId: 'contanti-casa' })]), 'ale', 'in').length, 0);
  assert.equal(rent({ splitCents: 'x' }).splitCents, 0); assert.equal(rent({ splitCents: 90000 }).splitCents, 80000); assert.equal(rent({ splitCents: -5 }).splitCents, 0);
  assert.equal('splitCents' in Model.txDoc({ type: 'expense', amountCents: 1, splitCents: 0 }, 'u', 'ale'), false);
});
test('ricorrente: la quota segue l’importo confermato', () => {
  assert.equal(Split.scale(40000, 80000, 90001), 45000); assert.equal(Split.scale(30000, 80000, 40000), 15000); assert.equal(Split.scale(0, 80000, 100), 0);
  assert.equal(Model.recurring('r', { description: 'Affitto', amountCents: 80000, day: 1, cardId: 'mps', splitCents: 40000 }).splitCents, 40000);
  assert.equal(Model.recurring('r', { description: 'Affitto', amountCents: 80000, day: 1, cardId: 'mps' }).splitCents, 0);
});
test('chi ha speso: la quota va a chi la deve', () => {
  const by = l => Object.fromEntries(Calc.splitByPerson(state(l), l, '2026-11-27', '2026-12-26').map(x => [x.personId, x.cents]));
  assert.deepEqual(by([rent()]), { ale: 40000, giu: 40000 }); assert.deepEqual(by([rent({ splitCents: undefined })]), { ale: 80000, giu: 0 });
});
test('screenshot: il bonifico della quota si riconosce, si chiede, e non si conta due volte', () => {
  const row = { date: '2026-12-10', desc: 'Bonifico da Giulia', method: '', cents: 40000, sign: 1 };
  const run = s => { const it = ImportReview.build([row], { state: s, cardId: 'mps', format: 'mps', index: null }); ImportReview.annotate(it, { state: s, cardId: 'mps', today }); return it[0]; };
  const s = state([rent()]), it = run(s); assert.deepEqual(it.quota.settles, { affitto: 40000 }); assert.equal(it.quota.peerId, 'giu'); assert.equal(it.selected, false);
  Object.assign(it, { type: 'transfer', peerId: it.quota.peerId, settles: it.quota.settles, answered: true });
  const d = ImportReview.toDraft(it, 'mps'); assert.equal(d.fromCardId, 'giu'); assert.equal(Split.open(state([rent(), Model.tx('n', Model.txDoc(d, 'uA', 'ale'), {})]), 'ale', 'in').length, 0);
  const done = run(state([rent(), settle(s, Split.open(s, 'ale', 'in'))])); assert.equal(done.quota, null); assert.equal(done.selected, false);
});

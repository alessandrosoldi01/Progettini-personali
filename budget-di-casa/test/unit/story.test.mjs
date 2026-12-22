/* "Il nostro mese": quali schermate escono, con quali numeri, e cosa si salta quando un dato manca. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { StoryData } from '../../src/core/story.js';
import { Calc } from '../../src/core/calc.js';
import { createCycle } from '../../src/core/cycle.js';
import { DEFAULT_CATEGORIES } from '../../src/core/constants.js';

const cy = createCycle(27), today = '2027-02-01', gen = { y: 2027, m: 1 }; // Gennaio: 27 dic - 26 gen
let n = 0;
const exp = (date, cents, cat) => ({ id: 'x' + (n += 1), type: 'expense', date, amountCents: cents, categoryId: cat || 'alimentari', cardId: 'c', authorId: 'ale' });
const state = o => Object.assign({ transactions: [], history: null, windowStart: '2026-08-27', categories: DEFAULT_CATEGORIES.map(c => ({ ...c, archived: false })), budget: { totalCents: 0, byCategory: {} } }, o);
const kinds = (s, m) => StoryData.slides(s, m || gen, today, cy).map(x => x.kind);
const freeze = o => { Object.values(o).forEach(v => { if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); freeze(v); } }); return Object.freeze(o); };

test('mese completo: tutte le schermate, con i numeri di Insight', () => {
  const s = freeze(state({ transactions: [exp('2026-12-27', 10000), exp('2027-01-26', 5000, 'casa'), exp('2027-01-27', 99999), exp('2026-12-01', 20000),
    { id: 'g', type: 'transfer', date: '2027-01-02', amountCents: 7777, fromCardId: 'a', toCardId: 'b' }, { id: 'i', type: 'income', date: '2027-01-02', amountCents: 5555, categoryId: 'stipendio', cardId: 'c' }],
  budget: { totalCents: 20000, byCategory: { casa: 5000, alimentari: 9000, svago: 3000 } } }));
  const l = StoryData.slides(s, gen, today, cy), g = k => l.find(x => x.kind === k), r = cy.range(2027, 1);
  assert.deepEqual(l.map(x => x.kind), ['cover', 'total', 'category', 'compare', 'goals', 'end']);
  assert.equal(g('total').cents, Calc.sumExpenses(s.transactions, r.from, r.to));
  assert.deepEqual([g('total').cents, g('total').count, g('total').perDay], [15000, 2, Math.round(15000 / 31)]);
  assert.deepEqual([g('category').name, g('category').cents, g('category').share, g('category').next.map(x => x.name)], ['Alimentari', 10000, '67%', ['Casa']]);
  assert.deepEqual([g('compare').previous, g('compare').current, g('compare').diff, g('compare').direction], [20000, 15000, -5000, 'down']);
  assert.deepEqual(g('goals').goals.map(x => [x.name, x.left]), [['Budget del mese', 5000], ['Svago', 3000]]); // Alimentari superato e Casa al 100% (per Insight è superato): non se ne parla
});
test('mese senza spese: nessuna storia', () => {
  assert.deepEqual(kinds(state()), []);
  assert.deepEqual(kinds(state({ transactions: [{ id: 'i', type: 'income', date: '2027-01-02', amountCents: 5555, categoryId: 'stipendio', cardId: 'c' }] })), []);
});
test('dati mancanti: la schermata si salta', () => {
  assert.deepEqual(kinds(state({ transactions: [exp('2027-01-10', 100)] })), ['cover', 'total', 'category', 'end']);
  assert.deepEqual(kinds(state({ transactions: [exp('2027-01-10', 100, 'cancellata')] })), ['cover', 'total', 'end']);
  // budget superato: niente schermata degli obiettivi, nessun rimprovero
  assert.ok(!kinds(state({ transactions: [exp('2027-01-10', 900)], budget: { totalCents: 500, byCategory: {} } })).includes('goals'));
});
test('mese in corso o non caricato: non disponibile; mese prima non caricato: senza confronto', () => {
  const t = [exp('2027-01-30', 100), exp('2026-09-01', 100), exp('2026-08-28', 100)];
  assert.deepEqual(kinds(state({ transactions: t }), { y: 2027, m: 2 }), []);
  assert.deepEqual(kinds(state({ transactions: t, windowStart: '2026-09-27' }), { y: 2026, m: 9 }), []);
  assert.deepEqual(kinds(state({ transactions: t }), { y: 2026, m: 9 }), ['cover', 'total', 'category', 'end']);
  assert.deepEqual(kinds(state({ transactions: [], history: t.concat(exp('2026-08-01', 50)) }), { y: 2026, m: 9 }), ['cover', 'total', 'category', 'compare', 'end']);
});
test('obiettivi solo per il mese appena finito (i budget non hanno uno storico)', () => {
  const s = state({ transactions: [exp('2026-12-01', 100)], budget: { totalCents: 5000, byCategory: {} } });
  assert.ok(!kinds(s, { y: 2026, m: 12 }).includes('goals'));
});
test('ultimo giorno del mese: ancora in corso; il giorno dopo si apre', () => {
  const s = state({ transactions: [exp('2027-01-10', 100)] });
  assert.equal(StoryData.available(s, gen, '2027-01-26', cy), false);
  assert.equal(StoryData.available(s, gen, '2027-01-27', cy), true);
});

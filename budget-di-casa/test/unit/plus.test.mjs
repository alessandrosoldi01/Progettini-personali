/* Funzioni in più (1.5): quanto spendere oggi, previsione, frase, viaggi, scontrini, stile delle carte, anno. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Plan } from '../../src/core/plan.js';
import { parseReceipt, amountsOf, mergeReceipts } from '../../src/core/receipt.js';
import { CardStyle } from '../../src/core/card-style.js';
import { Model } from '../../src/core/model.js';
import { StoryData } from '../../src/core/story.js';
import { createCycle } from '../../src/core/cycle.js';

const cy = createCycle(27), today = '2026-12-11'; // Dicembre: 27 nov – 26 dic (30 giorni), oggi è il 15°
let n = 0;
const ex = (date, amountCents, o) => Object.assign({ id: 'e' + (++n), type: 'expense', date, amountCents, cardId: 'c', categoryId: 'svago', note: '', createdBy: 'u' }, o);
const state = (transactions, o) => Object.assign({ uid: 'u', me: 'ale', cards: [{ id: 'c', ownerUid: 'u', ownerId: 'ale', name: 'C', archived: false }], categories: [{ id: 'svago', name: 'Svago', icon: 'ticket', kind: 'expense' }, { id: 'casa', name: 'Casa', icon: 'home', kind: 'expense' }],
  transactions, history: null, windowStart: '2026-06-01', budget: { totalCents: 100000, byCategory: {} }, recurring: [], trips: [], profiles: {} }, o);
const rec = o => Object.assign({ id: 'r', description: 'Affitto', amountCents: 20000, day: 20, cardId: 'c', categoryId: 'casa', active: true, handled: {} }, o);

test('oggi: budget meno spese e ricorrenti, diviso i giorni che restano', () => {
  const p = Plan.today(state([ex('2026-12-01', 32000), ex(today, 1000)], { recurring: [rec()] }), today, cy);
  assert.equal(p.days, 16); assert.equal(p.quota, 3000); assert.equal(p.left, 2000); assert.equal(p.state, 'ok');
  assert.equal(p.tomorrow, Math.floor(47000 / 15));
});
test('oggi: oltre la quota, budget finito, senza budget, ultimo giorno', () => {
  assert.equal(Plan.today(state([ex(today, 90000)]), today, cy).state, 'done');
  const o = Plan.today(state([ex('2026-12-01', 120000)]), today, cy); assert.equal(o.state, 'over'); assert.equal(o.tomorrow, 0);
  assert.equal(Plan.today(state([], { budget: { totalCents: 0, byCategory: {} } }), today, cy), null);
  const l = Plan.today(state([ex('2026-12-01', 40000)]), '2026-12-26', cy); assert.equal(l.days, 1); assert.equal(l.left, 60000); assert.equal(l.tomorrow, null);
});
test('oggi: confermare una ricorrente non cambia la quota', () => {
  const a = Plan.today(state([], { recurring: [rec({ day: 11 })] }), today, cy);
  const b = Plan.today(state([ex(today, 20000, { recurringId: 'r' })], { recurring: [rec({ day: 11, handled: { '2026-12': { s: 'confirmed', tx: 'x' } } })] }), today, cy);
  assert.equal(a.left, b.left);
});
test('previsione: le ricorrenti non si moltiplicano; niente nei primi giorni', () => {
  const s = state([ex('2026-11-28', 20000, { recurringId: 'r' }), ex('2026-12-01', 30000)], { recurring: [rec({ id: 'q', amountCents: 5000 })] });
  assert.equal(Plan.forecast(s, today, cy).cents, 60000 + 20000 + 5000);
  assert.equal(Plan.forecast(s, '2026-11-30', cy), null);
});
test('frase: in linea, rallentare, superato, mese passato, mese vuoto', () => {
  const sel = { y: 2026, m: 12 }, h = (t, o) => Plan.headline(state(t, o), sel, today, cy);
  assert.equal(h([ex('2026-12-01', 48000)]).tone, 'ok'); assert.equal(h([ex('2026-12-01', 70000)]).tone, 'warn');
  assert.equal(h([ex('2026-12-01', 100000)]).tone, 'over'); assert.equal(h([]), null);
  const past = Plan.headline(state([ex('2026-11-01', 5000), ex('2026-10-01', 9000)]), { y: 2026, m: 11 }, today, cy);
  assert.match(past.title, /40\s€ in meno di ottobre/); assert.equal(past.tone, 'ok');
  const u = h([ex('2026-10-01', 5000), ex('2026-11-01', 5000), ex('2026-12-01', 12000)]); assert.match(u.text, /Svago sopra il solito di 70\s€/);
});
test('calendario: stati e costo annuo', () => {
  const c = Plan.calendar(state([], { recurring: [rec(), rec({ id: 'a', day: 5 }), rec({ id: 'b', day: 6, handled: { '2026-12': { s: 'confirmed' } } }), rec({ id: 'x', active: false })] }), today, cy);
  assert.deepEqual(c.items.map(x => x.state), ['due', 'done', 'next']); assert.equal(c.month, 60000); assert.equal(c.year, 720000); assert.equal(c.left, 40000);
});
test('viaggi: date, scelte a mano, ricorrenti fuori, documento malformato scartato', () => {
  const t = Model.trip('t', { name: 'Grecia', from: '2026-12-01', to: '2026-12-04', auto: true, tx: { fuori: true, dentro: false, strano: 'si' } });
  assert.deepEqual(t.tx, { fuori: true, dentro: false });
  const s = state([ex('2026-12-02', 1000), ex('2026-12-02', 500, { id: 'dentro' }), ex('2026-11-10', 7000, { id: 'fuori' }), ex('2026-12-03', 9000, { recurringId: 'r' }), Object.assign(ex('2026-12-02', 1), { type: 'income' })]);
  const x = Plan.trip(s, t, today); assert.equal(x.total, 8000); assert.equal(x.days, 4); assert.equal(x.perDay, 2000); assert.equal(x.status, 'past');
  for (const bad of [{}, { name: 'a', from: '2026-12-04', to: '2026-12-01' }, { name: '', from: '2026-12-01', to: '2026-12-01' }]) assert.equal(Model.trip('t', bad), null);
});
test('scontrini: totale, data e negozio', () => {
  assert.deepEqual(amountsOf('1.234,56 e 12 ,30 IVA 22,00%'), [123456, 1230]);
  const r = parseReceipt(['DOCUMENTO COMMERCIALE', 'CONAD CITY', 'Via Roma 1', 'P.IVA 01234567890', 'PANE 2,40', 'LATTE 1,60', 'SUBTOTALE 4,00', 'TOTALE COMPLESSIVO 4,00', 'di cui IVA 0,36', 'CONTANTI 10,00', 'RESTO 6,00', '11/12/2026 18:42'], today);
  assert.deepEqual(r, { total: 400, sure: true, date: '2026-12-11', shop: 'Conad City' });
  assert.equal(parseReceipt(['TOTALE EURO', '23,90', 'data 10-12-26'], today).total, 2390);
  const n = parseReceipt(['Bar', 'caffe 1,20', 'cornetto 1,50', 'Contanti 50,00', 'Resto 47,30', '13/12/2026'], today); assert.equal(n.sure, false); assert.equal(n.total, 150); assert.equal(n.date, null);
  assert.equal(parseReceipt(['TOTALE 56,06', 'Pagamento elettronico 50,00'], today).sure, false);
  assert.equal(parseReceipt([], today).total, null);
  const A = { total: 5000, sure: true, date: '2026-02-11', shop: '' }, B = { total: 5606, sure: false, date: today, shop: 'Eni' };
  assert.deepEqual(mergeReceipts(A, B), { total: 5000, sure: true, date: today, shop: 'Eni' });
  assert.equal(mergeReceipts(A, Object.assign({}, B, { sure: true })).sure, false); assert.equal(mergeReceipts({ total: null, sure: false, date: null, shop: '' }, A).total, 5000);
});
test('stile delle carte: MPS e Buddybank da sole, la scelta a mano vince', () => {
  const c = (name, o, id) => Model.card(id || 'k', Object.assign({ ownerUid: 'u', name, style: 'aurora' }, o), {}).style;
  assert.equal(c('MPS'), 'mps'); assert.equal(c('Monte dei Paschi'), 'mps'); assert.equal(c('Conto corrente'), 'mps'); assert.equal(c('Buddybank'), 'buddy'); assert.equal(c('Conto corrente Buddy'), 'buddy'); assert.equal(c('Spese quotidiane'), 'buddy');
  assert.equal(c('Postepay'), 'aurora'); assert.equal(c('MPS', { style: 'oceano', styleSet: true }), 'oceano');
  CardStyle.hints = { buddy: 'k' }; assert.equal(c('Conto'), 'buddy'); CardStyle.hints = {};
  assert.equal(c('X', { style: 'x mt-olo co-viola di-onde' }), 'x mt-olo co-viola di-onde'); assert.equal(c('X', { style: 'x mt-olo co-viola di-onde sr-only' }), 'aurora');
});
test('anno: totali, mesi, categorie, viaggi e immagine senza importi', () => {
  const s = state([ex('2026-10-01', 30000), ex('2026-11-05', 10000), ex('2026-12-01', 20000), ex('2025-12-01', 999)], { trips: [{ id: 't', name: 'Roma', from: '2026-11-04', to: '2026-11-06', auto: true, tx: {} }] });
  const l = StoryData.yearSlides(s, 2026, today, cy), k = x => l.find(d => d.kind === x);
  assert.deepEqual(l.map(d => d.kind), ['cover', 'total', 'months', 'category', 'trips', 'yend']);
  assert.equal(k('total').cents, 60000); assert.equal(k('months').top.name, 'ottobre'); assert.equal(k('months').low.name, 'novembre'); assert.equal(k('trips').trips[0].cents, 10000); assert.equal(k('cover').open, true);
  assert.deepEqual(StoryData.yearSlides(s, 2024, today, cy), []);
});

test('incassi: percentuale spesa, solo ricariche del mese, senza giroconti', () => {
  const inc = (date, amountCents) => ex(date, amountCents, { type: 'income' }), tr = { id: 'g', type: 'transfer', date: today, amountCents: 99900, fromCardId: 'c', toCardId: 'd' };
  const sh = l => Plan.incomeShare(state(l), { y: 2026, m: 12 }, cy);
  assert.deepEqual(sh([inc('2026-11-27', 200000), inc('2026-11-26', 70000), inc('2026-12-27', 70000), tr, ex(today, 90000), ex('2026-11-26', 5000)]), { spent: 90000, income: 200000, pct: 45, left: 110000 });
  assert.equal(sh([ex(today, 500), tr]).pct, null);
  assert.equal(sh([inc(today, 100000), ex(today, 99900)]).pct, 99); assert.equal(sh([inc(today, 100000), ex(today, 100000)]).pct, 100); assert.equal(sh([inc(today, 100000), ex(today, 100001)]).pct, 101);
  assert.equal(sh([inc(today, 100000), ex(today, 100)]).pct, 1); assert.equal(sh([inc(today, 100000)]).pct, 0);
});

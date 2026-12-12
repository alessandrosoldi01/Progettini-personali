import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Csv } from '../../src/core/csv.js';
import { Model } from '../../src/core/model.js';
import { createCycle } from '../../src/core/cycle.js';
import { baseState, E, T, I, UID_A, UID_G } from './fixtures.mjs';

const cy27 = createCycle(27);

test('CSV: BOM, separatore ;, colonna "Mese di budget", importi con virgola e segno', () => {
  const st = baseState([
    E('2026-12-27', 'a-intesa', 'altro', 123456, '=SOMMA(A1;"x")'),
    T('2026-12-20', 'a-intesa', 'g-carta', 10000, 'Spese di casa'),
    I('2026-12-26', 'g-carta', 'stipendio', 198000, '', UID_G)
  ]);
  const csv = Csv.build(st, st.transactions, cy27);
  assert.equal(csv.charCodeAt(0), 0xFEFF);
  const lines = csv.slice(1).split('\r\n');
  assert.equal(lines[0], 'Data;Tipo;Persona;Carta;Categoria;Nota;Importo;Da carta;A carta;Mese di budget;Registrata da');
  assert.equal(lines[1], '27/12/2026;Spesa;Alessandro;Carta Intesa;Altro;"\'=SOMMA(A1;""x"")";-1234,56;;;Gennaio 2027;Alessandro');
  assert.equal(lines[2], '26/12/2026;Ricarica;Giulia;Carta Giulia;Stipendio;;1980,00;;;Dicembre 2026;Giulia');
  assert.equal(lines[3], '20/12/2026;Giroconto;Alessandro;Carta Intesa;;Spese di casa;100,00;Carta Intesa;Carta Giulia;Dicembre 2026;Alessandro');
  assert.equal(lines.filter(Boolean).length, 4);
  assert.ok(csv.endsWith('\r\n'));
  assert.equal(Csv.text('-5'), "'-5");
  assert.equal(Csv.text('a\nb'), '"a\nb"');
});

test('Model: documenti malformati scartati, testi ripuliti', () => {
  const profiles = { [UID_A]: 'ale' };
  assert.equal(Model.card('c1', { name: 'X' }, profiles), null, 'senza ownerUid');
  assert.equal(Model.card('c1', { ownerUid: UID_A, name: '   ' }, profiles), null, 'senza nome');
  const c = Model.card('c1', { ownerUid: UID_A, name: ' Carta\u0007 ', style: 'hack" onload=', last4: '12345', initialCents: 1.5, archived: 'yes' }, profiles);
  assert.deepEqual([c.ownerId, c.name, c.style, c.last4, c.initialCents, c.archived], ['ale', 'Carta', 'aurora', '', 0, false]);
  assert.equal(Model.card('c2', { ownerUid: 'altro', ownerId: 'giu', name: 'Y' }, profiles).ownerId, 'giu', 'fallback sul campo ownerId');
  assert.equal(Model.tx('t1', { type: 'expense', amountCents: -5, date: '2026-12-01', cardId: 'c1' }), null);
  assert.equal(Model.tx('t1', { type: 'expense', amountCents: 5.5, date: '2026-12-01', cardId: 'c1' }), null);
  assert.equal(Model.tx('t1', { type: 'expense', amountCents: 5, date: '2026-13-01', cardId: 'c1' }), null);
  assert.equal(Model.tx('t1', { type: 'bonifico', amountCents: 5, date: '2026-12-01', cardId: 'c1' }), null);
  assert.equal(Model.tx('t1', { type: 'transfer', amountCents: 5, date: '2026-12-01', fromCardId: 'c1' }), null);
  const t = Model.tx('t1', { type: 'expense', amountCents: 3250, date: '2026-12-01', cardId: 'c1', categoryId: 'casa', note: 'x'.repeat(200), createdBy: UID_A, createdAt: { toMillis: () => 42 } }, profiles);
  assert.equal(t.note.length, 80);
  assert.equal(t.createdAt, 42);
  assert.equal(t.authorId, 'ale');
  assert.equal(Model.category('k', { name: 'Gatti', kind: 'expense', icon: '<script>' }).icon, 'tag');
  assert.equal(Model.category('k', { name: 'Gatti', kind: 'altro' }), null);
  assert.equal(Model.recurring('r', { description: 'Affitto', amountCents: 100, day: 32, cardId: 'c' }), null);
  const r = Model.recurring('r', { description: 'Affitto', amountCents: 100, day: 1, cardId: 'c', handled: { '2027-01': { s: 'confirmed', tx: 't1' }, 'bad': { s: 'x' }, '2026-12': { s: 'nope' } } });
  assert.deepEqual(r.handled, { '2027-01': { s: 'confirmed', tx: 't1' } });
});

test('Model: budget (un documento per elemento) e impostazioni condivise', () => {
  const b = Model.budget([
    { id: 'total', data: { amountCents: 180000 } },
    { id: 'cat_alimentari', data: { categoryId: 'alimentari', amountCents: 40000 } },
    { id: 'cat_svago', data: { categoryId: 'altro', amountCents: 2000 } },
    { id: 'cat_casa', data: { categoryId: 'casa', amountCents: 0 } }
  ]);
  assert.deepEqual(b, { totalCents: 180000, byCategory: { alimentari: 40000 } });
  assert.equal(Model.budgetDocId('svago'), 'cat_svago');
  const s = Model.settings([
    { id: 'profile-' + UID_A, data: { uid: UID_A, personId: 'ale' } },
    { id: 'profile-intruso', data: { uid: 'altro', personId: 'giu' } },
    { id: 'person-ale', data: { uid: UID_A } },
    { id: 'budget-cycle', data: { startDay: 5 } },
    { id: 'ledger', data: { version: 3 } }
  ]);
  assert.deepEqual(s.profiles, { [UID_A]: 'ale' });
  assert.deepEqual(s.claims, { ale: UID_A });
  assert.equal(s.cycleStart, 5);
  assert.equal(s.ledgerVersion, 3);
  assert.equal(Model.settings([{ id: 'budget-cycle', data: { startDay: 31 } }]).cycleStart, 27);
  assert.equal(Model.personTakenBy(s, 'ale', UID_G), UID_A, 'Alessandro è già associato');
  assert.equal(Model.personTakenBy(s, 'ale', UID_A), null, 'a me stesso: libero');
  assert.equal(Model.personTakenBy(s, 'giu', UID_G), null);
});

test('Model: scritture con soli campi consentiti e solo i campi cambiati', () => {
  const d = Model.txDoc({ type: 'expense', amountCents: 3250, date: '2026-12-11', cardId: 'c1', categoryId: 'casa', note: ' Pranzo ', extra: 'x' }, UID_A, 'ale');
  assert.deepEqual(d, { type: 'expense', amountCents: 3250, date: '2026-12-11', note: 'Pranzo', createdBy: UID_A, authorId: 'ale', cardId: 'c1', categoryId: 'casa' });
  const g = Model.txDoc({ type: 'transfer', amountCents: 100, date: '2026-12-11', fromCardId: 'a', toCardId: 'b' }, UID_G, 'giu');
  assert.equal(g.createdBy, UID_G);
  assert.equal(g.cardId, undefined);
  const orig = { type: 'expense', amountCents: 3250, date: '2026-12-11', note: 'Pranzo', cardId: 'c1', categoryId: 'casa' };
  assert.deepEqual(Model.txPatch(orig, Object.assign({}, orig, { amountCents: 4000 })), { amountCents: 4000 });
  assert.deepEqual(Model.txPatch(orig, Object.assign({}, orig)), {}, 'nessun cambiamento = nessuna scrittura');
  assert.deepEqual(Model.handledToPrune({ '2026-01': 1, '2026-02': 1, '2026-03': 1, '2026-04': 1, '2026-05': 1, '2026-06': 1 }, '2026-07'), ['2026-01']);
  assert.deepEqual(Model.handledToPrune({ '2026-01': 1 }, '2026-02'), []);
});

test('CSV e impostazioni con i mesi personalizzati', () => {
  const cyT = createCycle(27, { '2027-01': '2026-12-18' });
  const st = baseState([E('2026-12-20', 'a-intesa', 'casa', 500), E('2026-12-17', 'a-intesa', 'casa', 300)]);
  const lines = Csv.build(st, st.transactions, cyT).slice(1).split('\r\n');
  assert.ok(lines[1].startsWith('20/12/2026;') && lines[1].includes(';Gennaio 2027;'), lines[1]);
  assert.ok(lines[2].startsWith('17/12/2026;') && lines[2].includes(';Dicembre 2026;'), lines[2]);
  // Model.settings tiene solo chiavi e date valide; senza "overrides" la mappa è vuota
  const s = Model.settings([{ id: 'budget-cycle', data: { startDay: 27, overrides: { '2027-01': '2026-12-18', '2027-02': 'x', 'mese': '2026-12-01', '2027-13': '2027-01-01', '2027-03': 5 } } }]);
  assert.deepEqual(s.cycleOverrides, { '2027-01': '2026-12-18' });
  assert.equal(s.cycleStart, 27);
  assert.deepEqual(Model.settings([{ id: 'budget-cycle', data: { startDay: 5 } }]).cycleOverrides, {});
  assert.deepEqual(Model.settings([{ id: 'budget-cycle', data: { overrides: 'rotto' } }]).cycleOverrides, {});
  assert.deepEqual(Model.settings([]).cycleOverrides, {});
});

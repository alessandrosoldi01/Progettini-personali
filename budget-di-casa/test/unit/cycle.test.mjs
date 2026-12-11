import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCycle, normalizeStart } from '../../src/core/cycle.js';

test('mese di budget dal 27: il periodo 27 dic -> 26 gen si chiama Gennaio', () => {
  const cy = createCycle(27);
  assert.deepEqual(cy.label('2026-12-26'), { y: 2026, m: 12 });
  assert.deepEqual(cy.label('2026-12-27'), { y: 2027, m: 1 });
  assert.deepEqual(cy.label('2027-01-26'), { y: 2027, m: 1 });
  assert.deepEqual(cy.label('2027-01-27'), { y: 2027, m: 2 });
  assert.equal(cy.key('2026-12-31'), '2027-01');
  assert.deepEqual(cy.range(2027, 1), { from: '2026-12-27', to: '2027-01-26' });
  assert.equal(cy.text(2027, 1), 'dal 27 dic al 26 gen');
  assert.equal(cy.name(2027, 1), 'Gennaio 2027');
});

test('mese di budget a cavallo d’anno', () => {
  const cy = createCycle(27);
  assert.deepEqual(cy.range(2026, 12), { from: '2026-11-27', to: '2026-12-26' });
  assert.deepEqual(cy.label('2026-12-31'), { y: 2027, m: 1 });
  assert.deepEqual(cy.label('2027-01-01'), { y: 2027, m: 1 });
  // 1° gennaio: ancora "Gennaio" (iniziato il 27 dicembre dell'anno prima)
  assert.equal(cy.key('2027-01-01'), '2027-01');
});

test('mese di budget e febbraio (anni normali e bisestili)', () => {
  const cy = createCycle(27);
  assert.deepEqual(cy.range(2027, 2), { from: '2027-01-27', to: '2027-02-26' });
  assert.deepEqual(cy.range(2027, 3), { from: '2027-02-27', to: '2027-03-26' });
  assert.deepEqual(cy.label('2027-02-28'), { y: 2027, m: 3 });
  assert.deepEqual(cy.range(2028, 3), { from: '2028-02-27', to: '2028-03-26' });
  assert.deepEqual(cy.label('2028-02-29'), { y: 2028, m: 3 });
  const c28 = createCycle(28);
  assert.deepEqual(c28.range(2027, 3), { from: '2027-02-28', to: '2027-03-27' });
  assert.deepEqual(c28.label('2027-02-27'), { y: 2027, m: 2 });
  assert.deepEqual(c28.label('2028-02-29'), { y: 2028, m: 3 });
});

test('giorno di inizio 1 = mese di calendario; testo con apostrofo per 8 e 11', () => {
  const cy = createCycle(1);
  assert.deepEqual(cy.label('2026-12-31'), { y: 2026, m: 12 });
  assert.deepEqual(cy.range(2027, 2), { from: '2027-02-01', to: '2027-02-28' });
  assert.deepEqual(cy.range(2028, 2), { from: '2028-02-01', to: '2028-02-29' });
  assert.equal(createCycle(12).text(2027, 1), 'dal 12 dic all’11 gen');
  assert.equal(createCycle(8).text(2027, 1), 'dall’8 dic al 7 gen');
  assert.equal(createCycle(9).text(2027, 1), 'dal 9 dic all’8 gen');
});

test('normalizeStart: valori non validi tornano a 27', () => {
  assert.equal(normalizeStart(27), 27);
  assert.equal(normalizeStart('5'), 5);
  assert.equal(normalizeStart(0), 27);
  assert.equal(normalizeStart(29), 27);
  assert.equal(normalizeStart('abc'), 27);
  assert.equal(normalizeStart(undefined), 27);
  assert.equal(createCycle().start, 27);
});
